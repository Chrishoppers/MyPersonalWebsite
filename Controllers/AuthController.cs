using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Helpers;
using MyPersonalWebsite.Services;
using MyPersonalWebsite.Services.Mbti;
using System;
using System.Linq;
using System.IO;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;

namespace MyPersonalWebsite.Controllers
{
    public class AuthController : Controller
    {
        private readonly DataSyncService _dataSync;
        private readonly BrevoEmailService _emailService;
        private readonly RateLimitService _rateLimitService;
        private readonly AppDbContext _context;
        private readonly SvgCaptchaService _svgCaptchaService;
        private readonly MbtiLocalAuthService _localAuth;

        public AuthController(
            DataSyncService dataSync,
            BrevoEmailService emailService,
            RateLimitService rateLimitService,
            AppDbContext context,
            SvgCaptchaService svgCaptchaService,
            MbtiLocalAuthService localAuth)
        {
            _dataSync = dataSync;
            _emailService = emailService;
            _rateLimitService = rateLimitService;
            _context = context;
            _svgCaptchaService = svgCaptchaService;
            _localAuth = localAuth;
        }

        // ============================================================
        // 注册 GET
        // ============================================================
        [HttpGet]
        public IActionResult Register()
        {
            return View();
        }

        // ============================================================
        // 注册 POST
        // ============================================================
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Register(string username, string email, string password, string? svgCaptcha, IFormFile? avatar)
        {
            // 仅使用本地 SVG 图形验证码
            if (string.IsNullOrEmpty(svgCaptcha) || !_svgCaptchaService.VerifyCaptcha(svgCaptcha))
            {
                ModelState.AddModelError("", "验证码验证失败，请刷新后重试");
                ViewBag.ResetCaptcha = true;
                return View();
            }

            // 限流检查
            var clientIp = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
            if (!_rateLimitService.CanRegister(clientIp))
            {
                var remainMinutes = _rateLimitService.GetRemainingMinutes(clientIp);
                ModelState.AddModelError("", $"注册尝试过于频繁，请等待 {remainMinutes} 分钟后再试");
                return View();
            }

            // 检查用户名是否已存在
            var existingUser = await _dataSync.GetUserByUsernameAsync(username);
            if (existingUser != null)
            {
                ModelState.AddModelError("", "用户名已被使用，请更换");
                return View();
            }

            // 检查邮箱是否已注册
            existingUser = await _dataSync.GetUserByEmailAsync(email);
            if (existingUser != null)
            {
                ModelState.AddModelError("", "邮箱已被注册，请更换");
                return View();
            }
             // ⭐ 检测是否通过二维码进入（从 Query 参数获取）
    var isFromQR = Request.Query.ContainsKey("from") && Request.Query["from"] == "qr";
    
    // ⭐ 检测是否通过二维码进入（从 Referer 检测）
    var referer = Request.Headers["Referer"].ToString();
    if (!isFromQR && !string.IsNullOrEmpty(referer))
    {
        isFromQR = referer.Contains("qr") || referer.Contains("Resource");
    }

    

            // 生成验证码
            var code = new Random().Next(100000, 999999).ToString();

            // 头像转 Base64（最大 5MB）
            string? avatarData = null;
            if (avatar != null && avatar.Length > 0)
            {
                var allowedTypes = new[] { "image/jpeg", "image/png", "image/gif", "image/webp" };
                if (!allowedTypes.Contains(avatar.ContentType))
                {
                    ModelState.AddModelError("", "头像仅支持 JPG、PNG、GIF、WebP 格式");
                    return View();
                }
                if (avatar.Length > 5 * 1024 * 1024)
                {
                    ModelState.AddModelError("", "头像不能超过 5MB");
                    return View();
                }

                using var memoryStream = new MemoryStream();
                await avatar.CopyToAsync(memoryStream);
                var imageBytes = memoryStream.ToArray();
                var base64 = Convert.ToBase64String(imageBytes);
                avatarData = $"data:{avatar.ContentType};base64,{base64}";
            }

            // 创建用户
            var newUser = new User
            {
                Username = username,
                Email = email,
                PasswordHash = PasswordHelper.HashPassword(password),
                VerificationCode = code,
                VerificationCodeExpiry = DateTime.Now.AddMinutes(10),
                IsEmailVerified = false,
                IsAdmin = false,
                IsApproved = false,
                IsBanned = false,
                IsDeleted = false,
                CreatedAt = DateTime.Now,
                AvatarUrl = avatarData,
                IsAvatarApproved = false,
                AvatarSubmittedAt = avatarData != null ? DateTime.Now : null,
                // ⭐ 标记受限用户
        IsRestricted = isFromQR,
        RestrictionReason = isFromQR ? "通过二维码注册" : null
            };

            await _dataSync.AddUserAsync(newUser);

            // 发送验证码邮件
            try
            {
                await _emailService.SendVerificationCodeAsync(email, code);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"验证码邮件发送失败: {ex.Message}");
            }

