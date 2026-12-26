using System;
using System.Linq;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Services.Mbti;

namespace MyPersonalWebsite.Services
{
    public class EmailResendSnapshot
    {
        public int ResendCount { get; set; }
        public int RemainingResends { get; set; }
        public int CooldownSeconds { get; set; }
    }

    public class EmailResendResult
    {
        public bool Success { get; set; }
        public string Message { get; set; } = string.Empty;
        public int ResendCount { get; set; }
        public int RemainingResends { get; set; }
        public int CooldownSeconds { get; set; }
        public string? DemoCode { get; set; }
    }

    /// <summary>
    /// 邮箱验证码重发的服务端规则：60 秒冷却、最多 3 次、发送成功后刷新验证码和 10 分钟有效期。
    /// </summary>
    public class EmailVerificationService
    {
        public const int MaxResends = 3;
        public const int CooldownSeconds = 60;
        private static readonly SemaphoreSlim ResendLock = new(1, 1);

        private readonly AppDbContext _context;
        private readonly DataSyncService _dataSync;
        private readonly BrevoEmailService _emailService;
        private readonly MbtiLocalAuthService _localAuth;

        public EmailVerificationService(
            AppDbContext context,
            DataSyncService dataSync,
            BrevoEmailService emailService,
            MbtiLocalAuthService localAuth)
        {
            _context = context;
            _dataSync = dataSync;
            _emailService = emailService;
            _localAuth = localAuth;
        }

        /// <summary>本地演示模式：没有真实邮件服务时，仅在本地 demo 开启时把验证码显示在页面上。</summary>
        public bool IsDemoMode => _localAuth.IsEnabled && !_emailService.IsConfigured;

        /// <summary>每次新注册的首次验证码发送后调用：重发次数归零，并开始 60 秒冷却。</summary>
        public async Task RecordInitialSendAsync(string email)
        {
            var normalized = Normalize(email);
            var now = DateTime.UtcNow;
            var state = await _context.EmailVerificationStates.FirstOrDefaultAsync(s => s.Email == normalized);
            if (state == null)
            {
                state = new EmailVerificationState { Email = normalized };
                _context.EmailVerificationStates.Add(state);
            }
            state.ResendCount = 0;
            state.LastSentAtUtc = now;
            state.UpdatedAtUtc = now;
            await _context.SaveChangesAsync();
        }

        public async Task<EmailResendSnapshot> GetSnapshotAsync(string? email)
        {
            var normalized = Normalize(email ?? "");
            var state = await _context.EmailVerificationStates.AsNoTracking()
                .FirstOrDefaultAsync(s => s.Email == normalized);
            var count = state?.ResendCount ?? 0;
            var cooldown = state == null
                ? 0
                : GetCooldownSeconds(state.LastSentAtUtc, DateTime.UtcNow);
            if (count >= MaxResends) cooldown = 0;
            return new EmailResendSnapshot
            {
                ResendCount = Math.Min(count, MaxResends),
                RemainingResends = Math.Max(0, MaxResends - count),
                CooldownSeconds = cooldown
            };
        }

        public async Task RemoveStateAsync(string? email)
        {
            var normalized = Normalize(email ?? "");
            if (normalized.Length == 0) return;
            var state = await _context.EmailVerificationStates.FirstOrDefaultAsync(s => s.Email == normalized);
            if (state == null) return;
            _context.EmailVerificationStates.Remove(state);
            await _context.SaveChangesAsync();
        }

