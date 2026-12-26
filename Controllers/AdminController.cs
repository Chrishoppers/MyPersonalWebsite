using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.SignalR;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Services;
using MyPersonalWebsite.Services.BoardGame;
using MyPersonalWebsite.Services.Mbti;
using MyPersonalWebsite.Hubs;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using System.Text.Json;
using B = MyPersonalWebsite.Services.BrandedEmailBuilder;

namespace MyPersonalWebsite.Controllers
{
    public class AdminController : Controller
    {
        private readonly DataSyncService _dataSync;
        private readonly BrevoEmailService _emailService;
        private readonly IHubContext<MessageHub> _messageHub;
        private readonly HxdaDb _hxdaDb;
        private readonly MbtiService _mbtiService;
        private readonly RegistrationPassService _registrationPassService;
        private readonly QrCodeService _qrCodeService;
        private readonly Code128BarcodeService _barcodeService;
        private readonly IConfiguration _configuration;

        public AdminController(
            DataSyncService dataSync, BrevoEmailService emailService,
            IHubContext<MessageHub> messageHub, HxdaDb hxdaDb, MbtiService mbtiService,
            RegistrationPassService registrationPassService, QrCodeService qrCodeService,
            Code128BarcodeService barcodeService,
            IConfiguration configuration)
        {
            _dataSync = dataSync;
            _emailService = emailService;
            _messageHub = messageHub;
            _hxdaDb = hxdaDb;
            _mbtiService = mbtiService;
            _registrationPassService = registrationPassService;
            _qrCodeService = qrCodeService;
            _barcodeService = barcodeService;
            _configuration = configuration;
        }

        // ============================================================
        // 📧 开启/关闭连对邮件提醒
        // ============================================================

        [HttpPost]
        public async Task<IActionResult> ToggleStreakEmail(bool enable)
        {
            var userId = HttpContext.Session.GetInt32("UserId");
            if (!userId.HasValue)
                return Json(new { success = false, message = "请先登录" });

            var user = await _dataSync.GetUserByIdAsync(userId.Value);
            if (user == null)
                return Json(new { success = false, message = "用户不存在" });

            user.IsStreakEmailEnabled = enable;
            if (enable)
            {
                user.StreakEmailOptInAt = DateTime.Now;
            }
            else
            {
                user.StreakEmailOptInAt = null;
            }

            await _dataSync.UpdateUserAsync(user);
            return Json(new
            {
                success = true,
                message = enable ? "✅ 连对邮件提醒已开启！每天10:00准时送达" : "❌ 已关闭连对邮件提醒"
            });
        }

        [HttpGet]
        public async Task<IActionResult> GetStreakEmailStatus()
        {
            var userId = HttpContext.Session.GetInt32("UserId");
            if (!userId.HasValue)
                return Json(new { success = false, isEnabled = false });

            var user = await _dataSync.GetUserByIdAsync(userId.Value);
            if (user == null)
                return Json(new { success = false, isEnabled = false });

            return Json(new { success = true, isEnabled = user.IsStreakEmailEnabled });
        }

        // ============================================================
        // 🗑️ 批量删除题目
        // ============================================================

        [HttpPost]
        public async Task<IActionResult> BatchDeleteQuestions([FromBody] List<int> ids)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            if (ids == null || !ids.Any())
                return Json(new { success = false, message = "请选择要删除的题目" });

            int successCount = 0;
            int failCount = 0;

            foreach (var id in ids)
            {
                try
                {
                    await _dataSync.DeleteBankQuestionAsync(id);
                    successCount++;
                }
                catch
                {
                    failCount++;
                }
            }

            return Json(new
            {
                success = true,
                message = $"✅ 已删除 {successCount} 道题" + (failCount > 0 ? $"，{failCount} 道失败" : "")
            });
        }

        // ============================================================
        // 📅 未来题目安排
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> QuestionSchedule()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            var today = DateTime.Today;
            await AutoScheduleMissingDaysAsync();

            var schedule = new List<DailyScheduleItem>();

            for (int i = 0; i < 7; i++)
            {
                var date = today.AddDays(i);
                var dateStr = date.ToString("yyyy-MM-dd");

                var result = await _dataSync.QueryAsync($@"
                    SELECT dq.Id, dq.QuestionId, dq.Date,
                           b.Question, b.Answer, b.Category, b.Difficulty
                    FROM DailyQuestions dq
                    JOIN DailyQuestionBank b ON dq.QuestionId = b.Id
                    WHERE dq.Date = '{dateStr}'
                    LIMIT 1
                ");

                var item = new DailyScheduleItem
                {
                    Date = date,
                    DateStr = dateStr,
                    IsToday = date == today,
                    IsPast = date < today
                };

                var question = ParseDailyQuestionFromJson(result);
                if (question != null)
                {
                    item.QuestionId = question.QuestionId ?? 0;
                    item.Question = question.Question;
                    item.Answer = question.Answer;
                    item.Category = question.Category;
                    item.Difficulty = question.Difficulty;
                    item.IsScheduled = true;
                }
                else
                {
                    item.IsScheduled = false;
                }

                schedule.Add(item);
            }

            var bankQuestions = await _dataSync.GetAllBankQuestionsAsync();

            ViewBag.Schedule = schedule;
            ViewBag.BankQuestions = bankQuestions;
            ViewBag.Today = today;

            return View();
        }

        // ============================================================
        // ⭐ 批量发送通知
        // ============================================================

        [HttpPost]
        public async Task<IActionResult> BatchSendNotification([FromBody] BatchSendRequest request)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            if (request.UserIds == null || !request.UserIds.Any())
                return Json(new { success = false, message = "请选择至少一位用户" });

            int successCount = 0;
            int failCount = 0;
            var errors = new List<string>();

            foreach (var userId in request.UserIds)
            {
                try
                {
                    var user = await _dataSync.GetUserByIdAsync(userId);
                    if (user == null || user.IsDeleted)
                    {
                        failCount++;
                        continue;
                    }

                    var loginToken = await _dataSync.CreateLoginTokenAsync(userId);

                    var emailHtml = BuildAdminNoticeEmailHtml(user.Username, request.Title, request.Message, loginToken);

                    await _emailService.SendEmailAsync(user.Email, $"📬 {request.Title} - Chris hopper 个人网站", emailHtml);

                    var notification = new Notification
                    {
                        UserId = userId,
                        Title = request.Title,
                        Message = request.Message,
                        Type = request.Type,
                        IsRead = false,
                        CreatedAt = DateTime.Now
                    };
                    await _dataSync.AddNotificationAsync(notification);

                    successCount++;
                }
                catch (Exception ex)
                {
                    failCount++;
                    errors.Add($"用户 {userId}: {ex.Message}");
                }
            }

