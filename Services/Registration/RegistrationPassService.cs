using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Helpers;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services
{
    public class CreateRegistrationPassResult
    {
        public bool Success { get; set; }
        public string? Error { get; set; }
        public RegistrationPass? Pass { get; set; }
    }

    public class RedeemRegistrationPassResult
    {
        public bool Success { get; set; }
        public string? Error { get; set; }
        public User? User { get; set; }
    }

    /// <summary>
    /// 管理端生成/撤销一次性注册通行证，以及访客凭通行证完成注册。
    /// </summary>
    public class RegistrationPassService
    {
        private static readonly SemaphoreSlim RedeemLock = new(1, 1);
        private static readonly Regex UsernamePattern =
            new(@"^[\p{L}\p{N}_\-.]+$", RegexOptions.Compiled | RegexOptions.CultureInvariant);

        private readonly AppDbContext _context;
        private readonly DataSyncService _dataSync;

        public RegistrationPassService(AppDbContext context, DataSyncService dataSync)
        {
            _context = context;
            _dataSync = dataSync;
        }

        public async Task<CreateRegistrationPassResult> CreateAsync(
            string? username, string? email, string? realName, string? tag, string? adminNote,
            int validityDays, string createdBy)
        {
            username = (username ?? string.Empty).Trim();
            email = (email ?? string.Empty).Trim();
            realName = string.IsNullOrWhiteSpace(realName) ? null : realName.Trim();
            tag = string.IsNullOrWhiteSpace(tag) ? null : tag.Trim();
            adminNote = string.IsNullOrWhiteSpace(adminNote) ? null : adminNote.Trim();

            if (username.Length < 2 || username.Length > 30 || !UsernamePattern.IsMatch(username))
                return Fail("用户名需为 2–30 位，仅支持中英文、数字、下划线、短横线和小数点");
            if (username.Equals("admin", StringComparison.OrdinalIgnoreCase) ||
                username.Equals("demo", StringComparison.OrdinalIgnoreCase))
                return Fail("该用户名为系统保留名，请更换");
            if (email.Length > 100 || !IsValidEmail(email))
                return Fail("请输入有效的邮箱地址");
            if (realName is { Length: > 50 }) return Fail("真实姓名不能超过 50 个字符");
            if (tag is { Length: > 40 }) return Fail("标签不能超过 40 个字符");
            if (adminNote is { Length: > 300 }) return Fail("管理员备注不能超过 300 个字符");
            if (validityDays is < 1 or > 30) return Fail("有效期请选择 1–30 天");

            if (await IsUsernameTakenAsync(username))
                return Fail("该用户名已被使用，请更换后再生成");
            if (await IsEmailTakenAsync(email))
                return Fail("该邮箱已被注册，请更换后再生成");

            var nowUtc = DateTime.UtcNow;
            var usernameLower = username.ToLowerInvariant();
            var emailLower = email.ToLowerInvariant();
            var pending = await _context.RegistrationPasses.AsNoTracking()
                .Where(p => p.UsedAtUtc == null && p.RevokedAtUtc == null && p.ExpiresAtUtc > nowUtc)
                .ToListAsync();
            if (pending.Any(p => p.Username.ToLower() == usernameLower))
                return Fail("该用户名已有一张待使用的注册通行证，请先撤销旧通行证");
            if (pending.Any(p => p.Email.ToLower() == emailLower))
                return Fail("该邮箱已有一张待使用的注册通行证，请先撤销旧通行证");

            string token;
            do
            {
                token = GenerateToken();
            } while (await _context.RegistrationPasses.AnyAsync(p => p.Token == token));

            var pass = new RegistrationPass
            {
                Token = token,
                Username = username,
                Email = email,
                RealName = realName,
                Tag = tag,
                AdminNote = adminNote,
                CreatedBy = string.IsNullOrWhiteSpace(createdBy) ? "管理员" : createdBy,
                CreatedAtUtc = nowUtc,
                ExpiresAtUtc = nowUtc.AddDays(validityDays)
            };
            _context.RegistrationPasses.Add(pass);
            await _context.SaveChangesAsync();
            return new CreateRegistrationPassResult { Success = true, Pass = pass };
        }

        public Task<RegistrationPass?> GetByIdAsync(int id) =>
            _context.RegistrationPasses.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id);

        public Task<RegistrationPass?> GetByTokenAsync(string? token)
        {
            if (string.IsNullOrWhiteSpace(token)) return Task.FromResult<RegistrationPass?>(null);
            return _context.RegistrationPasses.AsNoTracking().FirstOrDefaultAsync(p => p.Token == token);
        }

        public Task<List<RegistrationPass>> GetRecentAsync(int take = 100) =>
            _context.RegistrationPasses.AsNoTracking()
                .OrderByDescending(p => p.CreatedAtUtc)
                .Take(take)
                .ToListAsync();

        public static string? GetInvalidMessage(RegistrationPass? pass)
        {
            if (pass == null) return "注册通行证无效，请联系管理员重新生成";
            if (pass.RevokedAtUtc != null) return "这张注册通行证已被管理员撤销";
            if (pass.UsedAtUtc != null) return "这张注册通行证已被使用，不能重复注册";
            if (pass.ExpiresAtUtc <= DateTime.UtcNow) return "这张注册通行证已过期，请联系管理员重新生成";
            return null;
        }

        public async Task<RedeemRegistrationPassResult> RedeemAsync(string token, string password, string avatarDataUrl)
        {
            if (string.IsNullOrWhiteSpace(token)) return FailRedeem("注册通行证无效");
            if (string.IsNullOrEmpty(password) || password.Length < 6) return FailRedeem("密码至少需要 6 位");
            if (password.Length > 128) return FailRedeem("密码不能超过 128 位");
            if (!avatarDataUrl.StartsWith("data:image/", StringComparison.Ordinal))
                return FailRedeem("请上传头像后再完成注册");

            await RedeemLock.WaitAsync();
            try
            {
                var pass = await _context.RegistrationPasses.FirstOrDefaultAsync(p => p.Token == token);
                var invalid = GetInvalidMessage(pass);
                if (invalid != null || pass == null) return FailRedeem(invalid ?? "注册通行证无效");

                if (await IsUsernameTakenAsync(pass.Username))
                    return FailRedeem("用户名已被其他账号使用，请联系管理员处理");
                if (await IsEmailTakenAsync(pass.Email))
                    return FailRedeem("邮箱已被其他账号使用，请联系管理员处理");

                var now = DateTime.Now;
                var newUser = new User
                {
                    Username = pass.Username,
                    Email = pass.Email,
                    PasswordHash = PasswordHelper.HashPassword(password),
                    VerificationCode = null,
                    VerificationCodeExpiry = null,
                    IsEmailVerified = true,
                    IsAdmin = false,
                    IsApproved = true,
                    IsBanned = false,
                    IsDeleted = false,
                    CreatedAt = now,
                    LastLoginAt = now,
                    AvatarUrl = avatarDataUrl,
                    IsAvatarApproved = true,
                    AvatarSubmittedAt = now,
                    IsRestricted = false,
                    RestrictionReason = null,
                    RealName = pass.RealName,
                    Tag = pass.Tag,
                    AdminNote = pass.AdminNote
                };

                if (_dataSync.IsAvailable)
                {
                    await _dataSync.AddUserAsync(newUser);
                    pass.UsedAtUtc = DateTime.UtcNow;
                    pass.UsedByUserId = newUser.Id;
                    await _context.SaveChangesAsync();
                }
                else
                {
                    await using var transaction = await _context.Database.BeginTransactionAsync();
                    _context.Users.Add(newUser);
                    await _context.SaveChangesAsync();
                    pass.UsedAtUtc = DateTime.UtcNow;
                    pass.UsedByUserId = newUser.Id;
                    await _context.SaveChangesAsync();
                    await transaction.CommitAsync();
                }

                return new RedeemRegistrationPassResult { Success = true, User = newUser };
            }
            finally
            {
                RedeemLock.Release();
            }
        }

        public async Task<(bool Success, string Message)> RevokeAsync(int id, string revokedBy)
        {
            var pass = await _context.RegistrationPasses.FirstOrDefaultAsync(p => p.Id == id);
            if (pass == null) return (false, "注册通行证不存在");
            if (pass.UsedAtUtc != null) return (false, "已使用的通行证不能撤销");
            if (pass.RevokedAtUtc != null) return (true, "通行证此前已撤销");
            pass.RevokedAtUtc = DateTime.UtcNow;
            pass.RevokedBy = string.IsNullOrWhiteSpace(revokedBy) ? "管理员" : revokedBy;
            await _context.SaveChangesAsync();
            return (true, "通行证已撤销，扫码链接立即失效");
        }

        private async Task<bool> IsUsernameTakenAsync(string username)
        {
            if (_dataSync.IsAvailable)
                return await _dataSync.GetUserByUsernameAsync(username) != null;
            var lower = username.ToLower();
            return await _context.Users.AnyAsync(u => !u.IsDeleted && u.Username.ToLower() == lower);
        }

        private async Task<bool> IsEmailTakenAsync(string email)
        {
            if (_dataSync.IsAvailable)
                return await _dataSync.GetUserByEmailAsync(email) != null;
            var lower = email.ToLower();
            return await _context.Users.AnyAsync(u => !u.IsDeleted && u.Email.ToLower() == lower);
        }

        private static bool IsValidEmail(string email)
        {
            if (string.IsNullOrWhiteSpace(email) || email.Any(char.IsWhiteSpace)) return false;
            try
            {
                var address = new MailAddress(email);
                var at = email.LastIndexOf('@');
                return at > 0 && at < email.Length - 1 && address.Address == email &&
                       email[(at + 1)..].Contains('.');
            }
            catch
            {
                return false;
            }
        }

        private static string GenerateToken()
        {
            // 80-bit 随机令牌，Base64Url 后 14 个字符：不可枚举，同时让注册短链
            // 保持足够短，Code 128 条形码打印在纸上或亮屏扫码时仍能读出完整 URL。
            var bytes = RandomNumberGenerator.GetBytes(10);
            return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        }

        private static CreateRegistrationPassResult Fail(string message) =>
            new() { Success = false, Error = message };

        private static RedeemRegistrationPassResult FailRedeem(string message) =>
            new() { Success = false, Error = message };
    }
}