        public async Task<EmailResendResult> ResendAsync(string? email)
        {
            var displayedEmail = (email ?? string.Empty).Trim();
            var normalized = Normalize(displayedEmail);
            if (normalized.Length == 0)
                return Fail("邮箱地址丢失，请重新注册");

            await ResendLock.WaitAsync();
            try
            {
                EmailVerificationState? state = await _context.EmailVerificationStates
                    .FirstOrDefaultAsync(s => s.Email == normalized);
                var count = state?.ResendCount ?? 0;
                var remaining = Math.Max(0, MaxResends - count);

                var cooldown = state == null ? 0 : GetCooldownSeconds(state.LastSentAtUtc, DateTime.UtcNow);
                if (count >= MaxResends)
                    return Fail("重新发送次数已用完（最多 3 次）", count, 0, 0);
                if (cooldown > 0)
                    return Fail($"发送太频繁，请 {cooldown} 秒后再试", count, remaining, cooldown);

                var user = await FindUserByEmailAsync(displayedEmail);
                if (user == null)
                    return Fail("用户不存在或已被清理，请重新注册", count, remaining, 0);
                if (user.IsEmailVerified)
                    return Fail("邮箱已验证，无需重复发送验证码", count, remaining, 0);

                var code = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
                var oldCode = user.VerificationCode;
                var oldExpiry = user.VerificationCodeExpiry;
                user.VerificationCode = code;
                user.VerificationCodeExpiry = DateTime.Now.AddMinutes(10);

                try
                {
                    await PersistUserAsync(user);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"重发验证码：更新用户验证码失败 {ex.Message}");
                    return Fail("验证码更新失败，请稍后重试", count, remaining, 0);
                }

                var sent = IsDemoMode;
                if (!sent)
                {
                    try
                    {
                        sent = await _emailService.SendVerificationCodeAsync(user.Email, code);
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"重发验证码：邮件发送异常 {ex.Message}");
                        sent = false;
                    }
                }

                if (!sent)
                {
                    // 邮件没有发出：恢复旧验证码，不消耗次数、不开始冷却。
                    user.VerificationCode = oldCode;
                    user.VerificationCodeExpiry = oldExpiry;
                    try { await PersistUserAsync(user); }
                    catch (Exception ex) { Console.WriteLine($"重发验证码：回滚验证码失败 {ex.Message}"); }
                    return Fail("邮件发送失败，请检查网络后稍后重试", count, remaining, 0);
                }

                var sentAt = DateTime.UtcNow;
                if (state == null)
                {
                    state = new EmailVerificationState { Email = normalized };
                    _context.EmailVerificationStates.Add(state);
                }
                state.ResendCount = count + 1;
                state.LastSentAtUtc = sentAt;
                state.UpdatedAtUtc = sentAt;
                await _context.SaveChangesAsync();

                remaining = Math.Max(0, MaxResends - state.ResendCount);
                return new EmailResendResult
                {
                    Success = true,
                    Message = IsDemoMode
                        ? "验证码已重新发送（本地演示模式，验证码直接显示在页面上）"
                        : "验证码已重新发送，请查收邮箱（也可以在垃圾邮件中找找）",
                    ResendCount = state.ResendCount,
                    RemainingResends = remaining,
                    CooldownSeconds = CooldownSeconds,
                    DemoCode = IsDemoMode ? code : null
                };
            }
            catch (Exception ex)
            {
                Console.WriteLine($"重发验证码失败: {ex.Message}");
                return Fail("重新发送失败，请稍后重试");
            }
            finally
            {
                ResendLock.Release();
            }
        }

        private async Task<User?> FindUserByEmailAsync(string email)
        {
            if (_dataSync.IsAvailable) return await _dataSync.GetUserByEmailAsync(email);
            var lower = email.ToLower();
            return await _context.Users.FirstOrDefaultAsync(u => !u.IsDeleted && u.Email.ToLower() == lower);
        }

        private async Task PersistUserAsync(User user)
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

        private static string Normalize(string email) => email.Trim().ToLowerInvariant();

        private static int GetCooldownSeconds(DateTime lastSentAtUtc, DateTime nowUtc)
        {
            var elapsed = (nowUtc - lastSentAtUtc).TotalSeconds;
            if (elapsed >= CooldownSeconds) return 0;
            if (elapsed < 0) return CooldownSeconds;
            return Math.Clamp((int)Math.Ceiling(CooldownSeconds - elapsed), 0, CooldownSeconds);
        }

        private static EmailResendResult Fail(
            string message, int count = 0, int remaining = MaxResends, int cooldown = 0) =>
            new()
            {
                Success = false,
                Message = message,
                ResendCount = Math.Min(count, MaxResends),
                RemainingResends = remaining,
                CooldownSeconds = Math.Max(0, cooldown)
            };
    }
}
