using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Services;
using MyPersonalWebsite.Services.Mbti;
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;

namespace MyPersonalWebsite.Controllers
{
    public class HomeController : Controller
    {
        private readonly DataSyncService _dataSync;
        private readonly MbtiService _mbtiService;
        private readonly MbtiLocalAuthService _localAuth;
        private readonly NotificationAttachmentStore _attachmentStore;

        public HomeController(
            DataSyncService dataSync,
            MbtiService mbtiService,
            MbtiLocalAuthService localAuth,
            NotificationAttachmentStore attachmentStore)
        {
            _dataSync = dataSync;
            _mbtiService = mbtiService;
            _localAuth = localAuth;
            _attachmentStore = attachmentStore;
        }

        public async Task<IActionResult> Index()
        {
            var blogs = await _dataSync.GetBlogsAsync();
            var latestBlogs = blogs.Take(3).ToList();

            ViewBag.LatestBlogs = latestBlogs;
            ViewBag.Projects = new List<Project>();

            // 心象 EIDOLON · 首页展示数据（失败不影响既有首页）
            try
            {
                var uid = HttpContext.Session.GetInt32("UserId");
                var isAdmin = (HttpContext.Session.GetInt32("IsAdmin") ?? 0) == 1;
                var settings = await _mbtiService.GetSettingsAsync();
                ViewBag.MbtiBannerEnabled = settings.HomeBannerEnabled;
                ViewBag.MbtiAiEnabled = settings.AiEnabled;
                if (settings.HomeBannerEnabled)
                {
                    ViewBag.MbtiSpectrum = await _mbtiService.GetSpectrumAsync(uid, isAdmin, 6);
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"首页人格星图数据加载失败: {ex.Message}");
                ViewBag.MbtiBannerEnabled = false;
                ViewBag.MbtiSpectrum = null;
            }

            return View();
        }
        public async Task<IActionResult> Notifications()
{
    var userId = HttpContext.Session.GetInt32("UserId");
    if (!userId.HasValue)
    {
        // 从邮件里的“查看这封通知”点进来时，登录后要回到通知中心，而不是首页。
        return Redirect("/Auth/Login?returnUrl=" +
            Uri.EscapeDataString(Request.Path + Request.QueryString));
    }

    var notifications = await _dataSync.GetNotificationsByUserIdAsync(userId.Value);
    return View(notifications);
}

        /// <summary>
        /// 下载新功能通知的附件。只有通知的收件人（或管理员）能下载；
        /// 统一返回 application/octet-stream + attachment，任意文件类型都不会被内联执行。
        /// </summary>
        [HttpGet]
        public async Task<IActionResult> NotificationAttachment(int notificationId, string? attachmentId)
        {
            var userId = HttpContext.Session.GetInt32("UserId");
            if (!userId.HasValue)
            {
                return Redirect("/Auth/Login?returnUrl=" +
                    Uri.EscapeDataString(Request.Path + Request.QueryString));
            }
            if (string.IsNullOrWhiteSpace(attachmentId))
                return NotFound();

            var notification = await _dataSync.GetNotificationByIdAsync(notificationId);
            var isAdmin = (HttpContext.Session.GetInt32("IsAdmin") ?? 0) == 1;
            if (notification == null || (notification.UserId != userId.Value && !isAdmin))
                return NotFound();

            var attachment = notification.Attachments?.FirstOrDefault(a =>
                string.Equals(a.Id, attachmentId, StringComparison.Ordinal));
            if (attachment == null)
                return NotFound();

            var stream = _attachmentStore.OpenRead(attachment);
            if (stream == null)
                return NotFound();

            Response.Headers["X-Content-Type-Options"] = "nosniff";
            Response.Headers["Cache-Control"] = "private, no-store";
            return File(stream, "application/octet-stream", attachment.FileName, enableRangeProcessing: true);
        }

        // ============================================================
        // 网站更新日志（公开页面）
        // ============================================================
        public async Task<IActionResult> Changelog()
        {
            var versions = await _dataSync.GetSiteVersionsAsync();
            return View(versions);
        }

        public IActionResult Download()
        {
            return View();
        }