            return Json(new
            {
                success = true,
                message = $"✅ 已发送给 {successCount} 位用户{(failCount > 0 ? $"，{failCount} 位失败" : "")}",
                details = failCount > 0 ? string.Join("; ", errors) : null
            });
        }

        public class BatchSendRequest
        {
            public List<int> UserIds { get; set; } = new List<int>();
            public string Title { get; set; } = string.Empty;
            public string Message { get; set; } = string.Empty;
            public string Type { get; set; } = "info";
        }

        // ============================================================
        // 1. 仪表盘
        // ============================================================

        public async Task<IActionResult> Dashboard()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            var users = await _dataSync.GetAllUsersAsync();
            var blogs = await _dataSync.GetBlogsAsync();
            var messages = await _dataSync.GetMessagesAsync();
            var contactRequests = await _dataSync.GetContactRequestsAsync();
            var notifications = await _dataSync.GetAllNotificationsAsync();
            var allRequests = await _dataSync.GetAllResourceRequestsAsync();

          
            // ============================================================
            // 用户统计（超级详细）
            // ============================================================
            var totalUsers = users.Count;
            var activeUsers = users.Count(u => !u.IsDeleted);
            var deletedUsers = users.Count(u => u.IsDeleted);
            var adminUsers = users.Count(u => u.IsAdmin && !u.IsDeleted);
            var normalUsers = users.Count(u => !u.IsAdmin && !u.IsDeleted);
            var bannedUsers = users.Count(u => u.IsBanned && !u.IsDeleted);
            var permanentBanned = users.Count(u => u.IsBanned && !u.BanExpiry.HasValue && !u.IsDeleted);
            var tempBanned = users.Count(u => u.IsBanned && u.BanExpiry.HasValue && u.BanExpiry.Value > DateTime.Now && !u.IsDeleted);
            var expiredBans = users.Count(u => u.IsBanned && u.BanExpiry.HasValue && u.BanExpiry.Value <= DateTime.Now && !u.IsDeleted);
            var emailVerified = users.Count(u => u.IsEmailVerified && !u.IsDeleted);
            var emailUnverified = users.Count(u => !u.IsEmailVerified && !u.IsDeleted);
            var approvedUsers = users.Count(u => u.IsApproved && !u.IsDeleted);
            var pendingApproval = users.Count(u => !u.IsApproved && !u.IsDeleted);
            var restrictedUsers = users.Count(u => u.IsRestricted && !u.IsDeleted);
            var hasAvatar = users.Count(u => !string.IsNullOrEmpty(u.AvatarUrl) && u.IsAvatarApproved && !u.IsDeleted);
            var avatarPending = users.Count(u => !string.IsNullOrEmpty(u.AvatarUrl) && !u.IsAvatarApproved && !u.IsDeleted);
            var noAvatar = users.Count(u => string.IsNullOrEmpty(u.AvatarUrl) && !u.IsDeleted);
            var pendingUsernameChanges = users.Count(u => !string.IsNullOrEmpty(u.PendingUsername) && !u.IsDeleted);
            var pendingEmailChanges = users.Count(u => !string.IsNullOrEmpty(u.PendingEmail) && !u.IsDeleted);
            var streakEmailEnabled = users.Count(u => u.IsStreakEmailEnabled && !u.IsDeleted);
            var today = DateTime.Today;
            var registeredToday = users.Count(u => u.CreatedAt.Date == today && !u.IsDeleted);
            var registeredThisWeek = users.Count(u => u.CreatedAt >= today.AddDays(-7) && !u.IsDeleted);
            var registeredThisMonth = users.Count(u => u.CreatedAt >= today.AddDays(-30) && !u.IsDeleted);
            var loggedInToday = users.Count(u => u.LastLoginAt.HasValue && u.LastLoginAt.Value.Date == today && !u.IsDeleted);
            var loggedInThisWeek = users.Count(u => u.LastLoginAt.HasValue && u.LastLoginAt.Value >= today.AddDays(-7) && !u.IsDeleted);
            var neverLoggedIn = users.Count(u => !u.LastLoginAt.HasValue && !u.IsDeleted);

            // ============================================================
            // 留言统计
            // ============================================================
            var totalMessages = messages.Count;
            var approvedMessages = messages.Count(m => m.IsApproved);
            var pendingMessages = messages.Count(m => !m.IsApproved);
            var reportedMessages = messages.Count(m => m.IsReported);
            var totalLikes = messages.Sum(m => m.LikeCount);
            var messagesWithReply = messages.Count(m => !string.IsNullOrEmpty(m.AdminReply));

            // ============================================================
            // 博客统计
            // ============================================================
            var totalBlogs = blogs.Count;
            var totalBlogLikes = blogs.Sum(b => b.LikeCount);
            var blogsWithCover = blogs.Count(b => !string.IsNullOrEmpty(b.CoverImageUrl));

            // ============================================================
            // 资源申请统计
            // ============================================================
            var totalResourceRequests = allRequests.Count;
            var pendingPayments = allRequests.Count(r => !r.IsPaid && r.Status != "rejected" && r.Status != "refunded");
            var paidRequests = allRequests.Count(r => r.IsPaid);
            var pendingResourceRequests = allRequests.Count(r => r.Status == "pending" || r.Status == "processing");
            var completedRequests = allRequests.Count(r => r.Status == "completed");
            var rejectedRequests = allRequests.Count(r => r.Status == "rejected");
            var refundedRequests = allRequests.Count(r => r.Status == "refunded");
            var manualVerifyNeeded = allRequests.Count(r => r.VerifyStatus == "manual_required");
            var totalResourceAmount = allRequests.Sum(r => r.Amount);

            // ============================================================
            // 授权码统计
            // ============================================================
            var totalContactRequests = contactRequests.Count;
            var usedContactRequests = contactRequests.Count(r => r.IsUsed);
            var pendingContactRequests = contactRequests.Count(r => !r.IsUsed && !r.IsApproved);

            // ============================================================
            // 通知统计
            // ============================================================
            var totalNotifications = notifications.Count;
            var readNotifications = notifications.Count(n => n.IsRead);
            var unreadNotifications = notifications.Count(n => !n.IsRead);

            // ============================================================
            // 传递到 ViewBag
            // ============================================================
            ViewBag.TotalUsers = totalUsers;
            ViewBag.ActiveUsers = activeUsers;
            ViewBag.DeletedUsers = deletedUsers;
            ViewBag.AdminUsers = adminUsers;
            ViewBag.NormalUsers = normalUsers;
            ViewBag.BannedUsers = bannedUsers;
            ViewBag.PermanentBanned = permanentBanned;
            ViewBag.TempBanned = tempBanned;
            ViewBag.ExpiredBans = expiredBans;
            ViewBag.EmailVerified = emailVerified;
            ViewBag.EmailUnverified = emailUnverified;
            ViewBag.ApprovedUsers = approvedUsers;
            ViewBag.PendingApproval = pendingApproval;
            ViewBag.RestrictedUsers = restrictedUsers;
            ViewBag.HasAvatar = hasAvatar;
            ViewBag.AvatarPending = avatarPending;
            ViewBag.NoAvatar = noAvatar;
            ViewBag.PendingUsernameChanges = pendingUsernameChanges;
            ViewBag.PendingEmailChanges = pendingEmailChanges;
            ViewBag.StreakEmailEnabled = streakEmailEnabled;
            ViewBag.RegisteredToday = registeredToday;
            ViewBag.RegisteredThisWeek = registeredThisWeek;
            ViewBag.RegisteredThisMonth = registeredThisMonth;
            ViewBag.LoggedInToday = loggedInToday;
            ViewBag.LoggedInThisWeek = loggedInThisWeek;
            ViewBag.NeverLoggedIn = neverLoggedIn;

            ViewBag.TotalMessages = totalMessages;
            ViewBag.ApprovedMessages = approvedMessages;
            ViewBag.PendingMessages = pendingMessages;
            ViewBag.ReportedMessages = reportedMessages;
            ViewBag.TotalLikes = totalLikes;
            ViewBag.MessagesWithReply = messagesWithReply;

            ViewBag.TotalBlogs = totalBlogs;
            ViewBag.TotalBlogLikes = totalBlogLikes;
            ViewBag.BlogsWithCover = blogsWithCover;

            ViewBag.TotalResourceRequests = totalResourceRequests;
            ViewBag.PendingPayments = pendingPayments;
            ViewBag.PaidRequests = paidRequests;
            ViewBag.PendingResourceRequests = pendingResourceRequests;
            ViewBag.CompletedRequests = completedRequests;
            ViewBag.RejectedRequests = rejectedRequests;
            ViewBag.RefundedRequests = refundedRequests;
            ViewBag.ManualVerifyNeeded = manualVerifyNeeded;
            ViewBag.TotalResourceAmount = totalResourceAmount;

            ViewBag.TotalContactRequests = totalContactRequests;
            ViewBag.UsedContactRequests = usedContactRequests;
            ViewBag.PendingContactRequests = pendingContactRequests;

            ViewBag.TotalNotifications = totalNotifications;
            ViewBag.ReadNotifications = readNotifications;
            ViewBag.UnreadNotifications = unreadNotifications;

            ViewBag.RecentMessages = messages.OrderByDescending(m => m.CreateTime).Take(5).ToList();
            ViewBag.RecentContactRequests = contactRequests.OrderByDescending(r => r.RequestTime).Take(5).ToList();

            // ============================================================
            // 回响档案数据（聊天记录 + 进度，管理员可见）
            // ============================================================
            try
            {
                var hxdaPlayers = await _hxdaDb.GetAllPlayers();
                ViewBag.HxdaPlayers = hxdaPlayers.OrderByDescending(p => p.LastSeenAt).Take(12).ToList();
                ViewBag.HxdaPmLogs = await _hxdaDb.GetAllPmLogs();
            }
            catch
            {
                ViewBag.HxdaPlayers = new List<HxdaPlayer>();
                ViewBag.HxdaPmLogs = new List<HxdaPmRecord>();
            }

            return View();
        }

        // ============================================================
        // ✦ 星语台：实时在线列表与管理员消息
        // ============================================================
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> SendOnlineMessage(string? message, int targetUserId = 0)
        {
            if ((HttpContext.Session.GetInt32("IsAdmin") ?? 0) != 1)
                return Json(new { success = false, error = "需要管理员权限" });

            var text = message?.Trim() ?? "";
            if (string.IsNullOrWhiteSpace(text))
                return Json(new { success = false, error = "请先写一条消息" });
            if (text.Length > 500)
                return Json(new { success = false, error = "消息请控制在 500 字以内" });

            try
            {
                var online = MessageHub.GetOnlineUsers();
                var recipients = targetUserId > 0
                    ? online.Where(u => u.Id == targetUserId).ToList()
                    : online;
                if (recipients.Count == 0)
                    return Json(new { success = false, error = targetUserId > 0 ? "对方刚刚离线，请刷新在线名单" : "当前没有在线用户" });

                var connectionIds = recipients.SelectMany(u => MessageHub.GetConnectionIds(u.Id)).Distinct().ToList();
                if (connectionIds.Count == 0)
                    return Json(new { success = false, error = "对方刚刚离线，请刷新在线名单" });

                var payload = new
                {
                    id = Guid.NewGuid().ToString("N"),
                    message = text,
                    sender = "星语台",
                    sentAt = DateTime.Now.ToString("HH:mm"),
                    targetUserId = recipients.Count == 1 ? recipients[0].Id : 0
                };
                await _messageHub.Clients.Clients(connectionIds).SendAsync("ReceiveAdminMessage", payload);

                return Json(new
                {
                    success = true,
                    recipients = recipients.Count,
                    connections = connectionIds.Count,
                    targetName = recipients.Count == 1 ? recipients[0].Username : "全部在线用户"
                });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, error = "发送失败：" + ex.Message });
            }
        }

        // 在线名单仅管理员可读取。用户名取自服务器端登录会话；
        // 备注信息仅在 DataSync 中存在同名账号时补充，避免混淆本地与远程账号。
        [HttpGet]
        public async Task<IActionResult> GetOnlineUsers()
        {
            if ((HttpContext.Session.GetInt32("IsAdmin") ?? 0) != 1)
                return Json(new { success = false, message = "权限不足" });

            var online = MessageHub.GetOnlineUsers();
            var result = new List<object>();
            foreach (var presence in online)
            {
                string realName = "";
                string tag = "";
                try
                {
                    var profile = await _dataSync.GetUserByIdAsync(presence.Id);
                    if (profile != null && !profile.IsDeleted
                        && string.Equals(profile.Username, presence.Username, StringComparison.OrdinalIgnoreCase))
                    {
                        realName = profile.RealName ?? "";
                        tag = profile.Tag ?? "";
                    }
                }
                catch { /* Presence must remain available even if profile sync is offline. */ }

                result.Add(new { id = presence.Id, username = presence.Username, realName, tag });
            }

            return Json(new { success = true, users = result });
        }

        // ============================================================
        // 📝 管理员备注（真名 / 标签 / 备注，仅管理员可见）
        // ============================================================
        [HttpPost]
        public async Task<IActionResult> UpdateUserNote(int userId, string realName, string tag, string adminNote)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
                return Json(new { success = false, message = "用户不存在" });

            user.RealName = string.IsNullOrWhiteSpace(realName) ? null : realName.Trim();
            user.Tag = string.IsNullOrWhiteSpace(tag) ? null : tag.Trim();
            user.AdminNote = string.IsNullOrWhiteSpace(adminNote) ? null : adminNote.Trim();

            await _dataSync.UpdateUserAsync(user);
            return Json(new { success = true, message = "备注已保存" });
        }

        // ============================================================
        // 2. 博客管理
        // ============================================================

        public async Task<IActionResult> Blogs()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            var blogs = await _dataSync.GetBlogsAsync();
            return View(blogs);
        }

        [HttpGet]
        public IActionResult CreateBlog()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");
            return View();
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> CreateBlog(Blog blog)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            if (ModelState.IsValid)
            {
                blog.PublishDate = DateTime.Now;
                await _dataSync.AddBlogAsync(blog);

                try
                {
                    await _emailService.SendAdminNewBlogNotificationAsync(blog.Title);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"邮件发送失败: {ex.Message}");
                }

                return RedirectToAction("Blogs");
            }
            return View(blog);
        }

        [HttpGet]
        public async Task<IActionResult> EditBlog(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            var blog = await _dataSync.GetBlogByIdAsync(id);
            if (blog == null)
                return NotFound();
            return View(blog);
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> EditBlog(Blog blog)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            if (ModelState.IsValid)
            {
                await _dataSync.UpdateBlogAsync(blog);
                return RedirectToAction("Blogs");
            }
            return View(blog);
        }

        [HttpPost]
        public async Task<IActionResult> DeleteBlog(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            await _dataSync.DeleteBlogAsync(id);
            return Json(new { success = true, message = "删除成功" });
        }

        [HttpPost]
        public async Task<IActionResult> UploadBlogImage(IFormFile image)
        {
            try
            {
                if (image == null || image.Length == 0)
                    return Json(new { success = false, message = "请选择图片" });

                var allowedTypes = new[] { "image/jpeg", "image/png", "image/gif", "image/webp" };
                if (!allowedTypes.Contains(image.ContentType))
                    return Json(new { success = false, message = "只支持 JPG, PNG, GIF, WebP 格式" });

                if (image.Length > 5 * 1024 * 1024)
                    return Json(new { success = false, message = "图片大小不能超过 5MB" });

                var fileName = $"{Guid.NewGuid():N}_{image.FileName}";
                var uploadPath = Path.Combine("wwwroot", "images", "blog");

                if (!Directory.Exists(uploadPath))
                    Directory.CreateDirectory(uploadPath);

                var filePath = Path.Combine(uploadPath, fileName);
                using (var stream = new FileStream(filePath, FileMode.Create))
                {
                    await image.CopyToAsync(stream);
                }

                return Json(new { success = true, url = $"/images/blog/{fileName}" });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ex.Message });
            }
        }

        // ============================================================
        // 3. 留言管理
        // ============================================================

        public async Task<IActionResult> Messages()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            var messages = await _dataSync.GetMessagesAsync();
            return View(messages);
        }

        // ============================================================
        // 4. 用户管理
        // ============================================================

        public async Task<IActionResult> Users()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            var users = await _dataSync.GetAllUsersAsync();
            return View(users.OrderByDescending(u => u.CreatedAt).ToList());
        }

        // ============================================================
        // 5. 授权码管理
        // ============================================================

        public async Task<IActionResult> ContactRequests()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            var requests = await _dataSync.GetContactRequestsAsync();
            return View(requests);
        }

        [HttpPost]
        public async Task<IActionResult> MarkContactUsed(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var request = await _dataSync.GetContactRequestByIdAsync(id);
            if (request == null)
                return Json(new { success = false, message = "记录不存在" });

            request.IsUsed = true;
            request.UsedTime = DateTime.Now;
            await _dataSync.UpdateContactRequestAsync(request);

            return Json(new { success = true, message = "已标记为已使用" });
        }

        [HttpPost]
        public async Task<IActionResult> UnmarkContactUsed(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var request = await _dataSync.GetContactRequestByIdAsync(id);
            if (request == null)
                return Json(new { success = false, message = "记录不存在" });

            request.IsUsed = false;
            request.UsedTime = null;
            await _dataSync.UpdateContactRequestAsync(request);

            return Json(new { success = true, message = "已撤销使用标记" });
        }

        [HttpGet]
        public async Task<IActionResult> ContactDetail(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var request = await _dataSync.GetContactRequestByIdAsync(id);
            if (request == null)
                return Json(new { success = false, message = "记录不存在" });

            return Json(new
            {
                success = true,
                data = new
                {
                    platform = request.Platform,
                    authorizationCode = request.AuthorizationCode,
                    user = new { userId = request.UserId, username = request.Username, userEmail = request.UserEmail },
                    howKnowMe = request.HowKnowMe,
                    identity = request.Identity,
                    relationship = request.Relationship,
                    remarks = request.Remarks,
                    requestTime = request.RequestTime,
                    isApproved = request.IsApproved,
                    isUsed = request.IsUsed,
                    usedTime = request.UsedTime
                }
            });
        }

        // ============================================================
        // 6. 待审核更改
        // ============================================================

        public async Task<IActionResult> PendingChanges()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            var users = await _dataSync.GetAllUsersAsync();
            return View(users);
        }

        [HttpPost]
        public async Task<IActionResult> ApproveUserChange(int userId)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
                return Json(new { success = false, message = "用户不存在" });

            if (!string.IsNullOrEmpty(user.PendingUsername))
            {
                user.Username = user.PendingUsername;
                user.PendingUsername = null;
                user.IsUsernameChangeApproved = true;
            }

            if (!string.IsNullOrEmpty(user.PendingEmail))
            {
                user.Email = user.PendingEmail;
                user.PendingEmail = null;
                user.IsEmailChangeApproved = true;
            }

            if (!user.IsAvatarApproved && !string.IsNullOrEmpty(user.AvatarUrl))
                user.IsAvatarApproved = true;

            await _dataSync.UpdateUserAsync(user);
            return Json(new { success = true, message = "更改已批准" });
        }

        [HttpPost]
        public async Task<IActionResult> RejectUserChange(int userId)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
                return Json(new { success = false, message = "用户不存在" });

            user.PendingUsername = null;
            user.PendingEmail = null;
            user.IsUsernameChangeApproved = false;
            user.IsEmailChangeApproved = false;

            if (!user.IsAvatarApproved && !string.IsNullOrEmpty(user.AvatarUrl))
            {
                user.AvatarUrl = null;
                user.AvatarSubmittedAt = null;
            }

            await _dataSync.UpdateUserAsync(user);
            return Json(new { success = true, message = "更改已拒绝" });
        }

        // ============================================================
        // 7. 新用户审核（通过）
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> ApproveUser(int userId)
        {
            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = false,
                    Title = "❌ 审核失败",
                    Message = "用户不存在，可能已被删除。",
                    IconType = "fail"
                });
            }

            if (user.IsApproved)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = true,
                    Title = "ℹ️ 已审核",
                    Message = $"用户 <strong>{user.Username}</strong> 已经审核通过了，无需重复操作。",
                    IconType = "info"
                });
            }

            user.IsApproved = true;
            user.IsAvatarApproved = true;
            await _dataSync.UpdateUserAsync(user);

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    user.Email,
                    user.Username,
                    "approve",
                    "您的账号已通过管理员审核，现在可以登录了！",
                    "🎉 欢迎加入 Chris hopper 的个人网站！"
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return View("AuditResult", new AuditResultViewModel
            {
                Success = true,
                Title = "✅ 审核通过！",
                Message = $"用户 <strong>{user.Username}</strong> 已通过审核。",
                Detail = "用户已收到审核通过的通知邮件。",
                Username = user.Username,
                Email = user.Email,
                IconType = "success"
            });
        }

        // ============================================================
        // 8. 新用户审核（拒绝）
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> RejectUser(int userId)
        {
            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = false,
                    Title = "❌ 审核失败",
                    Message = "用户不存在，可能已被删除。",
                    IconType = "fail"
                });
            }

            if (user.IsDeleted)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = true,
                    Title = "ℹ️ 已处理",
                    Message = $"用户 <strong>{user.Username}</strong> 已经被处理过了。",
                    IconType = "info"
                });
            }

            user.IsDeleted = true;
            user.DeletedAt = DateTime.Now;
            user.DeleteReason = "管理员审核拒绝";
            await _dataSync.UpdateUserAsync(user);

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    user.Email,
                    user.Username,
                    "reject",
                    "您的账号审核未通过，请重新注册或联系管理员。",
                    "如有疑问，请联系管理员 chris_hopper@qq.com"
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return View("AuditResult", new AuditResultViewModel
            {
                Success = false,
                Title = "❌ 已拒绝",
                Message = $"用户 <strong>{user.Username}</strong> 已拒绝。",
                Detail = "用户已收到审核拒绝的通知邮件。",
                Username = user.Username,
                Email = user.Email,
                IconType = "fail"
            });
        }

        // ============================================================
        // 9. 头像审核（通过）
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> ApproveAvatar(int userId)
        {
            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = false,
                    Title = "❌ 审核失败",
                    Message = "用户不存在。",
                    IconType = "fail"
                });
            }

            if (user.IsAvatarApproved)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = true,
                    Title = "ℹ️ 已审核",
                    Message = $"用户 <strong>{user.Username}</strong> 的头像已经审核通过了。",
                    IconType = "info"
                });
            }

            user.IsAvatarApproved = true;
            await _dataSync.UpdateUserAsync(user);

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    user.Email,
                    user.Username,
                    "avatar_approve",
                    "您的头像已通过管理员审核！",
                    "头像已更新，现在可以在个人资料中查看了。"
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return View("AuditResult", new AuditResultViewModel
            {
                Success = true,
                Title = "✅ 头像审核通过！",
                Message = $"用户 <strong>{user.Username}</strong> 的头像已通过审核。",
                Detail = "用户已收到通知邮件。",
                Username = user.Username,
                Email = user.Email,
                IconType = "success"
            });
        }

        // ============================================================
        // 10. 头像审核（拒绝）
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> RejectAvatar(int userId)
        {
            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = false,
                    Title = "❌ 审核失败",
                    Message = "用户不存在。",
                    IconType = "fail"
                });
            }

            user.AvatarUrl = null;
            user.AvatarSubmittedAt = null;
            user.IsAvatarApproved = false;
            await _dataSync.UpdateUserAsync(user);

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    user.Email,
                    user.Username,
                    "avatar_reject",
                    "您的头像审核未通过，请重新上传。",
                    "请上传清晰、合规的头像图片。"
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return View("AuditResult", new AuditResultViewModel
            {
                Success = false,
                Title = "❌ 头像已拒绝",
                Message = $"用户 <strong>{user.Username}</strong> 的头像已拒绝。",
                Detail = "用户已收到通知邮件。",
                Username = user.Username,
                Email = user.Email,
                IconType = "fail"
            });
        }

        // ============================================================
        // 11. 昵称修改审核（通过）
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> ApproveUsername(int userId)
        {
            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = false,
                    Title = "❌ 审核失败",
                    Message = "用户不存在。",
                    IconType = "fail"
                });
            }

            if (string.IsNullOrEmpty(user.PendingUsername))
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = true,
                    Title = "ℹ️ 无需审核",
                    Message = $"用户 <strong>{user.Username}</strong> 没有待审核的昵称修改。",
                    IconType = "info"
                });
            }

            var oldUsername = user.Username;
            user.Username = user.PendingUsername;
            user.PendingUsername = null;
            user.IsUsernameChangeApproved = true;
            await _dataSync.UpdateUserAsync(user);

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    user.Email,
                    user.Username,
                    "username_approve",
                    $"您的昵称已从「{oldUsername}」改为「{user.Username}」，已通过审核！",
                    null
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return View("AuditResult", new AuditResultViewModel
            {
                Success = true,
                Title = "✅ 昵称修改通过！",
                Message = $"用户 <strong>{user.Username}</strong> 的昵称修改已通过。",
                Detail = $"原昵称：{oldUsername} → 新昵称：{user.Username}",
                Username = user.Username,
                Email = user.Email,
                IconType = "success"
            });
        }

        // ============================================================
        // 12. 昵称修改审核（拒绝）
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> RejectUsername(int userId)
        {
            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = false,
                    Title = "❌ 审核失败",
                    Message = "用户不存在。",
                    IconType = "fail"
                });
            }

            var pendingName = user.PendingUsername;
            user.PendingUsername = null;
            user.IsUsernameChangeApproved = false;
            await _dataSync.UpdateUserAsync(user);

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    user.Email,
                    user.Username,
                    "username_reject",
                    $"您的昵称「{pendingName}」修改申请未通过审核。",
                    "请使用合规的昵称重新申请。"
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return View("AuditResult", new AuditResultViewModel
            {
                Success = false,
                Title = "❌ 昵称修改已拒绝",
                Message = $"用户 <strong>{user.Username}</strong> 的昵称修改已拒绝。",
                Detail = $"拒绝的昵称：{pendingName}",
                Username = user.Username,
                Email = user.Email,
                IconType = "fail"
            });
        }

        // ============================================================
        // 13. 邮箱修改审核（通过）
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> ApproveEmail(int userId)
        {
            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = false,
                    Title = "❌ 审核失败",
                    Message = "用户不存在。",
                    IconType = "fail"
                });
            }

            if (string.IsNullOrEmpty(user.PendingEmail))
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = true,
                    Title = "ℹ️ 无需审核",
                    Message = $"用户 <strong>{user.Username}</strong> 没有待审核的邮箱修改。",
                    IconType = "info"
                });
            }

            var oldEmail = user.Email;
            user.Email = user.PendingEmail;
            user.PendingEmail = null;
            user.IsEmailChangeApproved = true;
            await _dataSync.UpdateUserAsync(user);

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    user.Email,
                    user.Username,
                    "email_approve",
                    $"您的邮箱已从「{oldEmail}」改为「{user.Email}」，已通过审核！",
                    null
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return View("AuditResult", new AuditResultViewModel
            {
                Success = true,
                Title = "✅ 邮箱修改通过！",
                Message = $"用户 <strong>{user.Username}</strong> 的邮箱修改已通过。",
                Detail = $"原邮箱：{oldEmail} → 新邮箱：{user.Email}",
                Username = user.Username,
                Email = user.Email,
                IconType = "success"
            });
        }

        // ============================================================
        // 14. 邮箱修改审核（拒绝）
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> RejectEmail(int userId)
        {
            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = false,
                    Title = "❌ 审核失败",
                    Message = "用户不存在。",
                    IconType = "fail"
                });
            }

            var pendingEmail = user.PendingEmail;
            user.PendingEmail = null;
            user.IsEmailChangeApproved = false;
            await _dataSync.UpdateUserAsync(user);

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    user.Email,
                    user.Username,
                    "email_reject",
                    $"您的邮箱「{pendingEmail}」修改申请未通过审核。",
                    "请使用合规的邮箱重新申请。"
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return View("AuditResult", new AuditResultViewModel
            {
                Success = false,
                Title = "❌ 邮箱修改已拒绝",
                Message = $"用户 <strong>{user.Username}</strong> 的邮箱修改已拒绝。",
                Detail = $"拒绝的邮箱：{pendingEmail}",
                Username = user.Username,
                Email = user.Email,
                IconType = "fail"
            });
        }

        // ============================================================
        // 15. 留言审核（通过）
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> ApproveMessage(int messageId)
        {
            var message = await _dataSync.GetMessageByIdAsync(messageId);
            if (message == null)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = false,
                    Title = "❌ 审核失败",
                    Message = "留言不存在。",
                    IconType = "fail"
                });
            }

            if (message.IsApproved)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = true,
                    Title = "ℹ️ 已审核",
                    Message = "该留言已经审核通过了。",
                    IconType = "info"
                });
            }

            message.IsApproved = true;
            await _dataSync.UpdateMessageAsync(message);

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    message.Email,
                    message.VisitorName,
                    "message_approve",
                    "您的留言已通过管理员审核，现在可以在留言板中看到了！",
                    null
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return View("AuditResult", new AuditResultViewModel
            {
                Success = true,
                Title = "✅ 留言审核通过！",
                Message = $"留言已通过审核。",
                Detail = $"留言者：{message.VisitorName}",
                IconType = "success"
            });
        }

        // ============================================================
        // 16. 留言审核（删除）
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> RejectMessage(int messageId)
        {
            var message = await _dataSync.GetMessageByIdAsync(messageId);
            if (message == null)
            {
                return View("AuditResult", new AuditResultViewModel
                {
                    Success = false,
                    Title = "❌ 操作失败",
                    Message = "留言不存在。",
                    IconType = "fail"
                });
            }

            await _dataSync.DeleteMessageAsync(messageId);

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    message.Email,
                    message.VisitorName,
                    "message_reject",
                    "您的留言审核未通过，已被删除。",
                    "请遵守留言规范重新发布。"
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return View("AuditResult", new AuditResultViewModel
            {
                Success = false,
                Title = "🗑️ 留言已删除",
                Message = $"留言已删除。",
                Detail = $"留言者：{message.VisitorName}",
                IconType = "fail"
            });
        }

        // ============================================================
        // 17. 关于我编辑
        // ============================================================

        public async Task<IActionResult> About()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            var sections = await _dataSync.GetAboutMeAsync();
            return View(sections);
        }

        [HttpPost]
        public async Task<IActionResult> UpdateAboutMe([FromBody] Dictionary<string, string> data)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            try
            {
                var sections = await _dataSync.GetAboutMeAsync();

                foreach (var item in data)
                {
                    var key = item.Key;
                    var value = item.Value;

                    if (key.StartsWith("social_"))
                        continue;

                    var section = sections.FirstOrDefault(s => s.SectionKey == key);
                    if (section != null)
                    {
                        section.Content = value;
                        section.UpdatedAt = DateTime.Now;
                        await _dataSync.UpdateAboutMeAsync(section);
                    }
                }

                var socialSection = sections.FirstOrDefault(s => s.SectionKey == "social");
                if (socialSection != null)
                {
                    var socialParts = new List<string>();
                    if (!string.IsNullOrEmpty(data.GetValueOrDefault("social_github")))
                        socialParts.Add($"github:{data["social_github"]}");
                    if (!string.IsNullOrEmpty(data.GetValueOrDefault("social_twitter")))
                        socialParts.Add($"twitter:{data["social_twitter"]}");
                    if (!string.IsNullOrEmpty(data.GetValueOrDefault("social_linkedin")))
                        socialParts.Add($"linkedin:{data["social_linkedin"]}");
                    if (!string.IsNullOrEmpty(data.GetValueOrDefault("social_discord")))
                        socialParts.Add($"discord:{data["social_discord"]}");

                    socialSection.Content = string.Join("|", socialParts);
                    socialSection.UpdatedAt = DateTime.Now;
                    await _dataSync.UpdateAboutMeAsync(socialSection);
                }

                return Json(new { success = true, message = "保存成功" });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ex.Message });
            }
        }

        // ============================================================
        // 18. 发送通知给用户
        // ============================================================

        [HttpPost]
        public async Task<IActionResult> SendNotification(int userId, string title, string message, string type)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
                return Json(new { success = false, message = "用户不存在" });

            if (user.IsDeleted)
                return Json(new { success = false, message = "用户已被删除" });

            var loginToken = await _dataSync.CreateLoginTokenAsync(userId);

            try
            {
                var emailHtml = BuildAdminNoticeEmailHtml(user.Username, title, message, loginToken);

                await _emailService.SendEmailAsync(user.Email, $"📬 {title} - Chris hopper 个人网站", emailHtml);
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = $"邮件发送失败: {ex.Message}" });
            }

            try
            {
                var notification = new Notification
                {
                    UserId = userId,
                    Title = title,
                    Message = message,
                    Type = type,
                    IsRead = false,
                    CreatedAt = DateTime.Now
                };
                await _dataSync.AddNotificationAsync(notification);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"通知保存失败: {ex.Message}");
            }

            return Json(new { success = true, message = $"✅ 通知已发送给 {user.Username}" });
        }

        // ============================================================
        // 🏷️ 网站版本 / 更新日志管理
        // ============================================================

        public async Task<IActionResult> Versions()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            var versions = await _dataSync.GetSiteVersionsAsync();
            ViewBag.PendingCount = versions.Count(v => v.NotifyStatus == "pending");
            ViewBag.SentCount = versions.Count(v => v.NotifyStatus == "sent");
            return View(versions);
        }

        [HttpPost]
        public async Task<IActionResult> CreateVersion(string version, string title, string notes, string notifyChoice)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            if (string.IsNullOrWhiteSpace(version))
                return Json(new { success = false, message = "请填写版本号" });

            var normalizedStatus = notifyChoice == "send" ? "sent"
                : notifyChoice == "pending" ? "pending"
                : "none";

            var siteVersion = new SiteVersion
            {
                Version = version.Trim(),
                Title = (title ?? "").Trim(),
                Notes = (notes ?? "").Trim(),
                NotifyStatus = normalizedStatus,
                ReleaseDate = DateTime.Now,
                CreatedAt = DateTime.Now
            };

            await _dataSync.AddSiteVersionAsync(siteVersion);

            string extraMsg = "";
            if (notifyChoice == "send")
            {
                var (ok, fail) = await BroadcastVersionNotificationAsync(new[] { siteVersion });
                siteVersion.NotifyStatus = "sent";
                siteVersion.NotifiedAt = DateTime.Now;
                await _dataSync.UpdateSiteVersionAsync(siteVersion);
                extraMsg = $" ✅ 已通知 {ok} 位用户" + (fail > 0 ? $"，{fail} 位失败" : "");
            }

            return Json(new { success = true, message = $"✅ 版本 {siteVersion.Version} 已发布" + extraMsg });
        }

        [HttpPost]
        public async Task<IActionResult> SendVersionNotification(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var v = await _dataSync.GetSiteVersionByIdAsync(id);
            if (v == null)
                return Json(new { success = false, message = "版本不存在" });

            var (ok, fail) = await BroadcastVersionNotificationAsync(new[] { v });
            v.NotifyStatus = "sent";
            v.NotifiedAt = DateTime.Now;
            await _dataSync.UpdateSiteVersionAsync(v);

            return Json(new { success = true, message = $"✅ 已发送更新通知给 {ok} 位用户" + (fail > 0 ? $"，{fail} 位失败" : "") });
        }

        [HttpPost]
        public async Task<IActionResult> SendVersionNotifications([FromBody] List<int> ids)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            if (ids == null || !ids.Any())
                return Json(new { success = false, message = "请选择要合并发送的版本" });

            var versions = await _dataSync.GetSiteVersionsAsync();
            var selected = versions.Where(v => ids.Contains(v.Id) && v.NotifyStatus == "pending")
                                   .OrderBy(v => v.ReleaseDate)
                                   .ToList();

            if (!selected.Any())
                return Json(new { success = false, message = "所选版本中没有「留存」状态的记录" });

            var (ok, fail) = await BroadcastVersionNotificationAsync(selected);
            var now = DateTime.Now;
            foreach (var v in selected)
            {
                v.NotifyStatus = "sent";
                v.NotifiedAt = now;
                await _dataSync.UpdateSiteVersionAsync(v);
            }

            return Json(new { success = true, message = $"✅ 已合并发送 {selected.Count} 个版本的更新通知给 {ok} 位用户" + (fail > 0 ? $"，{fail} 位失败" : "") });
        }

        [HttpPost]
        public async Task<IActionResult> MarkVersionNoNotify(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var v = await _dataSync.GetSiteVersionByIdAsync(id);
            if (v == null)
                return Json(new { success = false, message = "版本不存在" });

            v.NotifyStatus = "none";
            await _dataSync.UpdateSiteVersionAsync(v);
            return Json(new { success = true, message = "✅ 已改为「不发送通知」" });
        }

        [HttpPost]
        public async Task<IActionResult> DeleteVersion(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            await _dataSync.DeleteSiteVersionAsync(id);
            return Json(new { success = true, message = "🗑️ 版本已删除" });
        }

        private async Task<(int ok, int fail)> BroadcastVersionNotificationAsync(IEnumerable<SiteVersion> versions)
        {
            var list = versions.ToList();
            var users = await _dataSync.GetAllUsersAsync();
            var targets = users.Where(u => !u.IsDeleted).ToList();

            var title = list.Count == 1
                ? $"🆕 网站更新 {list[0].Version}"
                : $"🆕 网站更新（合并 {list.Count} 个版本）";

            var message = BuildVersionMessage(list);
            int ok = 0;
            int fail = 0;

            foreach (var user in targets)
            {
                try
                {
                    var notification = new Notification
                    {
                        UserId = user.Id,
                        Title = title,
                        Message = message,
                        Type = "info",
                        IsRead = false,
                        CreatedAt = DateTime.Now
                    };
                    await _dataSync.AddNotificationAsync(notification);
                    ok++;
                }
                catch
                {
                    fail++;
                }

                // 尽力而为地发送邮件（失败不阻断站内通知）
                try
                {
                    var emailHtml = BuildVersionEmailHtml(title, list);
                    await _emailService.SendEmailAsync(user.Email, $"{title} - Chris hopper 个人网站", emailHtml);
                }
                catch { /* 忽略邮件异常 */ }
            }

            return (ok, fail);
        }

        private string BuildVersionMessage(List<SiteVersion> list)
        {
            var lines = new List<string>();
            foreach (var v in list)
            {
                var note = string.IsNullOrWhiteSpace(v.Notes) ? "本次更新带来一些改进和修复。" : v.Notes;
                lines.Add($"📌 {v.Version}{(string.IsNullOrWhiteSpace(v.Title) ? "" : $" · {v.Title}")}\n{note}");
            }
            return string.Join("\n\n", lines);
        }

        /// <summary>
        /// 管理员来信（单发 / 批量共用）：沿用自动登录链接，整封邮件套用星图品牌版式，所有管理员输入均先编码。
        /// </summary>
        private string BuildAdminNoticeEmailHtml(string username, string title, string message, string loginToken)
        {
            var body = B.P($"{B.Encode(username)}，你好：") +
                       B.P("来自 Chris hopper 个人网站的一封管理员来信，请查收。") +
                       B.Quote(title, "来信主题") +
                       B.InfoBox(
                           $"<div style='font-size:11px;line-height:1.7;letter-spacing:.12em;color:{B.Muted};margin-bottom:7px;'>MESSAGE · 来信内容</div>" +
                           $"<div style='font-size:16px;line-height:1.9;color:{B.Ink};'>{B.EncodeMultiline(message)}</div>",
                           "gold");
            return B.Build(
                subject: title,
                title: "有一封来信，请你拆阅。",
                bodyHtml: body,
                eyebrow: "NOTE FROM THE CURATOR · 管理员来信",
                preheader: $"{username}，你收到了一封主题为《{title}》的新邮件。",
                actions: new[] { new MyPersonalWebsite.Services.EmailAction("查看详情", $"{B.PublicBaseUrl}/Auth/AutoLogin?token={loginToken}") },
                accent: "gold",
                finePrint: "点击按钮后将自动登录查看，无需输入密码。",
                footerNote: "你收到这封邮件，是因为 Chris hopper 个人网站的管理员向你发送了通知。");
        }

        private string BuildVersionEmailHtml(string title, List<SiteVersion> list)
        {
            var items = new System.Text.StringBuilder();
            foreach (var v in list)
            {
                var versionLabel = string.IsNullOrWhiteSpace(v.Title) ? v.Version : $"{v.Version} · {v.Title}";
                var note = string.IsNullOrWhiteSpace(v.Notes) ? "本次更新带来一些改进和修复。" : v.Notes;
                items.Append(
                    $"<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;margin:0 0 13px;background-color:#13162a;border:1px solid #2e3151;border-radius:15px;'><tr><td style='padding:17px 18px;'>" +
                    $"<div style='font-family:{B.Mono};font-size:12px;line-height:1.8;color:#f1d39a;letter-spacing:.08em;'>{B.Encode(versionLabel)}</div>" +
                    $"<div style='margin-top:7px;font-size:15px;line-height:1.9;color:#dddce8;'>{B.EncodeMultiline(note)}</div>" +
                    "</td></tr></table>");
            }
            var body = B.P("这一次，星图又向前长了一点。以下是本次更新带来的变化：") + items;
            return B.Build(
                subject: title,
                title: string.IsNullOrWhiteSpace(title) ? "星图更新日志" : title,
                bodyHtml: body,
                eyebrow: "CHANGELOG · 星图更新",
                preheader: "Chris hopper 个人网站发布了新的更新，来读读这一页星图。",
                actions: new[] { new MyPersonalWebsite.Services.EmailAction("查看更新日志", $"{B.PublicBaseUrl}/Home/Changelog") },
                accent: "gold",
                finePrint: "感谢你与这座小宇宙一起成长。",
                footerNote: "你收到这封邮件，是因为你订阅了 Chris hopper 个人网站的更新通知。");
        }

        // ============================================================
        // 19. 封禁用户
        // ============================================================

        [HttpPost]
        public async Task<IActionResult> BanUser(int id, int hours, string reason, string note)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var user = await _dataSync.GetUserByIdAsync(id);
            if (user == null)
                return Json(new { success = false, message = "用户不存在" });

            if (user.IsAdmin)
                return Json(new { success = false, message = "不能封禁管理员" });

            var adminName = HttpContext.Session.GetString("Username") ?? "管理员";

            user.IsBanned = true;
            user.BanExpiry = hours > 0 ? DateTime.Now.AddHours(hours) : (DateTime?)null;
            user.BanReason = reason;
            user.BanNote = note;
            user.BannedAt = DateTime.Now;
            user.BannedBy = adminName;
            user.BanCount += 1;

            await _dataSync.UpdateUserAsync(user);

            try
            {
                await _emailService.SendBanNotificationAsync(
                    user.Email,
                    user.Username,
                    reason ?? "违反网站规定"
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return Json(new { success = true, message = $"已封禁用户 {user.Username}" });
        }

        // ============================================================
        // 20. 解封用户
        // ============================================================

        [HttpPost]
        public async Task<IActionResult> UnbanUser(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var user = await _dataSync.GetUserByIdAsync(id);
            if (user == null)
                return Json(new { success = false, message = "用户不存在" });

            user.IsBanned = false;
            user.BanExpiry = null;
            user.BanReason = null;
            user.BanNote = null;

            await _dataSync.UpdateUserAsync(user);

            try
            {
                await _emailService.SendUnbanNotificationAsync(
                    user.Email,
                    user.Username
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return Json(new { success = true, message = $"已解封用户 {user.Username}" });
        }

        // ============================================================
        // 21. 删除用户
        // ============================================================

        [HttpPost]
        public async Task<IActionResult> DeleteUser(int id, string reason, string note)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var user = await _dataSync.GetUserByIdAsync(id);
            if (user == null)
                return Json(new { success = false, message = "用户不存在" });

            if (user.IsAdmin)
                return Json(new { success = false, message = "不能删除管理员" });

            user.IsDeleted = true;
            user.DeletedAt = DateTime.Now;
            user.DeleteReason = reason;
            user.DeleteNote = note;

            await _dataSync.UpdateUserAsync(user);

            // 依隐私声明：账号注销时同步清理该用户的人格星图测评数据（报告、答案、头衔、AI 日志、同意记录与配额）。
            try
            {
                await _mbtiService.DeleteMyDataAsync(id);
                Console.WriteLine($"🧹 已同步清理用户 {user.Username} 的人格星图数据");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"清理人格星图数据失败（用户 {id}）: {ex.Message}");
            }

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    user.Email, user.Username, "delete",
                    reason ?? "违反网站规定", note ?? "无");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return Json(new { success = true, message = $"已删除用户 {user.Username}" });
        }

        // ============================================================
        // 22. 激活用户
        // ============================================================

        [HttpPost]
        public async Task<IActionResult> ActivateUser(int userId)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
                return Json(new { success = false, message = "用户不存在" });

            user.IsEmailVerified = true;
            await _dataSync.UpdateUserAsync(user);

            try
            {
                await _emailService.SendUserActionNotificationAsync(
                    user.Email, user.Username, "activate", "管理员已激活您的账号", null);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
            }

            return Json(new { success = true, message = "用户已激活" });
        }

        // ============================================================
        // 📚 题库管理
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> QuestionBank()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return RedirectToAction("Login", "Auth");

            var questions = await _dataSync.GetAllBankQuestionsAsync();
            questions = questions.OrderBy(q => q.Id).ToList();
            return View(questions);
        }

        [HttpGet]
        public async Task<IActionResult> GetQuestionDetail(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var q = await _dataSync.GetBankQuestionByIdAsync(id);
            if (q == null)
                return Json(new { success = false, message = "题目不存在" });

            return Json(new
            {
                success = true,
                data = new
                {
                    q.Id,
                    q.Question,
                    q.Answer,
                    q.Pinyin,
                    q.Hint,
                    q.Category,
                    q.Difficulty,
                    q.IsActive,
                    q.UseCount,
                    q.CreatedAt
                }
            });
        }

        [HttpPost]
        public async Task<IActionResult> ToggleQuestionStatus(int id, bool enable)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            await _dataSync.ToggleQuestionStatusAsync(id, enable);
            return Json(new { success = true });
        }

        [HttpPost]
        public async Task<IActionResult> DeleteQuestion(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            await _dataSync.DeleteBankQuestionAsync(id);
            return Json(new { success = true });
        }

        [HttpPost]
        public async Task<IActionResult> AddSingleQuestion([FromBody] AddQuestionRequest request)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            if (string.IsNullOrEmpty(request.Question) || string.IsNullOrEmpty(request.Answer))
                return Json(new { success = false, message = "题目和答案不能为空" });

            var question = new BankQuestion
            {
                Question = request.Question,
                Answer = request.Answer,
                Pinyin = request.Pinyin ?? "",
                Hint = request.Hint ?? "",
                Difficulty = request.Difficulty > 0 ? request.Difficulty : 1,
                Category = string.IsNullOrEmpty(request.Category) ? "综合" : request.Category,
                IsActive = true,
                CreatedAt = DateTime.Now
            };

            await _dataSync.AddBankQuestionAsync(question);
            return Json(new { success = true });
        }

        public class AddQuestionRequest
        {
            public string Question { get; set; } = string.Empty;
            public string Answer { get; set; } = string.Empty;
            public string Pinyin { get; set; } = string.Empty;
            public string Hint { get; set; } = string.Empty;
            public int Difficulty { get; set; } = 1;
            public string Category { get; set; } = "综合";
        }

        [HttpPost]
        public async Task<IActionResult> BatchAddQuestions([FromBody] BatchAddRequest request)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            if (request.Questions == null || !request.Questions.Any())
                return Json(new { success = false, message = "请至少添加一道题" });

            int successCount = 0;
            int failCount = 0;
            var errors = new List<string>();

            for (int i = 0; i < request.Questions.Count; i++)
            {
                var q = request.Questions[i];
                try
                {
                    if (string.IsNullOrEmpty(q.Question) || string.IsNullOrEmpty(q.Answer))
                    {
                        failCount++;
                        errors.Add($"第{i + 1}行：题目或答案为空");
                        continue;
                    }

                    var question = new BankQuestion
                    {
                        Question = q.Question,
                        Answer = q.Answer,
                        Pinyin = q.Pinyin ?? "",
                        Hint = q.Hint ?? "",
                        Difficulty = q.Difficulty > 0 ? q.Difficulty : 1,
                        Category = string.IsNullOrEmpty(q.Category) ? "综合" : q.Category,
                        IsActive = true,
                        CreatedAt = DateTime.Now
                    };

                    await _dataSync.AddBankQuestionAsync(question);
                    successCount++;
                }
                catch (Exception ex)
                {
                    failCount++;
                    errors.Add($"第{i + 1}行：{ex.Message}");
                }
            }

            return Json(new
            {
                success = true,
                count = successCount,
                failCount = failCount,
                errors = errors.Count > 0 ? string.Join("; ", errors.Take(5)) + (errors.Count > 5 ? $" 等{errors.Count - 5}条错误" : "") : null
            });
        }

        public class BatchAddRequest
        {
            public List<BankQuestionInput> Questions { get; set; } = new();
        }

        public class BankQuestionInput
        {
            public string Question { get; set; } = string.Empty;
            public string Answer { get; set; } = string.Empty;
            public string Pinyin { get; set; } = string.Empty;
            public string Hint { get; set; } = string.Empty;
            public int Difficulty { get; set; } = 1;
            public string Category { get; set; } = "综合";
        }

        // ============================================================
        // 🗓️ 更换某天的题目
        // ============================================================

        [HttpPost]
        public async Task<IActionResult> ReplaceQuestion(string date, int newQuestionId)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            if (string.IsNullOrEmpty(date) || newQuestionId <= 0)
                return Json(new { success = false, message = "参数错误" });

            try
            {
                await _dataSync.ExecuteSqlAsync($"DELETE FROM DailyQuestions WHERE Date = '{date}'");

                var sql = $@"INSERT INTO DailyQuestions (
                    QuestionId, Date, CreatedAt
                ) VALUES (
                    {newQuestionId}, '{date}', '{DateTime.Now:yyyy-MM-dd HH:mm:ss}'
                )";

                await _dataSync.ExecuteSqlAsync(sql);

                await _dataSync.ExecuteSqlAsync(
                    $"UPDATE DailyQuestionBank SET UseCount = UseCount + 1, UsedAt = '{DateTime.Now:yyyy-MM-dd HH:mm:ss}' WHERE Id = {newQuestionId}"
                );

                return Json(new { success = true, message = "✅ 题目已更换" });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = $"更换失败: {ex.Message}" });
            }
        }

        // ============================================================
        // 🗑️ 题库去重
        // ============================================================

        [HttpPost]
        public async Task<IActionResult> DeduplicateQuestions()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            try
            {
                var allQuestions = await _dataSync.GetAllBankQuestionsAsync();
                var seen = new HashSet<string>();
                var duplicateIds = new List<int>();

                foreach (var q in allQuestions)
                {
                    var key = $"{q.Question}_{q.Answer}";
                    if (seen.Contains(key))
                    {
                        duplicateIds.Add(q.Id);
                    }
                    else
                    {
                        seen.Add(key);
                    }
                }

                if (duplicateIds.Any())
                {
                    foreach (var id in duplicateIds)
                    {
                        await _dataSync.DeleteBankQuestionAsync(id);
                    }
                }

                return Json(new
                {
                    success = true,
                    message = $"✅ 已删除 {duplicateIds.Count} 道重复题目",
                    deletedCount = duplicateIds.Count
                });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = $"去重失败: {ex.Message}" });
            }
        }

        // ============================================================
        // ⭐ 获取所有用户简要信息
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> GetAllUsersBrief()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var users = await _dataSync.GetAllUsersAsync();
            var brief = users
                .Where(u => !u.IsDeleted)
                .Select(u => new
                {
                    id = u.Id,
                    username = u.Username,
                    avatarUrl = u.AvatarUrl,
                    isAvatarApproved = u.IsAvatarApproved,
                    isAdmin = u.IsAdmin
                })
                .ToList();

            return Json(new { success = true, users = brief });
        }

        // ============================================================
        // ⭐ 设置受限用户
        // ============================================================

        [HttpPost]
        public async Task<IActionResult> SetRestricted(int userId, bool restricted, string? reason = null)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var user = await _dataSync.GetUserByIdAsync(userId);
            if (user == null)
                return Json(new { success = false, message = "用户不存在" });

            if (user.IsAdmin)
                return Json(new { success = false, message = "不能操作管理员" });

            user.IsRestricted = restricted;
            user.RestrictionReason = restricted ? (reason ?? "管理员手动设置") : null;

            await _dataSync.UpdateUserAsync(user);

            // ⭐ 如果当前登录用户就是被操作的用户，更新 Session
            var currentUserId = HttpContext.Session.GetInt32("UserId");
            if (currentUserId.HasValue && currentUserId.Value == userId)
            {
                HttpContext.Session.SetInt32("IsRestricted", restricted ? 1 : 0);
            }

            return Json(new
            {
                success = true,
                message = restricted ? $"✅ {user.Username} 已设为受限用户" : $"✅ {user.Username} 已解除限制"
            });
        }



              // ============================================================
        // ⭐ 资源管理
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> ResourceManagement()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1) return RedirectToAction("Login", "Auth");

            var allRequests = await _dataSync.GetAllResourceRequestsAsync();

            var pendingRequests = allRequests.Where(r => r.Status == "pending" || r.Status == "processing").ToList();
            var manualVerifyRequests = allRequests.Where(r => r.VerifyStatus == "manual_required" && r.Status != "completed" && r.Status != "rejected").ToList();
            var processedRequests = allRequests.Where(r => r.Status == "completed" || r.Status == "rejected" || r.Status == "refunded").ToList();

            ViewBag.PendingCount = pendingRequests.Count;
            ViewBag.PendingRequests = pendingRequests;
            ViewBag.ManualVerifyCount = manualVerifyRequests.Count;
            ViewBag.ManualVerifyRequests = manualVerifyRequests;
            ViewBag.ProcessedCount = processedRequests.Count;
            ViewBag.ProcessedRequests = processedRequests.Take(50).ToList();
            ViewBag.TotalCount = allRequests.Count;

            // 兼容旧视图（支付相关已移除）
            ViewBag.PendingPaymentCount = 0;
            ViewBag.PendingPaymentRequests = new List<ResourceRequest>();
            ViewBag.PaidRequests = new List<ResourceRequest>();

            return View();
        }

        // ⭐ GET - 显示处理页面
        [HttpGet]
        public async Task<IActionResult> ProcessResource(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1) return RedirectToAction("Login", "Auth");

            var request = await _dataSync.GetResourceRequestByIdAsync(id);
            if (request == null) return NotFound();

            ViewBag.AdminName = HttpContext.Session.GetString("Username") ?? "管理员";
            return View(request);
        }

        // ⭐ POST - 提交处理（支持多个附件）
        [HttpPost]
        public async Task<IActionResult> ProcessResource(ResourceRequest request, List<IFormFile>? resourceFiles)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1) return RedirectToAction("Login", "Auth");

            var existing = await _dataSync.GetResourceRequestByIdAsync(request.Id);
            if (existing == null) return NotFound();

            // ⭐ 收集所有附件（最多200个）
            var attachments = new List<(byte[] Data, string Name)>();

            if (resourceFiles != null && resourceFiles.Any())
            {
                // 限制最多200个文件
                var files = resourceFiles.Take(200).ToList();
                
                foreach (var file in files)
                {
                    if (file.Length > 0)
                    {
                        using var memoryStream = new MemoryStream();
                        await file.CopyToAsync(memoryStream);
                        attachments.Add((memoryStream.ToArray(), file.FileName));
                        Console.WriteLine($"📎 附件已读取: {file.FileName} ({file.Length} bytes)");
                    }
                }
            }

            // 更新申请状态
            existing.Status = request.Status;
            existing.FoundTypes = request.FoundTypes ?? "";
            existing.NotFoundTypes = request.NotFoundTypes ?? "";
            existing.AdminNote = request.AdminNote ?? "";
            existing.AdminName = HttpContext.Session.GetString("Username") ?? "管理员";
            existing.ProcessedAt = DateTime.Now;

            // 人工核验
            if (existing.VerifyStatus == "manual_required")
            {
                var isFollowVerified = Request.Form["IsFollowVerified"].ToString();
                if (isFollowVerified == "true")
                {
                    existing.VerifyStatus = "auto_verified";
                    existing.IsFollowVerified = true;
                    existing.FollowVerifyError = null;
                }
                else
                {
                    existing.VerifyStatus = "rejected";
                    existing.IsFollowVerified = false;
                    existing.FollowVerifyError = "管理员人工核验未通过";
                }
            }

            await _dataSync.UpdateResourceRequestAsync(existing);
            
            // ⭐ 发送邮件（多个附件）
            await _emailService.SendResourceResultEmailWithAttachmentsAsync(existing, attachments);

            TempData["Success"] = $"✅ 资源已处理，{attachments.Count} 个附件已发送给用户";
            return RedirectToAction("ResourceManagement");
        }

       

        [HttpPost]
        public async Task<IActionResult> ConfirmPayment(int requestId, string? note)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1)
                return Json(new { success = false, message = "权限不足" });

            var request = await _dataSync.GetResourceRequestByIdAsync(requestId);
            if (request == null)
                return Json(new { success = false, message = "申请不存在" });

            if (request.IsPaid)
                return Json(new { success = false, message = "该订单已确认收款" });

            var adminName = HttpContext.Session.GetString("Username") ?? "管理员";

            await _dataSync.ConfirmPaymentAsync(requestId, adminName, note);

            try
            {
                await _emailService.SendPaymentConfirmedEmailAsync(request);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"支付确认邮件发送失败: {ex.Message}");
            }

            return Json(new { success = true, message = $"✅ 已确认收款 #{request.OrderId}" });
        }

        [HttpPost]
        public async Task<IActionResult> ManualVerifyFollow(int requestId, bool approved)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1) return Json(new { success = false, message = "权限不足" });

            var request = await _dataSync.GetResourceRequestByIdAsync(requestId);
            if (request == null) return Json(new { success = false, message = "申请不存在" });

            if (approved)
            {
                request.VerifyStatus = "auto_verified";
                request.IsFollowVerified = true;
                request.FollowVerifyError = null;
            }
            else
            {
                request.VerifyStatus = "rejected";
                request.IsFollowVerified = false;
                request.FollowVerifyError = "管理员人工核验未通过";
            }

            await _dataSync.UpdateResourceRequestAsync(request);

            return Json(new { success = true, message = approved ? "✅ 已通过人工核验" : "❌ 已拒绝" });
        }
        [HttpPost]
        public async Task<IActionResult> DeleteResourceRequest(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1) return Json(new { success = false, message = "权限不足" });

            await _dataSync.DeleteResourceRequestAsync(id);
            return Json(new { success = true, message = "已删除" });
        }

        
       
        // ============================================================
        // 辅助方法
        // ============================================================

        private int ParseQuestionIdFromJson(string json)
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var row = rows[0];
                            var cols = result.GetProperty("cols");

                            for (int i = 0; i < cols.GetArrayLength(); i++)
                            {
                                var colName = cols[i].GetProperty("name").GetString();
                                if (colName == "QuestionId")
                                {
                                    var element = row[i];
                                    var value = element.ValueKind == JsonValueKind.Object && element.TryGetProperty("value", out var v) ? v : element;
                                    return value.ValueKind == JsonValueKind.Number ? value.GetInt32() : 0;
                                }
                            }
                        }
                    }
                }
                return 0;
            }
            catch { return 0; }
        }

        private async Task AutoScheduleMissingDaysAsync()
        {
            var today = DateTime.Today;
            var random = new Random();

            var allQuestions = await _dataSync.GetAllBankQuestionsAsync();
            var availableQuestions = allQuestions
                .Where(q => q.IsActive)
                .ToList();

            if (!availableQuestions.Any()) return;

            var usedQuestions = new HashSet<int>();

            for (int i = 0; i < 7; i++)
            {
                var date = today.AddDays(i);
                var dateStr = date.ToString("yyyy-MM-dd");

                var checkResult = await _dataSync.QueryAsync(
                    $"SELECT QuestionId FROM DailyQuestions WHERE Date = '{dateStr}' LIMIT 1"
                );

                if (!checkResult.Contains("\"rows\":[]"))
                {
                    var existingId = ParseQuestionIdFromJson(checkResult);
                    if (existingId > 0)
                    {
                        usedQuestions.Add(existingId);
                        continue;
                    }
                }

                var candidate = availableQuestions
                    .Where(q => !usedQuestions.Contains(q.Id))
                    .OrderBy(q => q.UseCount)
                    .ThenBy(q => random.Next())
                    .FirstOrDefault();

                if (candidate == null)
                {
                    usedQuestions.Clear();
                    candidate = availableQuestions
                        .Where(q => !usedQuestions.Contains(q.Id))
                        .OrderBy(q => q.UseCount)
                        .ThenBy(q => random.Next())
                        .FirstOrDefault();
                }

                if (candidate != null)
                {
                    usedQuestions.Add(candidate.Id);

                    var sql = $@"INSERT INTO DailyQuestions (
                        QuestionId, Date, CreatedAt
                    ) VALUES (
                        {candidate.Id}, '{dateStr}', '{DateTime.Now:yyyy-MM-dd HH:mm:ss}'
                    )";

                    await _dataSync.ExecuteSqlAsync(sql);
                    Console.WriteLine($"🤖 AI自动安排 {dateStr}: {candidate.Question} (难度: {candidate.Difficulty}⭐)");
                }
            }
        }

        private DailyQuestion? ParseDailyQuestionFromJson(string json)
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var row = rows[0];
                            var cols = result.GetProperty("cols");

                            var q = new DailyQuestion();

                            for (int i = 0; i < cols.GetArrayLength(); i++)
                            {
                                var colName = cols[i].GetProperty("name").GetString();
                                var element = row[i];

                                var value = element;
                                if (element.ValueKind == JsonValueKind.Object && element.TryGetProperty("value", out var v))
                                {
                                    value = v;
                                }

                                if (value.ValueKind == JsonValueKind.Null)
                                {
                                    continue;
                                }

                                switch (colName)
                                {
                                    case "Id":
                                        q.Id = value.ValueKind == JsonValueKind.Number ? value.GetInt32() : 0;
                                        break;
                                    case "QuestionId":
                                        q.QuestionId = value.ValueKind == JsonValueKind.Number ? value.GetInt32() : 0;
                                        break;
                                    case "Date":
                                        q.Date = value.ValueKind == JsonValueKind.String ? DateTime.Parse(value.GetString() ?? "") : DateTime.Now;
                                        break;
                                    case "Question":
                                        q.Question = value.ValueKind == JsonValueKind.String ? value.GetString() ?? "" : "";
                                        break;
                                    case "Answer":
                                        q.Answer = value.ValueKind == JsonValueKind.String ? value.GetString() ?? "" : "";
                                        break;
                                    case "Category":
                                        q.Category = value.ValueKind == JsonValueKind.String ? value.GetString() ?? "综合" : "综合";
                                        break;
                                    case "Difficulty":
                                        q.Difficulty = value.ValueKind == JsonValueKind.Number ? value.GetInt32() : 1;
                                        break;
                                }
                            }
                            return q;
                        }
                    }
                }
                return null;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"解析每日题目失败: {ex.Message}");
                return null;
            }
        }
   
        // ============================================================
        // 扫码注册通行证（管理员）
        // ============================================================

        [HttpGet]
        public async Task<IActionResult> RegistrationPasses()
        {
            if (!IsAdminLoggedIn()) return RedirectToAction("Login", "Auth");
            var model = new RegistrationPassesViewModel
            {
                Passes = await _registrationPassService.GetRecentAsync(),
                Message = TempData["RegistrationPassMessage"] as string,
                Error = TempData["RegistrationPassError"] as string
            };
            return View(model);
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> GenerateRegistrationPass(
            string? email, string? realName, string? tag,
            string? adminNote, int validityDays = 7)
        {
            if (!IsAdminLoggedIn()) return RedirectToAction("Login", "Auth");
            var model = new RegistrationPassesViewModel
            {
                Email = email,
                RealName = realName,
                Tag = tag,
                AdminNote = adminNote,
                ValidityDays = validityDays
            };

            try
            {
                var createdBy = HttpContext.Session.GetString("Username") ?? "管理员";
                var result = await _registrationPassService.CreateAsync(
                    email, realName, tag, adminNote, validityDays, createdBy);
                if (!result.Success || result.Pass == null)
                {
                    model.Error = result.Error ?? "生成失败，请检查填写内容";
                    model.Passes = await _registrationPassService.GetRecentAsync();
                    return View("RegistrationPasses", model);
                }

                TempData["RegistrationPassMessage"] = "注册通行证已生成。请让用户打开专属注册页，在扫码窗口依次扫描二维码与条形码，双重验证后即可填写用户名、设置密码与头像。";
                return RedirectToAction(nameof(RegistrationPassDetail), new { id = result.Pass.Id });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"生成注册通行证失败: {ex.Message}");
                model.Error = "生成失败，请稍后重试";
                model.Passes = await _registrationPassService.GetRecentAsync();
                return View("RegistrationPasses", model);
            }
        }

        [HttpGet]
        public async Task<IActionResult> RegistrationPassDetail(int id)
        {
            if (!IsAdminLoggedIn()) return RedirectToAction("Login", "Auth");
            var pass = await _registrationPassService.GetByIdAsync(id);
            if (pass == null)
            {
                TempData["RegistrationPassError"] = "注册通行证不存在或已被删除";
                return RedirectToAction(nameof(RegistrationPasses));
            }

            var registerUrl = BuildRegistrationUrl(pass.Token);
            ViewBag.RegisterUrl = registerUrl;
            ViewBag.QrDataUrl = _qrCodeService.GeneratePngBase64(registerUrl, 10);
            // 二维码用于进入专属注册页；Code 128 是独立的第二重验证码，不能由普通二维码代替。
            var barcodePayload = RegistrationPassCodePayload.Barcode(pass.Token);
            ViewBag.BarcodePayload = barcodePayload;
            ViewBag.BarcodeDataUrl = "data:image/png;base64," +
                                     Convert.ToBase64String(_barcodeService.GeneratePng(barcodePayload, 2, 170, 16));
            ViewBag.StatusMessage = TempData["RegistrationPassMessage"] as string;
            ViewBag.ErrorMessage = TempData["RegistrationPassError"] as string;
            return View(pass);
        }

        [HttpGet]
        public async Task<IActionResult> RegistrationPassQr(int id)
        {
            if (!IsAdminLoggedIn()) return RedirectToAction("Login", "Auth");
            var pass = await _registrationPassService.GetByIdAsync(id);
            if (pass == null) return NotFound();
            var dataUrl = _qrCodeService.GeneratePngBase64(BuildRegistrationUrl(pass.Token), 12);
            var comma = dataUrl.IndexOf(',');
            if (comma < 0) return NotFound();
            Response.Headers.CacheControl = "no-store";
            return File(Convert.FromBase64String(dataUrl[(comma + 1)..]), "image/png");
        }

        [HttpGet]
        public async Task<IActionResult> RegistrationPassBarcode(int id)
        {
            if (!IsAdminLoggedIn()) return RedirectToAction("Login", "Auth");
            var pass = await _registrationPassService.GetByIdAsync(id);
            if (pass == null) return NotFound();
            Response.Headers.CacheControl = "no-store";
            var barcodePayload = RegistrationPassCodePayload.Barcode(pass.Token);
            return File(_barcodeService.GeneratePng(barcodePayload, 2, 170, 16), "image/png");
        }

        [HttpGet]
        public async Task<IActionResult> RegistrationPassPdf(int id)
        {
            if (!IsAdminLoggedIn()) return RedirectToAction("Login", "Auth");
            var pass = await _registrationPassService.GetByIdAsync(id);
            if (pass == null) return NotFound();

            var nowUtc = DateTime.UtcNow;
            var registerUrl = BuildRegistrationUrl(pass.Token);
            var isActive = !pass.UsedAtUtc.HasValue && !pass.RevokedAtUtc.HasValue && pass.ExpiresAtUtc > nowUtc;
            string? qrDataUrl = null;
            string? barcodeDataUrl = null;
            if (isActive)
            {
                qrDataUrl = _qrCodeService.GeneratePngBase64(registerUrl, 12);
                var barcodePayload = RegistrationPassCodePayload.Barcode(pass.Token);
                barcodeDataUrl = "data:image/png;base64," +
                                 Convert.ToBase64String(_barcodeService.GeneratePng(barcodePayload, 2, 170, 16));
            }

            // 最终的 PDF 由管理员浏览器使用 html2canvas + jsPDF 生成。
            // 这里只返回一个轻量打印页面，避免 QuestPDF/Skia 在生产容器内占用上百 MB 内存。
            var model = new RegistrationPassPdfViewModel
            {
                Pass = pass,
                RegisterUrl = registerUrl,
                QrDataUrl = qrDataUrl,
                BarcodeDataUrl = barcodeDataUrl,
                ExportFileName = BuildRegistrationPassPdfFileName(pass),
                NowUtc = nowUtc
            };
            Response.Headers.CacheControl = "no-store";
            return View(model);
        }

        private static string BuildRegistrationPassPdfFileName(RegistrationPass pass)
        {
            var name = !string.IsNullOrWhiteSpace(pass.RealName)
                ? pass.RealName!.Trim()
                : !string.IsNullOrWhiteSpace(pass.Username)
                    ? pass.Username.Trim()
                    : "受邀新成员";
            var invalid = new HashSet<char>("<>:\"/\\|?*");
            var safe = new string(name.Where(ch => !char.IsControl(ch) && !invalid.Contains(ch)).ToArray()).Trim(' ', '.');
            if (safe.Length > 24) safe = safe[..24];
            if (string.IsNullOrWhiteSpace(safe)) safe = "受邀新成员";
            return $"扫码注册通行证-{pass.Id:00}-{safe}.pdf";
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> RevokeRegistrationPass(int id)
        {
            if (!IsAdminLoggedIn()) return RedirectToAction("Login", "Auth");
            try
            {
                var revokedBy = HttpContext.Session.GetString("Username") ?? "管理员";
                var result = await _registrationPassService.RevokeAsync(id, revokedBy);
                if (result.Success)
                    TempData["RegistrationPassMessage"] = result.Message;
                else
                    TempData["RegistrationPassError"] = result.Message;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"撤销注册通行证失败: {ex.Message}");
                TempData["RegistrationPassError"] = "撤销失败，请稍后重试";
            }
            return RedirectToAction(nameof(RegistrationPassDetail), new { id });
        }

        private bool IsAdminLoggedIn() => HttpContext.Session.GetInt32("IsAdmin") == 1;

        private string BuildRegistrationUrl(string token)
        {
            var relative = Url.Action("ShortRegistrationInvite", "Auth", new { token }) ?? $"/r/{token}";
            // 优先读取站点级 PublicBaseUrl（便于本地或反向代理覆盖）；未配置时复用
            // appsettings.json 中 BoardGame:PublicBaseUrl 的站点公网地址。
            var configured = (_configuration["PublicBaseUrl"] ?? _configuration["BoardGame:PublicBaseUrl"] ?? string.Empty)
                .Trim().TrimEnd('/');
            if (Uri.TryCreate(configured, UriKind.Absolute, out var uri) &&
                (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
            {
                return configured + relative;
            }
            return $"{Request.Scheme}://{Request.Host}{relative}";
        }

        // ============================================================
        // 辅助类
        // ============================================================

        public class DailyScheduleItem
        {
            public DateTime Date { get; set; }
            public string DateStr { get; set; } = string.Empty;
            public bool IsToday { get; set; }
            public bool IsPast { get; set; }
            public bool IsScheduled { get; set; }
            public int QuestionId { get; set; }
            public string Question { get; set; } = string.Empty;
            public string Answer { get; set; } = string.Empty;
            public string Category { get; set; } = "综合";
            public int Difficulty { get; set; } = 1;
        }
    }
}
