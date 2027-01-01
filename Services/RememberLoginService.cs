using System;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services
{
    public sealed record RememberToken(string Token, DateTime ExpiresAtUtc);

    public sealed record RememberedLogin(User User, DateTime ExpiresAtUtc);

    /// <summary>
    /// 多设备持久登录。令牌明文只放在 HttpOnly Cookie 里，数据库只存 SHA-256；
    /// Turso 可用时以 Turso 为准，否则回退到本地 SQLite。
    /// </summary>
    public sealed class RememberLoginService
    {
        public const string CookieName = "ch_remember";
        private const int DefaultDays = 30;

        private readonly DataSyncService _dataSync;
        private readonly AppDbContext _db;
        private readonly IConfiguration _configuration;

        public RememberLoginService(DataSyncService dataSync, AppDbContext db, IConfiguration configuration)
        {
            _dataSync = dataSync;
            _db = db;
            _configuration = configuration;
        }

        public int Days
        {
            get
            {
                var configured = _configuration.GetValue<int?>("Auth:RememberDays") ?? DefaultDays;
                return configured is >= 1 and <= 365 ? configured : DefaultDays;
            }
        }

        public static CookieOptions CreateCookieOptions(HttpContext context, DateTime expiresAtUtc)
        {
            var expires = new DateTimeOffset(DateTime.SpecifyKind(expiresAtUtc, DateTimeKind.Utc));
            return new CookieOptions
            {
                HttpOnly = true,
                Secure = context.Request.IsHttps,
                SameSite = SameSiteMode.Lax,
                Path = "/",
                IsEssential = true,
                Expires = expires,
                MaxAge = expires - DateTimeOffset.UtcNow
            };
        }

        public static CookieOptions CreateDeleteOptions(HttpContext context)
        {
            return new CookieOptions
            {
                HttpOnly = true,
                Secure = context.Request.IsHttps,
                SameSite = SameSiteMode.Lax,
                Path = "/",
                IsEssential = true,
                Expires = DateTimeOffset.UnixEpoch
            };
        }

        public async Task<RememberToken?> IssueAsync(int userId)
        {
            var token = CreateToken();
            var hash = HashToken(token);
            var now = DateTime.UtcNow;
            var expires = now.AddDays(Days);

            try
            {
                await RemoveExpiredAsync(now);
                if (_dataSync.IsAvailable)
                {
                    var sql = $"INSERT INTO UserRememberTokens (UserId, TokenHash, ExpiresAt, CreatedAt, LastUsedAt) " +
                              $"VALUES ({userId}, '{hash}', '{FormatDate(expires)}', '{FormatDate(now)}', NULL)";
                    var ok = await _dataSync.ExecuteSqlAsync(sql);
                    if (!ok)
                    {
                        Console.WriteLine("⚠️ 记住登录：Turso 写入令牌失败");
                        return null;
                    }
                }
                else
                {
                    _db.UserRememberTokens.Add(new UserRememberToken
                    {
                        UserId = userId,
                        TokenHash = hash,
                        ExpiresAt = expires,
                        CreatedAt = now,
                        LastUsedAt = null
                    });
                    await _db.SaveChangesAsync();
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 记住登录：创建令牌异常 {ex.Message}");
                return null;
            }

            return new RememberToken(token, expires);
        }

        public async Task<RememberedLogin?> ResolveAsync(string token)
        {
            if (string.IsNullOrWhiteSpace(token) || token.Length > 256) return null;
            var hash = HashToken(token);
            var now = DateTime.UtcNow;

            try
            {
                var record = await FindAsync(hash);
                if (record == null) return null;

                if (record.Value.ExpiresAt <= now)
                {
                    await RevokeByHashAsync(hash);
                    return null;
                }

                var user = await LoadUserAsync(record.Value.UserId);
                if (user == null || !CanRemember(user))
                {
                    await RevokeByHashAsync(hash);
                    return null;
                }

                // 滑动续期：30 天内回来过就自动延长，每次会话恢复只写一次数据库。
                var newExpiry = now.AddDays(Days);
                await TouchAsync(hash, newExpiry, now);
                return new RememberedLogin(user, newExpiry);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 记住登录：解析令牌异常 {ex.Message}");
                return null;
            }
        }

        public async Task RevokeAsync(string token)
        {
            if (string.IsNullOrWhiteSpace(token) || token.Length > 256) return;
            try
            {
                await RevokeByHashAsync(HashToken(token));
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 记住登录：撤销令牌异常 {ex.Message}");
            }
        }

        public async Task RevokeAllForUserAsync(int userId)
        {
            try
            {
                if (_dataSync.IsAvailable)
                {
                    await _dataSync.ExecuteSqlAsync($"DELETE FROM UserRememberTokens WHERE UserId = {userId}");
                }
                else
                {
                    await _db.UserRememberTokens.Where(t => t.UserId == userId).ExecuteDeleteAsync();
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 记住登录：撤销用户全部令牌异常 {ex.Message}");
            }
        }

        private static bool CanRemember(User user)
        {
            if (user.IsDeleted) return false;
            if (!user.IsAdmin && !user.IsApproved) return false;
            if (!user.IsEmailVerified) return false;
            if (user.IsBanned && (!user.BanExpiry.HasValue || user.BanExpiry.Value > DateTime.Now)) return false;
            return true;
        }

        private async Task<User?> LoadUserAsync(int userId)
        {
            if (_dataSync.IsAvailable)
            {
                return await _dataSync.GetUserByIdAsync(userId);
            }

            return await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId);
        }

        private async Task<(int Id, int UserId, DateTime ExpiresAt)?> FindAsync(string hash)
        {
            if (!_dataSync.IsAvailable)
            {
                var local = await _db.UserRememberTokens.AsNoTracking().FirstOrDefaultAsync(t => t.TokenHash == hash);
                if (local == null) return null;
                return (local.Id, local.UserId, DateTime.SpecifyKind(local.ExpiresAt, DateTimeKind.Utc));
            }

            var json = await _dataSync.QueryAsync(
                $"SELECT Id, UserId, ExpiresAt FROM UserRememberTokens WHERE TokenHash = '{hash}'");
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (!root.TryGetProperty("results", out var results) || results.ValueKind != JsonValueKind.Array || results.GetArrayLength() == 0)
                return null;
            if (!results[0].TryGetProperty("response", out var response) ||
                !response.TryGetProperty("result", out var result) ||
                !result.TryGetProperty("rows", out var rows) || rows.ValueKind != JsonValueKind.Array || rows.GetArrayLength() == 0)
                return null;
            if (!result.TryGetProperty("cols", out var cols))
                return null;

            var row = rows[0];
            if (row.ValueKind != JsonValueKind.Array) return null;
            int idIndex = -1, userIndex = -1, expiresIndex = -1;
            for (var i = 0; i < cols.GetArrayLength(); i++)
            {
                var name = cols[i].TryGetProperty("name", out var n) ? n.GetString() : null;
                if (string.Equals(name, "Id", StringComparison.OrdinalIgnoreCase)) idIndex = i;
                else if (string.Equals(name, "UserId", StringComparison.OrdinalIgnoreCase)) userIndex = i;
                else if (string.Equals(name, "ExpiresAt", StringComparison.OrdinalIgnoreCase)) expiresIndex = i;
            }
            if (idIndex < 0 || userIndex < 0 || expiresIndex < 0) return null;
            if (idIndex >= row.GetArrayLength() || userIndex >= row.GetArrayLength() || expiresIndex >= row.GetArrayLength()) return null;

            var id = ReadInt(row[idIndex]);
            var userId = ReadInt(row[userIndex]);
            var expiresText = ReadString(row[expiresIndex]);
            if (id <= 0 || userId <= 0 || string.IsNullOrWhiteSpace(expiresText)) return null;
            if (!TryParseUtc(expiresText, out var expiresAt)) return null;
            return (id, userId, expiresAt);
        }

        private async Task TouchAsync(string hash, DateTime expiresAt, DateTime now)
        {
            if (_dataSync.IsAvailable)
            {
                await _dataSync.ExecuteSqlAsync(
                    $"UPDATE UserRememberTokens SET ExpiresAt = '{FormatDate(expiresAt)}', LastUsedAt = '{FormatDate(now)}' WHERE TokenHash = '{hash}'");
                return;
            }

            await _db.UserRememberTokens.Where(t => t.TokenHash == hash)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(t => t.ExpiresAt, expiresAt)
                    .SetProperty(t => t.LastUsedAt, now));
        }

        private async Task RevokeByHashAsync(string hash)
        {
            if (_dataSync.IsAvailable)
            {
                await _dataSync.ExecuteSqlAsync($"DELETE FROM UserRememberTokens WHERE TokenHash = '{hash}'");
                return;
            }

            await _db.UserRememberTokens.Where(t => t.TokenHash == hash).ExecuteDeleteAsync();
        }

        private async Task RemoveExpiredAsync(DateTime now)
        {
            try
            {
                if (_dataSync.IsAvailable)
                {
                    await _dataSync.ExecuteSqlAsync($"DELETE FROM UserRememberTokens WHERE ExpiresAt <= '{FormatDate(now)}'");
                }
                else
                {
                    await _db.UserRememberTokens.Where(t => t.ExpiresAt <= now).ExecuteDeleteAsync();
                }
            }
            catch
            {
                // 清理过期令牌失败不影响本次登录（令牌本身仍带过期时间校验）。
            }
        }

        private static string CreateToken()
        {
            var bytes = RandomNumberGenerator.GetBytes(32);
            return Convert.ToBase64String(bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=');
        }

        private static string HashToken(string token)
        {
            var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(token));
            return Convert.ToHexString(bytes).ToLowerInvariant();
        }

        private static string FormatDate(DateTime utc)
        {
            return utc.ToUniversalTime().ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
        }

        private static int ReadInt(JsonElement element)
        {
            if (element.ValueKind == JsonValueKind.Number && element.TryGetInt32(out var n)) return n;
            if (element.ValueKind == JsonValueKind.String && int.TryParse(element.GetString(), out var parsed)) return parsed;
            return 0;
        }

        private static string? ReadString(JsonElement element)
        {
            return element.ValueKind switch
            {
                JsonValueKind.String => element.GetString(),
                JsonValueKind.Number => element.GetRawText(),
                _ => null
            };
        }

        private static bool TryParseUtc(string text, out DateTime utc)
        {
            if (DateTime.TryParseExact(text, "yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out utc))
                return true;
            if (DateTime.TryParse(text, CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out utc))
                return true;
            utc = default;
            return false;
        }
    }
}
