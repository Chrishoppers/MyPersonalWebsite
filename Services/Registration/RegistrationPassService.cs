using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text.Json;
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

        private bool UseTurso => _dataSync.IsAvailable;

        // ============================================================
        // Turso 通行证存取（配置 Turso 时作为主库，避免容器重启丢失）
        // ============================================================

        private static string SqlText(string? value) =>
            value == null ? "NULL" : "'" + value.Replace("\0", "").Replace("'", "''") + "'";

        private static string DateText(DateTime value) =>
            value.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);

        private static async Task<List<Dictionary<string, JsonElement>>> QueryTursoRowsAsync(
            DataSyncService dataSync, string sql)
        {
            var json = await dataSync.QueryAsync(sql);
            if (string.IsNullOrWhiteSpace(json))
                throw new InvalidOperationException("Turso 返回了空响应");

            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object ||
                !root.TryGetProperty("results", out var results) ||
                results.ValueKind != JsonValueKind.Array ||
                results.GetArrayLength() == 0)
                throw new InvalidOperationException("Turso 查询失败或响应结构异常");

            var first = results[0];
            if (first.TryGetProperty("type", out var topType) &&
                string.Equals(topType.GetString(), "error", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Turso 查询返回错误");
            if (!first.TryGetProperty("response", out var response) ||
                response.ValueKind != JsonValueKind.Object)
                throw new InvalidOperationException("Turso 查询缺少 response");
            if (response.TryGetProperty("type", out var responseType) &&
                string.Equals(responseType.GetString(), "error", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Turso 查询返回错误");
            if (!response.TryGetProperty("result", out var result) ||
                result.ValueKind != JsonValueKind.Object ||
                !result.TryGetProperty("cols", out var cols) ||
                !result.TryGetProperty("rows", out var rows))
                throw new InvalidOperationException("Turso 查询结果结构异常");

            var names = new string[cols.GetArrayLength()];
            for (var i = 0; i < names.Length; i++)
                names[i] = cols[i].TryGetProperty("name", out var name) ? name.GetString() ?? "" : "";

            var list = new List<Dictionary<string, JsonElement>>();
            foreach (var rawRow in rows.EnumerateArray())
            {
                if (rawRow.ValueKind != JsonValueKind.Array) continue;
                var row = new Dictionary<string, JsonElement>(StringComparer.OrdinalIgnoreCase);
                for (var i = 0; i < Math.Min(names.Length, rawRow.GetArrayLength()); i++)
                {
                    var rawCell = rawRow[i];
                    // Turso/libSQL v2 的单元格形如 {"type":"text","value":"..."} 或 {"type":"null"}；
                    // 同时兼容直接返回标量的代理/本地测试服务。统一解包成 JSON 标量，后面的读取才可靠。
                    if (rawCell.ValueKind == JsonValueKind.Object)
                    {
                        if (rawCell.TryGetProperty("value", out var cellValue))
                            row[names[i]] = cellValue.Clone();
                        else
                            row[names[i]] = JsonDocument.Parse("null").RootElement.Clone();
                    }
                    else
                    {
                        row[names[i]] = rawCell.Clone();
                    }
                }
                list.Add(row);
            }
            return list;
        }

        private static bool TryValue(Dictionary<string, JsonElement> row, string key, out JsonElement value)
        {
            if (row.TryGetValue(key, out value) &&
                value.ValueKind != JsonValueKind.Null &&
                value.ValueKind != JsonValueKind.Undefined)
                return true;
            value = default;
            return false;
        }

        private static string Text(Dictionary<string, JsonElement> row, string key)
        {
            if (!TryValue(row, key, out var value)) return "";
            if (value.ValueKind == JsonValueKind.String) return value.GetString() ?? "";
            return value.ToString();
        }

        private static string? NullableText(Dictionary<string, JsonElement> row, string key) =>
            TryValue(row, key, out _) ? Text(row, key) : null;

        private static int Int(Dictionary<string, JsonElement> row, string key)
        {
            if (!TryValue(row, key, out var value)) return 0;
            if (value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number))
                return number;
            return int.TryParse(value.ValueKind == JsonValueKind.String ? value.GetString() : value.ToString(),
                out var parsed) ? parsed : 0;
        }

        private static int? NullableInt(Dictionary<string, JsonElement> row, string key)
        {
            if (!TryValue(row, key, out var value)) return null;
            if (value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number))
                return number;
            return int.TryParse(value.ValueKind == JsonValueKind.String ? value.GetString() : value.ToString(),
                out var parsed) ? parsed : null;
        }

        private static DateTime? NullableDate(Dictionary<string, JsonElement> row, string key)
        {
            var raw = Text(row, key);
            if (string.IsNullOrWhiteSpace(raw)) return null;
            return DateTime.TryParse(raw, CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var value)
                ? value : null;
        }

        private static RegistrationPass MapPass(Dictionary<string, JsonElement> row)
        {
            return new RegistrationPass
            {
                Id = Int(row, "Id"),
                Token = Text(row, "Token"),
                Username = Text(row, "Username"),
                Email = Text(row, "Email"),
                RealName = NullableText(row, "RealName"),
                Tag = NullableText(row, "Tag"),
                AdminNote = NullableText(row, "AdminNote"),
                CreatedBy = Text(row, "CreatedBy"),
                CreatedAtUtc = NullableDate(row, "CreatedAtUtc") ?? DateTime.MinValue,
                ExpiresAtUtc = NullableDate(row, "ExpiresAtUtc") ?? DateTime.MinValue,
                UsedAtUtc = NullableDate(row, "UsedAtUtc"),
                UsedByUserId = NullableInt(row, "UsedByUserId"),
                RevokedAtUtc = NullableDate(row, "RevokedAtUtc"),
                RevokedBy = NullableText(row, "RevokedBy")
            };
        }

        private async Task<bool> TursoTokenExistsAsync(string token)
        {
            var rows = await QueryTursoRowsAsync(_dataSync,
                $"SELECT \"Id\" FROM \"RegistrationPasses\" WHERE \"Token\" = {SqlText(token)} LIMIT 1");
            return rows.Count > 0;
        }

        private async Task<bool> TursoHasPendingForEmailAsync(string emailLower, DateTime nowUtc)
        {
            var rows = await QueryTursoRowsAsync(_dataSync,
                "SELECT \"Email\" FROM \"RegistrationPasses\" WHERE \"UsedAtUtc\" IS NULL " +
                $"AND \"RevokedAtUtc\" IS NULL AND \"ExpiresAtUtc\" > {SqlText(DateText(nowUtc))}");
            return rows.Any(row => Text(row, "Email").ToLowerInvariant() == emailLower);
        }

        private async Task InsertTursoPassAsync(RegistrationPass pass)
        {
            // 单管理员创建场景下沿用现有 DataSync 的 MAX(Id)+1 方式；并发主键冲突会明确报错，不会假成功。
            var idRows = await QueryTursoRowsAsync(_dataSync,
                "SELECT COALESCE(MAX(\"Id\"), 0) + 1 AS \"NextId\" FROM \"RegistrationPasses\"");
            var nextId = idRows.Count == 0 ? 1 : Int(idRows[0], "NextId");
            if (nextId <= 0) nextId = 1;

            var sql = $@"INSERT INTO ""RegistrationPasses""
(""Id"", ""Token"", ""Username"", ""Email"", ""RealName"", ""Tag"", ""AdminNote"", ""CreatedBy"",
 ""CreatedAtUtc"", ""ExpiresAtUtc"", ""UsedAtUtc"", ""UsedByUserId"", ""RevokedAtUtc"", ""RevokedBy"")
VALUES ({nextId}, {SqlText(pass.Token)}, {SqlText(pass.Username)}, {SqlText(pass.Email)},
 {SqlText(pass.RealName)}, {SqlText(pass.Tag)}, {SqlText(pass.AdminNote)}, {SqlText(pass.CreatedBy)},
 {SqlText(DateText(pass.CreatedAtUtc))}, {SqlText(DateText(pass.ExpiresAtUtc))},
 {(pass.UsedAtUtc.HasValue ? SqlText(DateText(pass.UsedAtUtc.Value)) : "NULL")},
 {(pass.UsedByUserId.HasValue ? pass.UsedByUserId.Value.ToString(CultureInfo.InvariantCulture) : "NULL")},
 {(pass.RevokedAtUtc.HasValue ? SqlText(DateText(pass.RevokedAtUtc.Value)) : "NULL")},
 {SqlText(pass.RevokedBy)})";

            if (!await _dataSync.ExecuteSqlAsync(sql))
                throw new InvalidOperationException("注册通行证写入云端数据库失败");
            pass.Id = nextId;
        }

        /// <summary>
        /// 上线前只存在本地 SQLite 的通行证，首次配置 Turso 后幂等迁移到云端（保留使用/撤销状态）。
        /// 已存在的 Token 不重复写入；本地 Id 与云端冲突时使用云端下一个可用 Id。
        /// </summary>
        public async Task<int> MigrateLocalPassesToTursoAsync()
        {
            if (!UseTurso) return 0;

            var localPasses = await _context.RegistrationPasses.AsNoTracking()
                .OrderBy(p => p.Id).ToListAsync();
            var migrated = 0;
            foreach (var local in localPasses)
            {
                if (string.IsNullOrWhiteSpace(local.Token)) continue;
                if (await TursoTokenExistsAsync(local.Token)) continue;

                var copy = new RegistrationPass
                {
                    Token = local.Token,
                    Username = local.Username,
                    Email = local.Email,
                    RealName = local.RealName,
                    Tag = local.Tag,
                    AdminNote = local.AdminNote,
                    CreatedBy = local.CreatedBy,
                    CreatedAtUtc = local.CreatedAtUtc,
                    ExpiresAtUtc = local.ExpiresAtUtc,
                    UsedAtUtc = local.UsedAtUtc,
                    UsedByUserId = local.UsedByUserId,
                    RevokedAtUtc = local.RevokedAtUtc,
                    RevokedBy = local.RevokedBy
                };
                await InsertTursoPassAsync(copy);
                migrated++;
            }
            if (migrated > 0)
                Console.WriteLine($"✅ 已将 {migrated} 条本地注册通行证迁移到 Turso");
            return migrated;
        }

        public async Task<CreateRegistrationPassResult> CreateAsync(
            string? email, string? realName, string? tag, string? adminNote,
            int validityDays, string createdBy)
        {
            email = (email ?? string.Empty).Trim();
            realName = string.IsNullOrWhiteSpace(realName) ? null : realName.Trim();
            tag = string.IsNullOrWhiteSpace(tag) ? null : tag.Trim();
            adminNote = string.IsNullOrWhiteSpace(adminNote) ? null : adminNote.Trim();

            if (email.Length > 100 || !IsValidEmail(email))
                return Fail("请输入有效的邮箱地址");
            if (realName is { Length: > 50 }) return Fail("真实姓名不能超过 50 个字符");
            if (tag is { Length: > 40 }) return Fail("标签不能超过 40 个字符");
            if (adminNote is { Length: > 300 }) return Fail("管理员备注不能超过 300 个字符");
            if (validityDays is < 1 or > 30) return Fail("有效期请选择 1–30 天");

            if (await IsEmailTakenAsync(email))
                return Fail("该邮箱已被注册，请更换后再生成");

            var nowUtc = DateTime.UtcNow;
            var emailLower = email.ToLowerInvariant();
            if (UseTurso)
            {
                if (await TursoHasPendingForEmailAsync(emailLower, nowUtc))
                    return Fail("该邮箱已有一张待使用的注册通行证，请先撤销旧通行证");
            }
            else
            {
                var pending = await _context.RegistrationPasses.AsNoTracking()
                    .Where(p => p.UsedAtUtc == null && p.RevokedAtUtc == null && p.ExpiresAtUtc > nowUtc)
                    .ToListAsync();
                if (pending.Any(p => p.Email.ToLower() == emailLower))
                    return Fail("该邮箱已有一张待使用的注册通行证，请先撤销旧通行证");
            }

            string token;
            var attempts = 0;
            if (UseTurso)
            {
                do
                {
                    token = GenerateToken();
                    if (++attempts > 20) throw new InvalidOperationException("生成通行证令牌失败，请重试");
                } while (await TursoTokenExistsAsync(token));
            }
            else
            {
                do
                {
                    token = GenerateToken();
                    if (++attempts > 20) throw new InvalidOperationException("生成通行证令牌失败，请重试");
                } while (await _context.RegistrationPasses.AnyAsync(p => p.Token == token));
            }

            var pass = new RegistrationPass
            {
                Token = token,
                // 用户名不再由管理员预设，改为用户完成双码验证后自行填写。
                Username = string.Empty,
                Email = email,
                RealName = realName,
                Tag = tag,
                AdminNote = adminNote,
                CreatedBy = string.IsNullOrWhiteSpace(createdBy) ? "管理员" : createdBy,
                CreatedAtUtc = nowUtc,
                ExpiresAtUtc = nowUtc.AddDays(validityDays)
            };
            if (UseTurso)
            {
                await InsertTursoPassAsync(pass);
            }
            else
            {
                _context.RegistrationPasses.Add(pass);
                await _context.SaveChangesAsync();
            }
            return new CreateRegistrationPassResult { Success = true, Pass = pass };
        }

        public async Task<RegistrationPass?> GetByIdAsync(int id)
        {
            if (!UseTurso)
                return await _context.RegistrationPasses.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id);

            var rows = await QueryTursoRowsAsync(_dataSync,
                $"SELECT * FROM \"RegistrationPasses\" WHERE \"Id\" = {id} LIMIT 1");
            return rows.Count == 0 ? null : MapPass(rows[0]);
        }

        public async Task<RegistrationPass?> GetByTokenAsync(string? token)
        {
            if (string.IsNullOrWhiteSpace(token)) return null;
            if (!UseTurso)
                return await _context.RegistrationPasses.AsNoTracking().FirstOrDefaultAsync(p => p.Token == token);

            var rows = await QueryTursoRowsAsync(_dataSync,
                $"SELECT * FROM \"RegistrationPasses\" WHERE \"Token\" = {SqlText(token)} LIMIT 1");
            return rows.Count == 0 ? null : MapPass(rows[0]);
        }

        public async Task<List<RegistrationPass>> GetRecentAsync(int take = 100)
        {
            var limit = Math.Clamp(take, 1, 500);
            if (!UseTurso)
                return await _context.RegistrationPasses.AsNoTracking()
                .OrderByDescending(p => p.CreatedAtUtc)
                .Take(limit)
                .ToListAsync();

            var rows = await QueryTursoRowsAsync(_dataSync,
                $"SELECT * FROM \"RegistrationPasses\" ORDER BY \"CreatedAtUtc\" DESC, \"Id\" DESC LIMIT {limit}");
            return rows.Select(MapPass).ToList();
        }

        public static string? GetInvalidMessage(RegistrationPass? pass)
        {
            if (pass == null) return "注册通行证无效，请联系管理员重新生成";
            if (pass.RevokedAtUtc != null) return "这张注册通行证已被管理员撤销";
            if (pass.UsedAtUtc != null) return "这张注册通行证已被使用，不能重复注册";
            if (pass.ExpiresAtUtc <= DateTime.UtcNow) return "这张注册通行证已过期，请联系管理员重新生成";
            return null;
        }

        public async Task<RedeemRegistrationPassResult> RedeemAsync(string token, string? username, string password, string avatarDataUrl)
        {
            if (string.IsNullOrWhiteSpace(token)) return FailRedeem("注册通行证无效");
            username = (username ?? string.Empty).Trim();
            if (username.Length < 2 || username.Length > 30 || !UsernamePattern.IsMatch(username))
                return FailRedeem("用户名需为 2–30 位，仅支持中英文、数字、下划线、短横线和小数点");
            if (username.Equals("admin", StringComparison.OrdinalIgnoreCase) ||
                username.Equals("demo", StringComparison.OrdinalIgnoreCase))
                return FailRedeem("该用户名为系统保留名，请更换");
            if (string.IsNullOrEmpty(password) || password.Length < 6) return FailRedeem("密码至少需要 6 位");
            if (password.Length > 128) return FailRedeem("密码不能超过 128 位");
            if (!avatarDataUrl.StartsWith("data:image/", StringComparison.Ordinal))
                return FailRedeem("请上传头像后再完成注册");

            await RedeemLock.WaitAsync();
            try
            {
                var pass = UseTurso
                    ? await GetByTokenAsync(token)
                    : await _context.RegistrationPasses.FirstOrDefaultAsync(p => p.Token == token);
                var invalid = GetInvalidMessage(pass);
                if (invalid != null || pass == null) return FailRedeem(invalid ?? "注册通行证无效");

                if (await IsUsernameTakenAsync(username))
                    return FailRedeem("该用户名已被使用，请更换");
                if (await IsEmailTakenAsync(pass.Email))
                    return FailRedeem("邮箱已被其他账号使用，请联系管理员处理");

                var now = DateTime.Now;
                var newUser = new User
                {
                    Username = username,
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

                // 同时把用户自选的用户名写回通行证，列表、详情和后续追溯都显示实际注册用户名。
                pass.Username = username;
                if (UseTurso)
                {
                    var usedAtUtc = DateTime.UtcNow;
                    var usedAtText = DateText(usedAtUtc);

                    // 先在 Turso 原子占用通行证（条件更新），再创建账号。
                    // 这样多实例同时提交时也只有一个请求能成功，已使用/已撤销/过期的证不会被覆盖。
                    var claimSql = $@"UPDATE ""RegistrationPasses""
SET ""UsedAtUtc"" = {SqlText(usedAtText)}, ""Username"" = {SqlText(username)}
WHERE ""Token"" = {SqlText(token)} AND ""UsedAtUtc"" IS NULL AND ""RevokedAtUtc"" IS NULL
  AND ""ExpiresAtUtc"" > {SqlText(usedAtText)}";
                    var claimed = await _dataSync.ExecuteSqlAsync(claimSql);
                    if (!claimed)
                    {
                        var latest = await GetByTokenAsync(token);
                        return FailRedeem(GetInvalidMessage(latest) ?? "通行证状态已变化，请刷新注册页后重试");
                    }

                    try
                    {
                        await _dataSync.AddUserAsync(newUser);
                        // AddUserAsync 不会把底层写入失败可靠地抛给调用方，必须回读确认账号真的已经落库。
                        var stored = await _dataSync.GetUserByUsernameAsync(username);
                        if (stored == null || !string.Equals(stored.Email, pass.Email, StringComparison.OrdinalIgnoreCase))
                            throw new InvalidOperationException("创建注册账号失败");

                        newUser.Id = stored.Id;
                        pass.UsedAtUtc = usedAtUtc;
                        pass.UsedByUserId = stored.Id;

                        // 回填使用人 Id。通行证此时已被占用，即使这一步暂时失败也不会被重复使用。
                        var finishSql = $@"UPDATE ""RegistrationPasses""
SET ""UsedByUserId"" = {stored.Id}
WHERE ""Token"" = {SqlText(token)} AND ""UsedAtUtc"" = {SqlText(usedAtText)} AND ""UsedByUserId"" IS NULL";
                        var finished = await _dataSync.ExecuteSqlAsync(finishSql);
                        if (!finished)
                            Console.WriteLine($"⚠️ 通行证 {pass.Id} 已占用但使用人 Id 回填失败，稍后可通过列表/详情核对");

                        return new RedeemRegistrationPassResult { Success = true, User = newUser };
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"通行证注册失败，回滚占用: {ex.Message}");
                        await ReleaseTursoClaimAsync(token, usedAtText);
                        return FailRedeem("创建账号失败，请稍后重试");
                    }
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
            if (UseTurso)
            {
                var remotePass = await GetByIdAsync(id);
                if (remotePass == null) return (false, "注册通行证不存在");
                if (remotePass.UsedAtUtc != null) return (false, "已使用的通行证不能撤销");
                if (remotePass.RevokedAtUtc != null) return (true, "通行证此前已撤销");

                var nowUtc = DateTime.UtcNow;
                var actor = string.IsNullOrWhiteSpace(revokedBy) ? "管理员" : revokedBy;
                var revokedBySql = SqlText(actor);
                var sql = $@"UPDATE ""RegistrationPasses""
SET ""RevokedAtUtc"" = {SqlText(DateText(nowUtc))}, ""RevokedBy"" = {revokedBySql}
WHERE ""Id"" = {id} AND ""UsedAtUtc"" IS NULL AND ""RevokedAtUtc"" IS NULL";
                if (await _dataSync.ExecuteSqlAsync(sql))
                    return (true, "通行证已撤销，扫码链接立即失效");

                // 条件更新未命中：可能是另一处刚使用/撤销，重新读取后返回准确结果。
                var latest = await GetByIdAsync(id);
                if (latest == null) return (false, "注册通行证不存在");
                if (latest.UsedAtUtc != null) return (false, "已使用的通行证不能撤销");
                if (latest.RevokedAtUtc != null) return (true, "通行证此前已撤销");
                throw new InvalidOperationException("撤销通行证失败，请稍后重试");
            }

            var pass = await _context.RegistrationPasses.FirstOrDefaultAsync(p => p.Id == id);
            if (pass == null) return (false, "注册通行证不存在");
            if (pass.UsedAtUtc != null) return (false, "已使用的通行证不能撤销");
            if (pass.RevokedAtUtc != null) return (true, "通行证此前已撤销");
            pass.RevokedAtUtc = DateTime.UtcNow;
            pass.RevokedBy = string.IsNullOrWhiteSpace(revokedBy) ? "管理员" : revokedBy;
            await _context.SaveChangesAsync();
            return (true, "通行证已撤销，扫码链接立即失效");
        }

        private async Task ReleaseTursoClaimAsync(string token, string usedAtText)
        {
            try
            {
                var sql = $@"UPDATE ""RegistrationPasses""
SET ""UsedAtUtc"" = NULL, ""UsedByUserId"" = NULL, ""Username"" = ''
WHERE ""Token"" = {SqlText(token)} AND ""UsedAtUtc"" = {SqlText(usedAtText)} AND ""UsedByUserId"" IS NULL";
                await _dataSync.ExecuteSqlAsync(sql);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 回滚通行证占用失败: {ex.Message}");
            }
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