            TempData["RegisterEmail"] = email;
            TempData["RegisterUserId"] = newUser.Id;
            TempData["IsRestricted"] = isFromQR;

            return RedirectToAction("VerifyEmail", new { email = email });
        }

        // ============================================================
        // 验证邮箱 GET
        // ============================================================
        [HttpGet]
        public IActionResult VerifyEmail(string email)
        {
            if (string.IsNullOrEmpty(email))
            {
                email = TempData["RegisterEmail"] as string ?? "";
            }
            ViewBag.Email = email;
            return View();
        }

        // ============================================================
        // 验证邮箱 POST
        // ============================================================
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> VerifyEmail(string email, string code)
        {
            if (string.IsNullOrEmpty(email))
            {
                email = TempData["RegisterEmail"] as string ?? "";
            }

            if (string.IsNullOrEmpty(email))
            {
                ModelState.AddModelError("", "邮箱地址丢失，请重新注册");
                ViewBag.Email = email;
                return View();
            }

            var user = await _dataSync.GetUserByEmailAsync(email);
            if (user == null)
            {
                ModelState.AddModelError("", "用户不存在或已被系统自动清理");
                ViewBag.Email = email;
                return View();
            }

            if (user.IsEmailVerified)
            {
                TempData["Message"] = "邮箱已验证，请等待管理员审核";
                return RedirectToAction("RegisterSuccess");
            }

            if (user.VerificationCodeExpiry < DateTime.Now)
            {
                await _dataSync.DeleteUser(user.Id);
                ModelState.AddModelError("", "验证码已过期，请重新注册");
                ViewBag.Email = email;
                return View();
            }

            if (user.VerificationCode != code)
            {
                ModelState.AddModelError("", "验证码错误");
                ViewBag.Email = email;
                return View();
            }

            // 验证通过
            user.IsEmailVerified = true;
            user.VerificationCode = null;
            user.VerificationCodeExpiry = null;
            await _dataSync.UpdateUserAsync(user);

            // 发送管理员审核邮件
            try
            {
                await _emailService.SendAdminNewUserVerificationAsync(
                    user.Username,
                    user.Email,
                    user.Id,
                    user.AvatarUrl,
                    user.CreatedAt
                );
            }
            catch (Exception ex)
            {
                Console.WriteLine($"管理员审核邮件发送失败: {ex.Message}");
            }

            TempData["RegisterEmail"] = email;
            return RedirectToAction("RegisterSuccess");
        }

        // ============================================================
        // 注册成功
        // ============================================================
        [HttpGet]
        public IActionResult RegisterSuccess()
        {
            return View();
        }

        // ============================================================
        // 登录 GET
        // ============================================================
        [HttpGet]
        public IActionResult Login(string? returnUrl = null)
        {
            ViewBag.ReturnUrl = Url.IsLocalUrl(returnUrl) ? returnUrl : null;
            ViewBag.LocalDemoEnabled = _localAuth.IsEnabled;
            return View();
        }