        public async Task<IActionResult> About()
        {
            var sections = await _dataSync.GetAboutMeAsync();
            ViewBag.Sections = sections;

            var adminUser = await _dataSync.GetUserByUsernameAsync("admin");
            ViewBag.AdminUser = adminUser;

            return View();
        }

        public async Task<IActionResult> Profile()
        {
            var userId = HttpContext.Session.GetInt32("UserId");
            if (!userId.HasValue)
            {
                return RedirectToAction("Login", "Auth");
            }

            var user = await _dataSync.GetUserByIdAsync(userId.Value);
            if (user == null && _localAuth.IsEnabled)
            {
                var local = await _localAuth.GetByIdAsync(userId.Value);
                if (local != null) user = _localAuth.ToSiteUser(local);
            }
            if (user == null)
            {
                return RedirectToAction("Login", "Auth");
            }

            ViewBag.User = user;
            return View();
        }

        [HttpGet]
        public async Task<IActionResult> EditProfile(string field)
        {
            var userId = HttpContext.Session.GetInt32("UserId");
            if (!userId.HasValue)
            {
                return RedirectToAction("Login", "Auth");
            }

            var user = await _dataSync.GetUserByIdAsync(userId.Value);
            if (user == null)
            {
                return RedirectToAction("Login", "Auth");
            }

            ViewBag.Field = field;
            ViewBag.CurrentValue = field == "username" ? user.Username : user.Email;
            ViewBag.PendingValue = field == "username" ? user.PendingUsername : user.PendingEmail;
            ViewBag.User = user;
            return View();
        }

