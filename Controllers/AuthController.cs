using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Helpers;
using MyPersonalWebsite.Services;
using MyPersonalWebsite.Services.Mbti;
using System;
using System.Linq;
using System.IO;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;

namespace MyPersonalWebsite.Controllers
{
    public sealed class RegistrationPassScanRequest
    {
        public string? ExpectedToken { get; set; }
        public string? Factor { get; set; }
        public string? RawValue { get; set; }
    }

    public class AuthController : Controller
    {
        private readonly DataSyncService _dataSync;
        private readonly BrevoEmailService _emailService;
        private readonly RateLimitService _rateLimitService;
        private readonly AppDbContext _context;
        private readonly SvgCaptchaService _svgCaptchaService;
        private readonly MbtiLocalAuthService _localAuth;
        private readonly RegistrationPassService _registrationPassService;
        private readonly RegistrationPassScanService _registrationPassScanService;
        private readonly EmailVerificationService _emailVerificationService;
        private readonly RememberLoginService _rememberLogin;

        public AuthController(
            DataSyncService dataSync,
            BrevoEmailService emailService,
            RateLimitService rateLimitService,
            AppDbContext context,
            SvgCaptchaService svgCaptchaService,
            MbtiLocalAuthService localAuth,
            RegistrationPassService registrationPassService,
            RegistrationPassScanService registrationPassScanService,
            EmailVerificationService emailVerificationService,
            RememberLoginService rememberLogin)
        {
            _dataSync = dataSync;
            _emailService = emailService;
            _rateLimitService = rateLimitService;
            _context = context;
            _svgCaptchaService = svgCaptchaService;
            _localAuth = localAuth;
            _registrationPassService = registrationPassService;
            _registrationPassScanService = registrationPassScanService;
            _emailVerificationService = emailVerificationService;
            _rememberLogin = rememberLogin;
        }

        // ============================================================
        // 扫码注册短链：/r/{token} → 注册邀请页
        // 二维码编码这个短链；Code 128 条形码编码独立的 PASSVERIFY 验证载荷，须在注册页连续扫描两码。
        // ============================================================
        [HttpGet("/r/{token}")]
        public IActionResult ShortRegistrationInvite(string token)
        {
            if (string.IsNullOrWhiteSpace(token)) return RedirectToAction(nameof(Register));
            return RedirectToAction(nameof(Register), new { pass = token });
        }

        // ============================================================
        // 注册 GET
        // ============================================================
        [HttpGet]
        public async Task<IActionResult> Register(string? pass = null)
        {
            if (!string.IsNullOrWhiteSpace(pass))
            {
                var invitation = await _registrationPassService.GetByTokenAsync(pass);
                SetInvitationView(pass, invitation);
                return View();
            }
            return View();
        }