        // ============================================================
        // 登录 POST
        // ============================================================
        // Controllers/AuthController.cs - Login POST

// Controllers/AuthController.cs - Login POST

[HttpPost]
[ValidateAntiForgeryToken]
public async Task<IActionResult> Login(string username, string password, string? returnUrl = null)
{
    ViewBag.ReturnUrl = Url.IsLocalUrl(returnUrl) ? returnUrl : null;
    ViewBag.LocalDemoEnabled = _localAuth.IsEnabled;
    User? user = null;
    try
    {
        user = await _dataSync.GetUserByUsernameAsync(username);
        if (user == null)
        {
            user = await _dataSync.GetUserByEmailAsync(username);
        }
    }
    catch (Exception ex)
    {
        Console.WriteLine($"站点账号查询失败: {ex.Message}");
    }

    // 本地演示回退：仅当 Development 且未配置 Turso 时启用（生产环境永不生效）。
    if (user == null && _localAuth.IsEnabled)
    {
        var local = await _localAuth.ValidateAsync(username, password);
        if (local != null)
        {
            HttpContext.Session.SetInt32("UserId", local.Id);
            HttpContext.Session.SetString("Username", local.Username);
            HttpContext.Session.SetString("UserEmail", local.Email);
            HttpContext.Session.SetInt32("IsAdmin", local.IsAdmin ? 1 : 0);
            HttpContext.Session.SetInt32("IsRestricted", 0);
            TempData["Message"] = "已使用本地演示账号登录";
            if (Url.IsLocalUrl(returnUrl)) return Redirect(returnUrl!);
            if (local.IsAdmin) return RedirectToAction("Dashboard", "Admin");
            return RedirectToAction("Index", "Home");
        }
    }

    if (user == null)
    {
        ModelState.AddModelError("", "用户名或密码错误");
        return View();
    }

    if (user.IsDeleted)
    {
        ModelState.AddModelError("", "账号已被删除");
        return View();
    }

    // ⭐ 检查封禁状态
    if (user.IsBanned)
    {
        if (user.BanExpiry.HasValue && user.BanExpiry.Value > DateTime.Now)
        {
            ModelState.AddModelError("", $"您的账号已被封禁至 {user.BanExpiry.Value:yyyy-MM-dd HH:mm}");
            return View();
        }
        else if (user.BanExpiry.HasValue && user.BanExpiry.Value <= DateTime.Now)
        {
            // 封禁已过期，自动解封
            user.IsBanned = false;
            user.BanExpiry = null;
            await _dataSync.UpdateUserAsync(user);
        }
        else
        {
            ModelState.AddModelError("", "您的账号已被永久封禁");
            return View();
        }
    }

    if (!user.IsEmailVerified)
    {
        ModelState.AddModelError("", "请先验证邮箱");
        return View();
    }

    if (!user.IsAdmin && !user.IsApproved)
    {
        ModelState.AddModelError("", "您的账号正在等待管理员审核，请耐心等待");
        return View();
    }

    if (!PasswordHelper.VerifyPassword(password, user.PasswordHash))
    {
        ModelState.AddModelError("", "用户名或密码错误");
        return View();
    }

    user.LastLoginAt = DateTime.Now;
    await _dataSync.UpdateUserAsync(user);

    // ⭐⭐⭐ 关键修复：设置 Session ⭐⭐⭐
    HttpContext.Session.SetInt32("UserId", user.Id);
    HttpContext.Session.SetString("Username", user.Username);
    HttpContext.Session.SetString("UserEmail", user.Email);
    HttpContext.Session.SetInt32("IsAdmin", user.IsAdmin ? 1 : 0);
    
    // ⭐⭐⭐ 必须设置受限状态 ⭐⭐⭐
    HttpContext.Session.SetInt32("IsRestricted", user.IsRestricted ? 1 : 0);

    // ⭐ 如果是受限用户，跳转到资源大厅
    if (user.IsRestricted)
    {
        return RedirectToAction("Index", "Resource");
    }

    if (Url.IsLocalUrl(returnUrl))
    {
        return Redirect(returnUrl!);
    }

    if (user.IsAdmin)
    {
        return RedirectToAction("Dashboard", "Admin");
    }

    return RedirectToAction("Index", "Home");
}
        // ============================================================
        // 登出
        // ============================================================
        public IActionResult Logout()
        {
            HttpContext.Session.Clear();
            return RedirectToAction("Index", "Home");
        }