        [HttpPost]
        public async Task<IActionResult> EditProfile(string field, string value)
        {
            var userId = HttpContext.Session.GetInt32("UserId");
            if (!userId.HasValue)
            {
                return RedirectToAction("Login", "Auth");
            }

            var user = await _dataSync.GetUserByIdAsync(userId.Value);
            if (user == null)
            {
                return RedirectToAction("Login", "Auth");
            }

            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;

            if (field == "username")
            {
                if (isAdmin == 1)
                {
                    var oldUsername = user.Username;
                    user.Username = value;
                    user.IsUsernameChangeApproved = true;

                    try
                    {
                        var emailService = HttpContext.RequestServices.GetService<BrevoEmailService>();
                        if (emailService != null)
                        {
                            await emailService.SendUserActionNotificationAsync(
                                user.Email,
                                user.Username,
                                "username_approve",
                                $"您的昵称已从「{oldUsername}」改为「{user.Username}」，已通过审核！",
                                null
                            );
                        }
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"邮件发送失败: {ex.Message}");
                    }
                }
                else
                {
                    var oldUsername = user.Username;
                    user.PendingUsername = value;
                    user.IsUsernameChangeApproved = false;

                    try
                    {
                        var emailService = HttpContext.RequestServices.GetService<BrevoEmailService>();
                        if (emailService != null)
                        {
                            await emailService.SendAdminUsernameVerificationAsync(
                                user.Username,
                                user.Email,
                                user.Id,
                                oldUsername,
                                value
                            );
                        }
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"昵称审核邮件发送失败: {ex.Message}");
                    }
                }
            }
            else if (field == "email")
            {
                if (isAdmin == 1)
                {
                    var oldEmail = user.Email;
                    user.Email = value;
                    user.IsEmailChangeApproved = true;

                    try
                    {
                        var emailService = HttpContext.RequestServices.GetService<BrevoEmailService>();
                        if (emailService != null)
                        {
                            await emailService.SendUserActionNotificationAsync(
                                user.Email,
                                user.Username,
                                "email_approve",
                                $"您的邮箱已从「{oldEmail}」改为「{user.Email}」，已通过审核！",
                                null
                            );
                        }
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"邮件发送失败: {ex.Message}");
                    }
                }
                else
                {
                    var oldEmail = user.Email;
                    user.PendingEmail = value;
                    user.IsEmailChangeApproved = false;

                    try
                    {
                        var emailService = HttpContext.RequestServices.GetService<BrevoEmailService>();
                        if (emailService != null)
                        {
                            await emailService.SendAdminEmailVerificationAsync(
                                user.Username,
                                user.Email,
                                user.Id,
                                oldEmail,
                                value
                            );
                        }
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"邮箱审核邮件发送失败: {ex.Message}");
                    }
                }
            }

            await _dataSync.UpdateUserAsync(user);

            TempData["Success"] = isAdmin == 1 ? "修改成功！" : "修改已提交，等待管理员审核";
            return RedirectToAction("Profile");
        }

        // ============================================================
        // 上传头像（Base64 存储到数据库）
        // ============================================================
        [HttpPost]
        public async Task<IActionResult> UploadAvatar(IFormFile avatar)
        {
            var userId = HttpContext.Session.GetInt32("UserId");
            if (!userId.HasValue)
            {
                TempData["AvatarError"] = "请先登录";
                return RedirectToAction("Login", "Auth");
            }

            if (avatar == null || avatar.Length == 0)
            {
                TempData["AvatarError"] = "请选择图片";
                return RedirectToAction("Profile");
            }

            var allowedTypes = new[] { "image/jpeg", "image/png", "image/gif", "image/webp" };
            if (!allowedTypes.Contains(avatar.ContentType))
            {
                TempData["AvatarError"] = "只支持 JPG, PNG, GIF, WebP 格式";
                return RedirectToAction("Profile");
            }

            if (avatar.Length > 5 * 1024 * 1024)
            {
                TempData["AvatarError"] = "图片不能超过 5MB";
                return RedirectToAction("Profile");
            }

            // ⭐ 读取图片并转为 Base64
            using var memoryStream = new MemoryStream();
            await avatar.CopyToAsync(memoryStream);
            var imageBytes = memoryStream.ToArray();
            var base64 = Convert.ToBase64String(imageBytes);
            var avatarData = $"data:{avatar.ContentType};base64,{base64}";

            // 验证长度（500KB）
            if (avatarData.Length > 600 * 1024)
            {
                TempData["AvatarError"] = "图片过大，请压缩后上传（最大500KB）";
                return RedirectToAction("Profile");
            }

            var user = await _dataSync.GetUserByIdAsync(userId.Value);
            if (user == null)
            {
                TempData["AvatarError"] = "用户不存在";
                return RedirectToAction("Profile");
            }

            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;

            // ⭐ 保存 Base64 到数据库
            user.AvatarUrl = avatarData;
            user.AvatarSubmittedAt = DateTime.Now;

            if (isAdmin == 1)
            {
                user.IsAvatarApproved = true;
                await _dataSync.UpdateUserAsync(user);
                TempData["AvatarSuccess"] = "🎉 头像更新成功！";
                TempData["AvatarUrl"] = avatarData;
            }
            else
            {
                user.IsAvatarApproved = false;
                await _dataSync.UpdateUserAsync(user);

                // 发送头像审核邮件给管理员
                try
                {
                    var emailService = HttpContext.RequestServices.GetService<BrevoEmailService>();
                    if (emailService != null)
                    {
                        await emailService.SendAdminAvatarVerificationAsync(
                            user.Username,
                            user.Email,
                            user.Id,
                            avatarData,
                            DateTime.Now
                        );
                        Console.WriteLine($"✅ 头像审核邮件已发送: {user.Username}");
                    }
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"❌ 头像审核邮件发送失败: {ex.Message}");
                }

                TempData["AvatarSuccess"] = "📸 头像已提交，等待管理员审核";
                TempData["AvatarUrl"] = avatarData;
            }

            return RedirectToAction("Profile");
        }

        public IActionResult Contact()
        {
            var userId = HttpContext.Session.GetInt32("UserId");
            if (!userId.HasValue)
            {
                return RedirectToAction("Login", "Auth");
            }
            return View();
        }

        [HttpPost]
        public async Task<IActionResult> RequestContact([FromBody] ContactRequest request)
        {
            try
            {
                var userId = HttpContext.Session.GetInt32("UserId");
                if (!userId.HasValue)
                {
                    return Json(new { success = false, message = "请先登录" });
                }

                var user = await _dataSync.GetUserByIdAsync(userId.Value);
                if (user == null)
                {
                    return Json(new { success = false, message = "用户不存在" });
                }

                if (string.IsNullOrEmpty(request.Platform) ||
                    string.IsNullOrEmpty(request.HowKnowMe) ||
                    string.IsNullOrEmpty(request.Identity) ||
                    string.IsNullOrEmpty(request.Relationship))
                {
                    return Json(new { success = false, message = "请填写所有必填项" });
                }

                var code = GenerateAuthorizationCode();

                var contactRequest = new ContactRequest
                {
                    Platform = request.Platform,
                    AuthorizationCode = code,
                    HowKnowMe = request.HowKnowMe,
                    Identity = request.Identity,
                    Relationship = request.Relationship,
                    Remarks = request.Remarks ?? string.Empty,
                    RequestTime = DateTime.Now,
                    IsApproved = false,
                    IsUsed = false,
                    UserId = user.Id,
                    Username = user.Username,
                    UserEmail = user.Email
                };

                await _dataSync.AddContactRequestAsync(contactRequest);

                try
                {
                    var emailService = HttpContext.RequestServices.GetService<BrevoEmailService>();
                    if (emailService != null)
                    {
                        await emailService.SendAdminNewContactRequestNotificationAsync(
                            request.Identity,
                            request.Platform,
                            code,
                            request.HowKnowMe,
                            request.Relationship,
                            user.Username,
                            user.Email
                        );
                    }
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"管理员通知邮件发送失败: {ex.Message}");
                }

                var options = new JsonSerializerOptions
                {
                    Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping
                };

                return Json(new { success = true, code = code }, options);
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = "申请失败，请重试" });
            }
        }
        // ============================================================