        // ============================================================
        // 注册 POST
        // ============================================================
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Register(
            string? username, string? email, string? password, string? svgCaptcha,
            IFormFile? avatar, string? pass = null, string? confirmPassword = null)
        {
            // 扫码邀请注册：用户设置自己的用户名、密码并上传头像，由服务端按通行证资料自动通过并登录。
            if (!string.IsNullOrWhiteSpace(pass))
                return await RegisterInvitationAsync(pass, username, password, confirmPassword, avatar);

            username = (username ?? string.Empty).Trim();
            email = (email ?? string.Empty).Trim();
            if (username.Length == 0 || email.Length == 0)
            {
                ModelState.AddModelError("", "请填写用户名和邮箱");
                ViewBag.ResetCaptcha = true;
                return View();
            }
            if (string.IsNullOrEmpty(password) || password.Length < 6)
            {
                ModelState.AddModelError("", "密码至少需要 6 位");
                ViewBag.ResetCaptcha = true;
                return View();
            }
            if (username.Equals("admin", StringComparison.OrdinalIgnoreCase) ||
                username.Equals("demo", StringComparison.OrdinalIgnoreCase))
            {
                ModelState.AddModelError("", "该用户名为系统保留名，请更换");
                ViewBag.ResetCaptcha = true;
                return View();
            }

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
            var existingUser = await FindUserByUsernameForRegistrationAsync(username);
            if (existingUser != null)
            {
                ModelState.AddModelError("", "用户名已被使用，请更换");
                return View();
            }

            // 检查邮箱是否已注册
            existingUser = await FindUserByEmailForRegistrationAsync(email);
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
            var code = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();

            // 头像转 Base64（最大 5MB）
            var (avatarData, avatarError) = await TryReadAvatarDataAsync(avatar);
            if (avatarError != null)
            {
                ModelState.AddModelError("", avatarError);
                ViewBag.ResetCaptcha = true;
                return View();
            }

            /* 头像验证统一由 TryReadAvatarDataAsync 按文件头完成。 */
            /*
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
            */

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

            try
            {
                if (_dataSync.IsAvailable)
                {
                    await _dataSync.AddUserAsync(newUser);
                }
                else
                {
                    _context.Users.Add(newUser);
                    await _context.SaveChangesAsync();
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"注册：保存用户失败 {ex.Message}");
                ModelState.AddModelError("", "注册信息保存失败，请稍后重试");
                ViewBag.ResetCaptcha = true;
                return View();
            }

            var demoMode = _emailVerificationService.IsDemoMode;
            var emailSent = false;
            if (demoMode)
            {
                TempData["LocalDemoCode"] = code;
            }
            else
            {
                try
                {
                    emailSent = await _emailService.SendVerificationCodeAsync(email, code);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"验证码邮件发送失败: {ex.Message}");
                }
                if (!emailSent)
                    TempData["ResendError"] = "验证码邮件发送失败。你可以稍后在验证页面重新发送。";
            }

            // 仅在验证码确实发出（或本地 demo 已展示）后开始 60 秒冷却，避免首次发信失败也锁住重试。
            if (demoMode || emailSent)
            {
                try
                {
                    await _emailVerificationService.RecordInitialSendAsync(email);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"注册：记录验证码重发状态失败 {ex.Message}");
                }
            }

            TempData["RegisterEmail"] = email;
            TempData["RegisterUserId"] = newUser.Id;
            TempData["IsRestricted"] = isFromQR;