        // ============================================================
        // 邮件自动登录
        // ============================================================
       // Controllers/AuthController.cs - AutoLogin

[HttpGet]
public async Task<IActionResult> AutoLogin(string token)
{
    if (string.IsNullOrEmpty(token))
    {
        TempData["Message"] = "无效的登录链接";
        return RedirectToAction("Login");
    }

    var user = await _dataSync.GetUserByLoginTokenAsync(token);
    if (user == null)
    {
        TempData["Message"] = "登录链接无效或已过期";
        return RedirectToAction("Login");
    }

    if (user.IsDeleted)
    {
        TempData["Message"] = "账号已被删除";
        return RedirectToAction("Login");
    }

    if (user.IsBanned)
    {
        if (user.BanExpiry.HasValue && user.BanExpiry.Value > DateTime.Now)
        {
            TempData["Message"] = $"账号已被封禁至 {user.BanExpiry.Value:yyyy-MM-dd HH:mm}";
            return RedirectToAction("Login");
        }
        else if (user.BanExpiry.HasValue && user.BanExpiry.Value <= DateTime.Now)
        {
            user.IsBanned = false;
            user.BanExpiry = null;
            await _dataSync.UpdateUserAsync(user);
        }
        else
        {
            TempData["Message"] = "账号已被封禁";
            return RedirectToAction("Login");
        }
    }

    if (!user.IsAdmin && !user.IsApproved)
    {
        TempData["Message"] = "账号正在等待管理员审核，请耐心等待";
        return RedirectToAction("Login");
    }

    user.LoginToken = null;
    user.LoginTokenExpiry = null;
    await _dataSync.UpdateUserAsync(user);

    // ⭐ 设置 Session
    HttpContext.Session.SetInt32("UserId", user.Id);
    HttpContext.Session.SetString("Username", user.Username);
    HttpContext.Session.SetString("UserEmail", user.Email);
    HttpContext.Session.SetInt32("IsAdmin", user.IsAdmin ? 1 : 0);
    
    // ⭐⭐⭐ 关键修复：设置受限用户状态 ⭐⭐⭐
    HttpContext.Session.SetInt32("IsRestricted", user.IsRestricted ? 1 : 0);

    // ⭐ 如果是受限用户，跳转到资源大厅
    if (user.IsRestricted)
    {
        return RedirectToAction("Index", "Resource");
    }

    return RedirectToAction("Notifications", "Home");
}
        // ============================================================
        // 修改密码
        // ============================================================
        [HttpGet]
        public IActionResult ChangePassword()
        {
            var userId = HttpContext.Session.GetInt32("UserId");
            if (!userId.HasValue)
                return RedirectToAction("Login", "Auth");
            return View();
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> ChangePassword(string currentPassword, string newPassword, string confirmPassword)
        {
            var userId = HttpContext.Session.GetInt32("UserId");
            if (!userId.HasValue)
                return RedirectToAction("Login", "Auth");

            if (string.IsNullOrEmpty(currentPassword) || string.IsNullOrEmpty(newPassword) || string.IsNullOrEmpty(confirmPassword))
            {
                ModelState.AddModelError("", "请填写所有字段");
                return View();
            }

            if (newPassword.Length < 6)
            {
                ModelState.AddModelError("", "新密码至少6位");
                return View();
            }

            if (newPassword != confirmPassword)
            {
                ModelState.AddModelError("", "两次输入的密码不一致");
                return View();
            }

            var user = await _dataSync.GetUserByIdAsync(userId.Value);
            if (user == null)
            {
                ModelState.AddModelError("", "用户不存在");
                return View();
            }

            if (!PasswordHelper.VerifyPassword(currentPassword, user.PasswordHash))
            {
                ModelState.AddModelError("", "当前密码错误");
                return View();
            }

            user.PasswordHash = PasswordHelper.HashPassword(newPassword);
            await _dataSync.UpdateUserAsync(user);

            HttpContext.Session.Clear();
            TempData["Message"] = "✅ 密码修改成功！请使用新密码重新登录";
            return RedirectToAction("Login");
        }

        // ============================================================
        // 忘记密码
        // ============================================================
        [HttpGet]
        public IActionResult ForgotPassword()
        {
            return View();
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> ForgotPassword(string email)
        {
            if (string.IsNullOrEmpty(email))
            {
                ModelState.AddModelError("", "请输入邮箱");
                return View();
            }

            var user = await _dataSync.GetUserByEmailAsync(email);
            if (user == null)
            {
                ModelState.AddModelError("", "该邮箱未注册");
                return View();
            }

            var token = new Random().Next(100000, 999999).ToString();

            var reset = new PasswordReset
            {
                UserId = user.Id,
                Token = token,
                Email = user.Email,
                CreatedAt = DateTime.Now,
                ExpiresAt = DateTime.Now.AddMinutes(10),
                IsUsed = false
            };

            _context.PasswordResets.Add(reset);
            await _context.SaveChangesAsync();

            try
            {
                await _emailService.SendPasswordResetEmailAsync(user.Email, token);
                ViewBag.Message = "验证码已发送到您的邮箱，请查收";
                ViewBag.Email = user.Email;
                return View("ResetPassword");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"邮件发送失败: {ex.Message}");
                ViewBag.Message = $"邮件发送失败，请联系管理员（验证码：{token}）";
                ViewBag.Email = user.Email;
                return View("ResetPassword");
            }
        }

        [HttpGet]
        public IActionResult ResetPassword()
        {
            return View();
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> ResetPassword(string email, string token, string newPassword)
        {
            if (string.IsNullOrEmpty(email) || string.IsNullOrEmpty(token) || string.IsNullOrEmpty(newPassword))
            {
                ModelState.AddModelError("", "请填写完整信息");
                return View();
            }

            if (newPassword.Length < 6)
            {
                ModelState.AddModelError("", "密码至少6位");
                return View();
            }

            var reset = await _context.PasswordResets
                .FirstOrDefaultAsync(r => r.Email == email && r.Token == token && !r.IsUsed);

            if (reset == null)
            {
                ModelState.AddModelError("", "验证码无效或已使用");
                return View();
            }

            if (reset.ExpiresAt < DateTime.Now)
            {
                ModelState.AddModelError("", "验证码已过期，请重新获取");
                return View();
            }

            var user = await _dataSync.GetUserByIdAsync(reset.UserId);
            if (user == null)
            {
                ModelState.AddModelError("", "用户不存在");
                return View();
            }

            user.PasswordHash = PasswordHelper.HashPassword(newPassword);
            await _dataSync.UpdateUserAsync(user);

            reset.IsUsed = true;
            await _context.SaveChangesAsync();

            TempData["Message"] = "密码重置成功！请用新密码登录";
            return RedirectToAction("Login");
        }
    }
}