// 标记通知为已读
// ============================================================
[HttpPost]
public async Task<IActionResult> MarkNotificationRead(int id)
{
    var userId = HttpContext.Session.GetInt32("UserId");
    if (!userId.HasValue)
        return Json(new { success = false, message = "请先登录" });

    await _dataSync.MarkNotificationAsReadAsync(id);
    return Json(new { success = true });
}

// ============================================================
// 全部标记为已读
// ============================================================
[HttpPost]
public async Task<IActionResult> MarkAllNotificationsRead()
{
    var userId = HttpContext.Session.GetInt32("UserId");
    if (!userId.HasValue)
        return Json(new { success = false, message = "请先登录" });

    var notifications = await _dataSync.GetNotificationsByUserIdAsync(userId.Value);
    foreach (var n in notifications.Where(n => !n.IsRead))
    {
        await _dataSync.MarkNotificationAsReadAsync(n.Id);
    }
    return Json(new { success = true });
}

        public async Task<IActionResult> QueryContact(string code)
        {
            if (string.IsNullOrEmpty(code))
            {
                return Json(new { success = false, message = "请输入授权码" });
            }

            var requests = await _dataSync.GetContactRequestsAsync();
            var request = requests.FirstOrDefault(r => r.AuthorizationCode == code && !r.IsUsed);

            if (request == null)
            {
                return Json(new { success = false, message = "授权码无效或已使用" });
            }

            request.IsUsed = true;
            request.UsedTime = DateTime.Now;
            await _dataSync.UpdateContactRequestAsync(request);

            var options = new JsonSerializerOptions
            {
                Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping
            };

            string contactInfo = request.Platform == "WeChat" ? "💬 微信号：Chris_hopper" : "🐧 QQ号：2908685235";

            return Json(new
            {
                success = true,
                data = new
                {
                    Platform = request.Platform,
                    AuthorizationCode = request.AuthorizationCode,
                    ContactInfo = contactInfo
                }
            }, options);
        }

        [ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
        public IActionResult Error()
        {
            return View(new ErrorViewModel { RequestId = Activity.Current?.Id ?? HttpContext.TraceIdentifier });
        }

        private string GenerateAuthorizationCode()
        {
            const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
            var random = new Random();
            var parts = new string[4];
            for (int i = 0; i < 4; i++)
            {
                char[] part = new char[4];
                for (int j = 0; j < 4; j++)
                {
                    part[j] = chars[random.Next(chars.Length)];
                }
                parts[i] = new string(part);
            }
            return string.Join("-", parts);
        }
    }
}