            return RedirectToAction("VerifyEmail", new { email = email });
        }

        // ============================================================
        // 注册邀请页的“双重码验证”：二维码 + 同一通行证的 Code 128 条形码。
        // 必须与 GET /Auth/Register?pass=... 使用同一个浏览器会话。
        // ============================================================
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<JsonResult> VerifyRegistrationPassCode([FromBody] RegistrationPassScanRequest? request)
        {
            if (request == null)
            {
                return new JsonResult(new RegistrationPassScanResult
                {
                    Success = false,
                    Message = "验证请求无效，请刷新页面后重试。"
                });
            }

            var result = await _registrationPassScanService.VerifyAsync(
                HttpContext.Session, request.ExpectedToken, request.Factor, request.RawValue);
            return new JsonResult(result);
        }

        // ============================================================
        // 验证邮箱 GET
        // ============================================================
        [HttpGet]
        public async Task<IActionResult> VerifyEmail(string? email)
        {
            email = (email ?? string.Empty).Trim();
            if (email.Length == 0)
                email = TempData["RegisterEmail"] as string ?? string.Empty;
            return View(await BuildVerifyEmailViewModelAsync(email));
        }

        // ============================================================
        // 验证邮箱 POST
        // ============================================================
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> VerifyEmail(string? email, string? code)
        {
            email = (email ?? string.Empty).Trim();
            code = (code ?? string.Empty).Trim();
            if (email.Length == 0)
                email = TempData["RegisterEmail"] as string ?? string.Empty;

            if (email.Length == 0)
            {
                ModelState.AddModelError("", "邮箱地址丢失，请重新注册");
                return View(await BuildVerifyEmailViewModelAsync(email, errorMessage: "邮箱地址丢失，请重新注册"));
            }

            var user = await FindUserByEmailForVerificationAsync(email);
            if (user == null)
            {
                ModelState.AddModelError("", "用户不存在或已被系统自动清理");
                return View(await BuildVerifyEmailViewModelAsync(email, errorMessage: "用户不存在或已被系统自动清理"));
            }

            if (user.IsEmailVerified)
            {
                TempData["Message"] = "邮箱已验证，请等待管理员审核";
                return RedirectToAction("RegisterSuccess");
            }

            if (user.VerificationCodeExpiry == null || user.VerificationCodeExpiry < DateTime.Now)
            {
                await RemoveUserForVerificationAsync(user);
                try { await _emailVerificationService.RemoveStateAsync(email); }
                catch (Exception ex) { Console.WriteLine($"清理验证码状态失败: {ex.Message}"); }
                ModelState.AddModelError("", "验证码已过期，请重新注册");
                return View(await BuildVerifyEmailViewModelAsync(email, errorMessage: "验证码已过期，请重新注册"));
            }

            if (string.IsNullOrEmpty(user.VerificationCode) ||
                !string.Equals(user.VerificationCode, code, StringComparison.Ordinal))
            {
                ModelState.AddModelError("", "验证码错误");
                return View(await BuildVerifyEmailViewModelAsync(email, errorMessage: "验证码错误"));
            }

            // 验证通过
            user.IsEmailVerified = true;
            user.VerificationCode = null;
            user.VerificationCodeExpiry = null;
            try
            {
                await UpdateUserForVerificationAsync(user);
                await _emailVerificationService.RemoveStateAsync(email);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"保存邮箱验证状态失败: {ex.Message}");
                ModelState.AddModelError("", "验证失败，请稍后重试");
                return View(await BuildVerifyEmailViewModelAsync(email, errorMessage: "验证失败，请稍后重试"));
            }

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
        // 重新发送邮箱验证码（60 秒冷却、最多 3 次）
        // ============================================================
        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> ResendVerificationCode(string? email)
        {
            email = (email ?? string.Empty).Trim();
            EmailResendResult result;
            try
            {
                result = await _emailVerificationService.ResendAsync(email);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"重新发送验证码失败: {ex.Message}");
                result = new EmailResendResult { Success = false, Message = "发送失败，请稍后重试" };
            }

            var wantsJson = string.Equals(Request.Headers["X-Requested-With"], "XMLHttpRequest",
                                StringComparison.OrdinalIgnoreCase) ||
                            Request.Headers.Accept.ToString().Contains("application/json", StringComparison.OrdinalIgnoreCase);
            if (wantsJson)
            {
                return Json(new
                {
                    success = result.Success,
                    message = result.Message,
                    resendCount = result.ResendCount,
                    remainingResends = result.RemainingResends,
                    cooldownSeconds = result.CooldownSeconds,
                    demoCode = result.DemoCode
                });
            }

            if (result.Success)
            {
                TempData["ResendMessage"] = result.Message;
                if (!string.IsNullOrEmpty(result.DemoCode))
                    TempData["LocalDemoCode"] = result.DemoCode;
            }
            else
            {
                TempData["ResendError"] = result.Message;
            }
            return RedirectToAction("VerifyEmail", new { email });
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
public async Task<IActionResult> Login(string username, string password, string? returnUrl = null, bool rememberMe = false)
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
            // 本地演示账号不写持久令牌，避免把演示身份留在真实浏览器里。
            await ClearRememberCookieAsync();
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

    // 未配置云端同步时，正式注册的站内用户保存在本地 SQLite；登录也必须回退到本地查询。
    if (user == null && !_dataSync.IsAvailable)
    {
        var normalized = (username ?? string.Empty).Trim().ToLower();
        user = await _context.Users.FirstOrDefaultAsync(u =>
            !u.IsDeleted && (u.Username.ToLower() == normalized || u.Email.ToLower() == normalized));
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
            if (_dataSync.IsAvailable)
                await _dataSync.UpdateUserAsync(user);
            else
            {
                _context.Users.Update(user);
                await _context.SaveChangesAsync();
            }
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
    if (_dataSync.IsAvailable)
        await _dataSync.UpdateUserAsync(user);
    else
    {
        _context.Users.Update(user);
        await _context.SaveChangesAsync();
    }

    // ⭐⭐⭐ 关键修复：设置 Session ⭐⭐⭐
    HttpContext.Session.SetInt32("UserId", user.Id);
    HttpContext.Session.SetString("Username", user.Username);
    HttpContext.Session.SetString("UserEmail", user.Email);
    HttpContext.Session.SetInt32("IsAdmin", user.IsAdmin ? 1 : 0);
    
    // ⭐⭐⭐ 必须设置受限状态 ⭐⭐⭐
    HttpContext.Session.SetInt32("IsRestricted", user.IsRestricted ? 1 : 0);

    // “记住我”：默认由登录页勾选；勾选后写 30 天 HttpOnly 令牌，Session 丢失也能自动恢复。
    if (rememberMe)
        await PersistRememberCookieAsync(user.Id);
    else
        await ClearRememberCookieAsync();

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
        public async Task<IActionResult> Logout()
        {
            await ClearRememberCookieAsync();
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

    // 邮件自动登录成功后同样持久化，方便下次直接打开。
    await PersistRememberCookieAsync(user.Id);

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

            // 密码变更后立即使所有设备上的持久登录令牌失效
            await _rememberLogin.RevokeAllForUserAsync(userId.Value);
            await ClearRememberCookieAsync();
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
            await _rememberLogin.RevokeAllForUserAsync(reset.UserId);
            await ClearRememberCookieAsync();

            TempData["Message"] = "密码重置成功！请用新密码登录";
            return RedirectToAction("Login");
        }

        // ============================================================
        // 扫码邀请注册与邮箱验证辅助方法
        // ============================================================
        private async Task<IActionResult> RegisterInvitationAsync(
            string pass, string? username, string? password, string? confirmPassword, IFormFile? avatar)
        {
            var invitation = await _registrationPassService.GetByTokenAsync(pass);
            SetInvitationView(pass, invitation);

            if (!string.IsNullOrEmpty(RegistrationPassService.GetInvalidMessage(invitation)))
            {
                ModelState.AddModelError("", RegistrationPassService.GetInvalidMessage(invitation)!);
                return View();
            }
            if (!_registrationPassScanService.HasGrant(HttpContext.Session, pass))
            {
                ModelState.AddModelError("", "请先打开扫码窗口，依次扫描专属二维码和同一张通行证上的条形码，完成双重验证后再提交。");
                return View();
            }
            if (string.IsNullOrEmpty(password) || password.Length < 6)
            {
                ModelState.AddModelError("", "密码至少需要 6 位");
                return View();
            }
            if (password.Length > 128)
            {
                ModelState.AddModelError("", "密码不能超过 128 位");
                return View();
            }
            if (!string.Equals(password, confirmPassword, StringComparison.Ordinal))
            {
                ModelState.AddModelError("", "两次输入的密码不一致");
                return View();
            }
            if (avatar == null || avatar.Length == 0)
            {
                ModelState.AddModelError("", "请上传头像");
                return View();
            }

            var (avatarData, avatarError) = await TryReadAvatarDataAsync(avatar);
            if (avatarError != null || avatarData == null)
            {
                ModelState.AddModelError("", avatarError ?? "头像处理失败，请重新选择");
                return View();
            }

            var result = await _registrationPassService.RedeemAsync(pass, username, password, avatarData);
            if (!result.Success || result.User == null)
            {
                SetInvitationView(pass, await _registrationPassService.GetByTokenAsync(pass));
                ModelState.AddModelError("", result.Error ?? "注册失败，请稍后重试");
                return View();
            }

            var user = result.User;
            _registrationPassScanService.Clear(HttpContext.Session, pass);
            HttpContext.Session.SetInt32("UserId", user.Id);
            HttpContext.Session.SetString("Username", user.Username);
            HttpContext.Session.SetString("UserEmail", user.Email);
            HttpContext.Session.SetInt32("IsAdmin", user.IsAdmin ? 1 : 0);
            HttpContext.Session.SetInt32("IsRestricted", user.IsRestricted ? 1 : 0);
            await PersistRememberCookieAsync(user.Id);
            TempData["Message"] = "注册成功，已自动通过审核并登录";
            if (user.IsRestricted) return RedirectToAction("Index", "Resource");
            if (user.IsAdmin) return RedirectToAction("Dashboard", "Admin");
            return RedirectToAction("Index", "Home");
        }

        private void SetInvitationView(string pass, RegistrationPass? invitation)
        {
            ViewBag.IsInvite = true;
            ViewBag.InviteToken = pass;
            ViewBag.Invite = invitation;
            var invalid = RegistrationPassService.GetInvalidMessage(invitation);
            ViewBag.PassInvalid = invalid;
            var scanState = _registrationPassScanService.GetState(HttpContext.Session, invitation?.Token ?? pass);
            ViewBag.ScanQrVerified = scanState.QrVerified;
            ViewBag.ScanBarcodeVerified = scanState.BarcodeVerified;
            ViewBag.PassVerified = invalid == null && scanState.Verified;
        }

        // ============================================================
        // 持久登录 Cookie 辅助
        // ============================================================
        private async Task PersistRememberCookieAsync(int userId)
        {
            if (Request.Cookies.TryGetValue(RememberLoginService.CookieName, out var oldToken) &&
                !string.IsNullOrWhiteSpace(oldToken))
            {
                await _rememberLogin.RevokeAsync(oldToken!);
            }

            RememberToken? issued = null;
            try
            {
                issued = await _rememberLogin.IssueAsync(userId);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 记住登录写入失败: {ex.Message}");
            }

            if (issued == null)
            {
                Response.Cookies.Delete(RememberLoginService.CookieName,
                    RememberLoginService.CreateDeleteOptions(HttpContext));
                return;
            }

            Response.Cookies.Append(RememberLoginService.CookieName, issued.Token,
                RememberLoginService.CreateCookieOptions(HttpContext, issued.ExpiresAtUtc));
        }

        private async Task ClearRememberCookieAsync()
        {
            if (Request.Cookies.TryGetValue(RememberLoginService.CookieName, out var oldToken) &&
                !string.IsNullOrWhiteSpace(oldToken))
            {
                await _rememberLogin.RevokeAsync(oldToken!);
            }

            Response.Cookies.Delete(RememberLoginService.CookieName,
                RememberLoginService.CreateDeleteOptions(HttpContext));
        }

        private static async Task<(string? Data, string? Error)> TryReadAvatarDataAsync(IFormFile? avatar)
        {
            if (avatar == null || avatar.Length == 0) return (null, null);
            if (avatar.Length > 5 * 1024 * 1024)
            {
                return (null, "头像大小不能超过 5MB");
            }

            try
            {
                using var stream = new MemoryStream();
                await avatar.CopyToAsync(stream);
                var bytes = stream.ToArray();
                string? mime = null;
                if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF)
                    mime = "image/jpeg";
                else if (bytes.Length >= 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47
                         && bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A)
                    mime = "image/png";
                else if (bytes.Length >= 6 && bytes[0] == (byte)'G' && bytes[1] == (byte)'I' && bytes[2] == (byte)'F'
                         && bytes[3] == (byte)'8' && (bytes[4] == (byte)'7' || bytes[4] == (byte)'9') && bytes[5] == (byte)'a')
                    mime = "image/gif";
                else if (bytes.Length >= 12 && bytes[0] == (byte)'R' && bytes[1] == (byte)'I' && bytes[2] == (byte)'F'
                         && bytes[3] == (byte)'F' && bytes[8] == (byte)'W' && bytes[9] == (byte)'E'
                         && bytes[10] == (byte)'B' && bytes[11] == (byte)'P')
                    mime = "image/webp";

                if (mime == null)
                {
                    return (null, "仅支持 JPG、PNG、GIF 或 WebP 格式的图片");
                }
                return ($"data:{mime};base64,{Convert.ToBase64String(bytes)}", null);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"读取头像失败: {ex.Message}");
                return (null, "头像读取失败，请重新选择图片");
            }
        }

        private async Task<User?> FindUserByUsernameForRegistrationAsync(string username)
        {
            if (_dataSync.IsAvailable)
                return await _dataSync.GetUserByUsernameAsync(username);
            var users = await _context.Users.Where(u => !u.IsDeleted).ToListAsync();
            return users.FirstOrDefault(u =>
                string.Equals(u.Username, username, StringComparison.OrdinalIgnoreCase));
        }

        private async Task<User?> FindUserByEmailForRegistrationAsync(string email)
        {
            if (_dataSync.IsAvailable)
                return await _dataSync.GetUserByEmailAsync(email);
            var users = await _context.Users.Where(u => !u.IsDeleted).ToListAsync();
            return users.FirstOrDefault(u =>
                string.Equals(u.Email, email, StringComparison.OrdinalIgnoreCase));
        }

        private async Task<User?> FindUserByEmailForVerificationAsync(string email)
        {
            if (_dataSync.IsAvailable)
                return await _dataSync.GetUserByEmailAsync(email);
            var users = await _context.Users.Where(u => !u.IsDeleted).ToListAsync();
            return users.FirstOrDefault(u =>
                string.Equals(u.Email, email, StringComparison.OrdinalIgnoreCase));
        }

        private async Task UpdateUserForVerificationAsync(User user)
        {
            if (_dataSync.IsAvailable)
            {
                await _dataSync.UpdateUserAsync(user);
            }
            else
            {
                _context.Users.Update(user);
                await _context.SaveChangesAsync();
            }
        }

        private async Task RemoveUserForVerificationAsync(User user)
        {
            if (_dataSync.IsAvailable)
            {
                await _dataSync.DeleteUser(user.Id);
            }
            else
            {
                _context.Users.Remove(user);
                await _context.SaveChangesAsync();
            }
        }

        private async Task<EmailVerificationViewModel> BuildVerifyEmailViewModelAsync(
            string email, string? demoCode = null, string? statusMessage = null, string? errorMessage = null)
        {
            email = (email ?? string.Empty).Trim();
            demoCode ??= TempData["LocalDemoCode"] as string;
            statusMessage ??= TempData["ResendMessage"] as string;
            errorMessage ??= TempData["ResendError"] as string;
            var snapshot = await _emailVerificationService.GetSnapshotAsync(email);
            // 本地演示模式没有真实邮件：从当前待验证用户恢复最新验证码，刷新页面也不会丢失。
            if (string.IsNullOrEmpty(demoCode) && _emailVerificationService.IsDemoMode && email.Length > 0)
            {
                try
                {
                    var pendingUser = await FindUserByEmailForVerificationAsync(email);
                    if (pendingUser != null && !pendingUser.IsEmailVerified &&
                        pendingUser.VerificationCodeExpiry >= DateTime.Now)
                    {
                        demoCode = pendingUser.VerificationCode;
                    }
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"恢复本地演示验证码失败: {ex.Message}");
                }
            }
            return new EmailVerificationViewModel
            {
                Email = email,
                DemoCode = demoCode,
                StatusMessage = statusMessage,
                ErrorMessage = errorMessage,
                ResendCount = snapshot.ResendCount,
                RemainingResends = snapshot.RemainingResends,
                CooldownSeconds = snapshot.CooldownSeconds
            };
        }
    }
}
