using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services
{
    public class SolverValidationException : Exception
    {
        public SolverValidationException(string message) : base(message) { }
    }

    /// <summary>
    /// 智能拍题的设置、个人限制、额度统计与使用记录。
    /// 生产配置 Turso 时使用远程主库（不在容器里丢数据），本地未配置时自动落 EF SQLite。
    /// </summary>
    public class SolverManagementService
    {
        private readonly AppDbContext _db;
        private readonly DataSyncService _dataSync;
        private readonly ILogger<SolverManagementService> _logger;

        public SolverManagementService(
            AppDbContext db,
            DataSyncService dataSync,
            ILogger<SolverManagementService> logger)
        {
            _db = db;
            _dataSync = dataSync;
            _logger = logger;
        }

        private bool UseTurso => _dataSync.IsAvailable;

        private static string DateText(DateTime value) => value.ToString("yyyy-MM-dd HH:mm:ss");

        private static string L(string? value) => value == null ? "NULL" : "'" + value.Replace("\0", "").Replace("'", "''") + "'";

        private static string Truncate(string? value, int length)
        {
            if (string.IsNullOrEmpty(value)) return string.Empty;
            return value.Length <= length ? value : value.Substring(0, length) + "…";
        }

        private static DateTime ParseDate(string? value)
        {
            return DateTime.TryParse(value, out var result) ? result : DateTime.MinValue;
        }

        // ============================================================
        // Turso 行读取（与现有 TarotService 相同的 v2 pipeline JSON 结构）
        // ============================================================

        private static async Task<List<Dictionary<string, JsonElement>>> QueryRowsAsync(DataSyncService dataSync, string sql)
        {
            var json = await dataSync.QueryAsync(sql);
            if (string.IsNullOrWhiteSpace(json)) throw new InvalidOperationException("Turso 返回了空响应");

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
            if (!first.TryGetProperty("response", out var response) || response.ValueKind != JsonValueKind.Object)
                throw new InvalidOperationException("Turso 查询缺少 response");
            if (response.TryGetProperty("type", out var responseType) &&
                string.Equals(responseType.GetString(), "error", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Turso 查询返回错误");
            if (!response.TryGetProperty("result", out var result) || result.ValueKind != JsonValueKind.Object ||
                !result.TryGetProperty("cols", out var cols) || !result.TryGetProperty("rows", out var rows))
                throw new InvalidOperationException("Turso 查询结果结构异常");

            var names = new string[cols.GetArrayLength()];
            for (var i = 0; i < names.Length; i++)
            {
                names[i] = cols[i].TryGetProperty("name", out var name) ? name.GetString() ?? "" : "";
            }

            var list = new List<Dictionary<string, JsonElement>>();
            foreach (var rawRow in rows.EnumerateArray())
            {
                if (rawRow.ValueKind != JsonValueKind.Array) continue;
                var row = new Dictionary<string, JsonElement>(StringComparer.OrdinalIgnoreCase);
                for (var i = 0; i < Math.Min(names.Length, rawRow.GetArrayLength()); i++)
                    row[names[i]] = rawRow[i].Clone();
                list.Add(row);
            }
            return list;
        }

        private static bool TryValue(Dictionary<string, JsonElement> row, string key, out JsonElement value)
        {
            if (row.TryGetValue(key, out value) && value.ValueKind != JsonValueKind.Null && value.ValueKind != JsonValueKind.Undefined)
                return true;
            value = default;
            return false;
        }

        private static string Text(Dictionary<string, JsonElement> row, string key, string fallback = "")
        {
            if (!TryValue(row, key, out var value)) return fallback;
            if (value.ValueKind == JsonValueKind.String) return value.GetString() ?? fallback;
            return value.ToString();
        }

        private static long Long(Dictionary<string, JsonElement> row, string key, long fallback = 0)
        {
            if (!TryValue(row, key, out var value)) return fallback;
            if (value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var number)) return number;
            return long.TryParse(value.ValueKind == JsonValueKind.String ? value.GetString() : value.ToString(), out var parsed)
                ? parsed : fallback;
        }

        private static int Int(Dictionary<string, JsonElement> row, string key, int fallback = 0)
            => (int)Math.Clamp(Long(row, key, fallback), int.MinValue, int.MaxValue);

        private static int? NullableInt(Dictionary<string, JsonElement> row, string key)
        {
            if (!TryValue(row, key, out var value)) return null;
            if (value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number)) return number;
            return int.TryParse(value.ValueKind == JsonValueKind.String ? value.GetString() : value.ToString(), out var parsed)
                ? parsed : null;
        }

        private static bool Bool(Dictionary<string, JsonElement> row, string key, bool fallback = false)
        {
            if (!TryValue(row, key, out var value)) return fallback;
            if (value.ValueKind == JsonValueKind.True) return true;
            if (value.ValueKind == JsonValueKind.False) return false;
            var raw = value.ValueKind == JsonValueKind.String ? value.GetString() : value.ToString();
            if (long.TryParse(raw, out var n)) return n != 0;
            return bool.TryParse(raw, out var b) ? b : fallback;
        }

        // ============================================================
        // 设置
        // ============================================================

        public async Task<SolverSettings> GetSettingsAsync()
        {
            if (UseTurso)
            {
                var rows = await QueryRowsAsync(_dataSync, "SELECT * FROM \"SolverSettings\" WHERE \"Id\" = 1 LIMIT 1");
                if (rows.Count > 0) return MapSettings(rows[0]);

                var def = SolverSettings.CreateDefault();
                def.UpdatedAt = DateTime.Now;
                def.UpdatedBy = "系统";
                if (!await _dataSync.ExecuteSqlAsync(SettingsUpsertSql(def)))
                    throw new InvalidOperationException("初始化智能拍题设置失败");
                return def;
            }

            var current = await _db.SolverSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Id == 1);
            if (current != null) return current;

            current = SolverSettings.CreateDefault();
            current.UpdatedAt = DateTime.Now;
            current.UpdatedBy = "系统";
            _db.SolverSettings.Add(current);
            await _db.SaveChangesAsync();
            return current;
        }

        public async Task<SolverSettings> SaveSettingsAsync(SolverSettings input, string adminName)
        {
            var validation = SolverSettingsRules.ValidateAndNormalize(input);
            if (validation != null) throw new SolverValidationException(validation);

            var settings = new SolverSettings
            {
                Id = 1,
                IsEnabled = input.IsEnabled,
                DailyLimit = input.DailyLimit,
                MaxQuestionsPerRequest = input.MaxQuestionsPerRequest,
                MaxImageSizeMb = input.MaxImageSizeMb,
                MaxQuestionChars = input.MaxQuestionChars,
                MaxTokensPerQuestion = input.MaxTokensPerQuestion,
                SubjectScope = input.SubjectScope,
                GradeScope = input.GradeScope,
                UserNotice = input.UserNotice,
                AnswerRequirements = input.AnswerRequirements,
                UpdatedAt = DateTime.Now,
                UpdatedBy = string.IsNullOrWhiteSpace(adminName) ? "管理员" : adminName.Trim()
            };

            if (UseTurso)
            {
                if (!await _dataSync.ExecuteSqlAsync(SettingsUpsertSql(settings)))
                    throw new InvalidOperationException("保存设置失败，请稍后重试");
                // 回读一次，避免把写入失败误报为成功。
                return await GetSettingsAsync();
            }

            var entity = await _db.SolverSettings.FirstOrDefaultAsync(s => s.Id == 1);
            if (entity == null)
            {
                _db.SolverSettings.Add(settings);
            }
            else
            {
                _db.Entry(entity).CurrentValues.SetValues(settings);
            }
            await _db.SaveChangesAsync();
            return settings;
        }

        private static SolverSettings MapSettings(Dictionary<string, JsonElement> row)
        {
            return new SolverSettings
            {
                Id = Int(row, "Id", 1),
                IsEnabled = Bool(row, "IsEnabled", true),
                DailyLimit = Int(row, "DailyLimit", 10),
                MaxQuestionsPerRequest = Int(row, "MaxQuestionsPerRequest", 6),
                MaxImageSizeMb = Int(row, "MaxImageSizeMb", 8),
                MaxQuestionChars = Int(row, "MaxQuestionChars", 3000),
                MaxTokensPerQuestion = Int(row, "MaxTokensPerQuestion", 1500),
                SubjectScope = Text(row, "SubjectScope", SolverSettings.DefaultSubjectScope),
                GradeScope = Text(row, "GradeScope", SolverSettings.DefaultGradeScope),
                UserNotice = Text(row, "UserNotice", SolverSettings.DefaultUserNotice),
                AnswerRequirements = Text(row, "AnswerRequirements", SolverSettings.DefaultAnswerRequirements),
                UpdatedAt = ParseDate(Text(row, "UpdatedAt")),
                UpdatedBy = Text(row, "UpdatedBy")
            };
        }

        private static string SettingsUpsertSql(SolverSettings s)
        {
            return $@"INSERT INTO ""SolverSettings""
(""Id"", ""IsEnabled"", ""DailyLimit"", ""MaxQuestionsPerRequest"", ""MaxImageSizeMb"",
 ""MaxQuestionChars"", ""MaxTokensPerQuestion"", ""SubjectScope"", ""GradeScope"", ""UserNotice"",
 ""AnswerRequirements"", ""UpdatedAt"", ""UpdatedBy"")
VALUES (1, {(s.IsEnabled ? 1 : 0)}, {s.DailyLimit}, {s.MaxQuestionsPerRequest}, {s.MaxImageSizeMb},
 {s.MaxQuestionChars}, {s.MaxTokensPerQuestion}, {L(s.SubjectScope)}, {L(s.GradeScope)}, {L(s.UserNotice)},
 {L(s.AnswerRequirements)}, {L(DateText(s.UpdatedAt))}, {L(s.UpdatedBy)})
ON CONFLICT(""Id"") DO UPDATE SET
 ""IsEnabled""=excluded.""IsEnabled"", ""DailyLimit""=excluded.""DailyLimit"",
 ""MaxQuestionsPerRequest""=excluded.""MaxQuestionsPerRequest"", ""MaxImageSizeMb""=excluded.""MaxImageSizeMb"",
 ""MaxQuestionChars""=excluded.""MaxQuestionChars"", ""MaxTokensPerQuestion""=excluded.""MaxTokensPerQuestion"",
 ""SubjectScope""=excluded.""SubjectScope"", ""GradeScope""=excluded.""GradeScope"",
 ""UserNotice""=excluded.""UserNotice"", ""AnswerRequirements""=excluded.""AnswerRequirements"",
 ""UpdatedAt""=excluded.""UpdatedAt"", ""UpdatedBy""=excluded.""UpdatedBy"";";
        }

        // ============================================================
        // 个人策略与有效期额度
        // ============================================================

        private static SolverUserPolicy MapPolicy(Dictionary<string, JsonElement> row)
        {
            return new SolverUserPolicy
            {
                Id = Int(row, "Id"),
                UserId = Int(row, "UserId"),
                Username = Text(row, "Username"),
                DailyLimitOverride = NullableInt(row, "DailyLimitOverride"),
                IsBlocked = Bool(row, "IsBlocked"),
                Note = Text(row, "Note"),
                UpdatedAt = ParseDate(Text(row, "UpdatedAt")),
                UpdatedBy = Text(row, "UpdatedBy")
            };
        }

        public async Task<SolverUserPolicy?> GetPolicyAsync(int userId)
        {
            if (UseTurso)
            {
                var rows = await QueryRowsAsync(_dataSync, $"SELECT * FROM \"SolverUserPolicies\" WHERE \"UserId\" = {userId} LIMIT 1");
                return rows.Count > 0 ? MapPolicy(rows[0]) : null;
            }
            return await _db.SolverUserPolicies.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == userId);
        }

        public async Task<SolverAccessSnapshot> GetAccessSnapshotAsync(int userId)
        {
            var settings = await GetSettingsAsync();
            var policy = await GetPolicyAsync(userId);
            var limit = policy?.DailyLimitOverride ?? settings.DailyLimit;
            var unlimited = limit <= 0;
            var used = await CountTodayQuotaUsedAsync(userId);
            return new SolverAccessSnapshot
            {
                Settings = settings,
                Policy = policy,
                DailyLimit = limit,
                UsedToday = used,
                IsUnlimited = unlimited,
                Remaining = unlimited ? 0 : Math.Max(0, limit - used),
                IsBlockedByPolicy = policy?.IsBlocked == true
            };
        }

        public static SolverQuotaDto ToQuotaDto(SolverAccessSnapshot snapshot)
        {
            return new SolverQuotaDto
            {
                Enabled = snapshot.IsEnabled,
                Blocked = snapshot.IsBlockedByPolicy,
                Unlimited = snapshot.IsUnlimited,
                DailyLimit = snapshot.DailyLimit,
                UsedToday = snapshot.UsedToday,
                Remaining = snapshot.Remaining,
                CanUse = snapshot.CanUse
            };
        }

        private async Task<int> CountTodayQuotaUsedAsync(int userId)
        {
            var start = DateTime.Today;
            var end = start.AddDays(1);
            if (UseTurso)
            {
                var sql = $@"SELECT COUNT(*) AS Cnt FROM ""SolverUsageRecords""
WHERE ""UserId"" = {userId} AND ""QuotaConsumed"" = 1
  AND ""CreatedAt"" >= {L(DateText(start))} AND ""CreatedAt"" < {L(DateText(end))}";
                var rows = await QueryRowsAsync(_dataSync, sql);
                return rows.Count > 0 ? Int(rows[0], "Cnt") : 0;
            }
            return await _db.SolverUsageRecords.AsNoTracking().CountAsync(r =>
                r.UserId == userId && r.QuotaConsumed && r.CreatedAt >= start && r.CreatedAt < end);
        }

        public async Task SaveUserPolicyAsync(int userId, int? dailyLimitOverride, bool isBlocked, string? note, string adminName)
        {
            if (dailyLimitOverride.HasValue && (dailyLimitOverride.Value < 0 || dailyLimitOverride.Value > 1000))
                throw new SolverValidationException("个人每日次数必须在 0–1000 之间（0 表示不限次数，留空表示跟随全站）。");
            note = (note ?? string.Empty).Replace("\r\n", "\n").Trim();
            if (note.Length > 200) throw new SolverValidationException("用户备注不能超过 200 个字符。");

            // 本地演示模式的主数据在 EF SQLite 中，DataSyncService 只负责 Turso；
            // 因此校验用户必须按当前实际使用的存储分支读取。
            User? user;
            if (UseTurso)
                user = await _dataSync.GetUserByIdAsync(userId);
            else
                user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId);
            if (user == null || user.IsDeleted) throw new SolverValidationException("用户不存在或已删除。");

            var admin = string.IsNullOrWhiteSpace(adminName) ? "管理员" : adminName.Trim();
            var hasPolicy = dailyLimitOverride.HasValue || isBlocked || note.Length > 0;
            var now = DateTime.Now;

            if (UseTurso)
            {
                if (!hasPolicy)
                {
                    await _dataSync.ExecuteSqlAsync($"DELETE FROM \"SolverUserPolicies\" WHERE \"UserId\" = {userId}");
                    return;
                }
                var sql = $@"INSERT INTO ""SolverUserPolicies""
(""UserId"", ""Username"", ""DailyLimitOverride"", ""IsBlocked"", ""Note"", ""UpdatedAt"", ""UpdatedBy"")
VALUES ({userId}, {L(user.Username)}, {(dailyLimitOverride.HasValue ? dailyLimitOverride.Value.ToString() : "NULL")},
 {(isBlocked ? 1 : 0)}, {L(note)}, {L(DateText(now))}, {L(admin)})
ON CONFLICT(""UserId"") DO UPDATE SET
 ""Username""=excluded.""Username"", ""DailyLimitOverride""=excluded.""DailyLimitOverride"",
 ""IsBlocked""=excluded.""IsBlocked"", ""Note""=excluded.""Note"",
 ""UpdatedAt""=excluded.""UpdatedAt"", ""UpdatedBy""=excluded.""UpdatedBy"";";
                // 同值重复保存时 affected_row_count 可能为 0，不能单凭 bool 判定失败；随后回读策略确认。
                await _dataSync.ExecuteSqlAsync(sql);
                var check = await GetPolicyAsync(userId);
                if (check == null || check.IsBlocked != isBlocked || check.DailyLimitOverride != dailyLimitOverride)
                    throw new InvalidOperationException("保存用户策略失败，请稍后重试");
                return;
            }

            var existing = await _db.SolverUserPolicies.FirstOrDefaultAsync(p => p.UserId == userId);
            if (!hasPolicy)
            {
                if (existing != null)
                {
                    _db.SolverUserPolicies.Remove(existing);
                    await _db.SaveChangesAsync();
                }
                return;
            }

            if (existing == null)
            {
                existing = new SolverUserPolicy { UserId = userId };
                _db.SolverUserPolicies.Add(existing);
            }
            existing.Username = user.Username;
            existing.DailyLimitOverride = dailyLimitOverride;
            existing.IsBlocked = isBlocked;
            existing.Note = note;
            existing.UpdatedAt = now;
            existing.UpdatedBy = admin;
            await _db.SaveChangesAsync();
        }

        public async Task<List<SolverPolicyUser>> GetPolicyUsersAsync()
        {
            if (UseTurso)
            {
                var sql = @"SELECT u.""Id"" AS UserId, u.""Username"" AS Username,
 COALESCE(u.""IsAdmin"", 0) AS IsAdmin, COALESCE(u.""IsBanned"", 0) AS IsBanned,
 p.""DailyLimitOverride"" AS DailyLimitOverride, COALESCE(p.""IsBlocked"", 0) AS IsBlocked,
 COALESCE(p.""Note"", '') AS Note, p.""UpdatedAt"" AS UpdatedAt, COALESCE(p.""UpdatedBy"", '') AS UpdatedBy
FROM ""Users"" u LEFT JOIN ""SolverUserPolicies"" p ON p.""UserId"" = u.""Id""
WHERE COALESCE(u.""IsDeleted"", 0) = 0 ORDER BY u.""Id"" ASC LIMIT 1000";
                var rows = await QueryRowsAsync(_dataSync, sql);
                return rows.Select(r => new SolverPolicyUser
                {
                    UserId = Int(r, "UserId"),
                    Username = Text(r, "Username"),
                    IsAdmin = Bool(r, "IsAdmin"),
                    IsBanned = Bool(r, "IsBanned"),
                    DailyLimitOverride = NullableInt(r, "DailyLimitOverride"),
                    IsBlocked = Bool(r, "IsBlocked"),
                    Note = Text(r, "Note"),
                    UpdatedAt = string.IsNullOrWhiteSpace(Text(r, "UpdatedAt")) ? null : ParseDate(Text(r, "UpdatedAt")),
                    UpdatedBy = Text(r, "UpdatedBy")
                }).ToList();
            }

            var users = await _db.Users.AsNoTracking()
                .Where(u => !u.IsDeleted)
                .OrderBy(u => u.Id)
                .Take(1000)
                .Select(u => new { u.Id, u.Username, u.IsAdmin, u.IsBanned })
                .ToListAsync();
            var policies = await _db.SolverUserPolicies.AsNoTracking().ToListAsync();
            var byUser = policies.GroupBy(p => p.UserId).ToDictionary(g => g.Key, g => g.First());
            return users.Select(u =>
            {
                byUser.TryGetValue(u.Id, out var p);
                return new SolverPolicyUser
                {
                    UserId = u.Id,
                    Username = u.Username,
                    IsAdmin = u.IsAdmin,
                    IsBanned = u.IsBanned,
                    DailyLimitOverride = p?.DailyLimitOverride,
                    IsBlocked = p?.IsBlocked == true,
                    Note = p?.Note ?? string.Empty,
                    UpdatedAt = p?.UpdatedAt,
                    UpdatedBy = p?.UpdatedBy ?? string.Empty
                };
            }).ToList();
        }

        // ============================================================
        // 使用记录
        // ============================================================

        public async Task<int> AddUsageRecordAsync(SolverUsageRecord record)
        {
            record.Username = Truncate(record.Username, 100);
            record.Source = Truncate(record.Source, 120);
            record.OcrText = Truncate(record.OcrText, 30000);
            record.ErrorMessage = Truncate(record.ErrorMessage, 4000);
            record.CreatedAt = record.CreatedAt == default ? DateTime.Now : record.CreatedAt;

            if (UseTurso)
            {
                var sql = $@"INSERT INTO ""SolverUsageRecords""
(""UserId"", ""Username"", ""RequestType"", ""Source"", ""ImageSizeBytes"", ""QuestionCount"", ""DetectedCount"",
 ""SuccessCount"", ""Status"", ""QuotaConsumed"", ""PromptTokens"", ""CompletionTokens"", ""DurationMs"",
 ""OcrText"", ""ProblemsJson"", ""ErrorMessage"", ""CreatedAt"")
VALUES ({record.UserId}, {L(record.Username)}, {L(record.RequestType)}, {L(record.Source)}, {record.ImageSizeBytes},
 {record.QuestionCount}, {record.DetectedCount}, {record.SuccessCount}, {L(record.Status)}, {(record.QuotaConsumed ? 1 : 0)},
 {record.PromptTokens}, {record.CompletionTokens}, {record.DurationMs}, {L(record.OcrText)}, {L(record.ProblemsJson)},
 {L(record.ErrorMessage)}, {L(DateText(record.CreatedAt))});";
                if (!await _dataSync.ExecuteSqlAsync(sql))
                    throw new InvalidOperationException("写入拍题使用记录失败");
                return 0;
            }

            _db.SolverUsageRecords.Add(record);
            await _db.SaveChangesAsync();
            return record.Id;
        }

        private static SolverUsageRecord MapRecord(Dictionary<string, JsonElement> row)
        {
            return new SolverUsageRecord
            {
                Id = Int(row, "Id"),
                UserId = Int(row, "UserId"),
                Username = Text(row, "Username"),
                RequestType = Text(row, "RequestType", "upload"),
                Source = Text(row, "Source"),
                ImageSizeBytes = Long(row, "ImageSizeBytes"),
                QuestionCount = Int(row, "QuestionCount"),
                DetectedCount = Int(row, "DetectedCount"),
                SuccessCount = Int(row, "SuccessCount"),
                Status = Text(row, "Status", "failed"),
                QuotaConsumed = Bool(row, "QuotaConsumed"),
                PromptTokens = Int(row, "PromptTokens"),
                CompletionTokens = Int(row, "CompletionTokens"),
                DurationMs = Long(row, "DurationMs"),
                OcrText = Text(row, "OcrText"),
                ProblemsJson = Text(row, "ProblemsJson"),
                ErrorMessage = Text(row, "ErrorMessage"),
                CreatedAt = ParseDate(Text(row, "CreatedAt"))
            };
        }

        public async Task<SolverUsageRecord?> GetRecordAsync(int id)
        {
            if (UseTurso)
            {
                var rows = await QueryRowsAsync(_dataSync, $"SELECT * FROM \"SolverUsageRecords\" WHERE \"Id\" = {id} LIMIT 1");
                return rows.Count > 0 ? MapRecord(rows[0]) : null;
            }
            return await _db.SolverUsageRecords.AsNoTracking().FirstOrDefaultAsync(r => r.Id == id);
        }

        public async Task<List<SolverUsageRecordSummary>> GetRecentRecordsAsync(int limit = 200)
        {
            limit = Math.Clamp(limit, 1, 500);
            if (UseTurso)
            {
                var rows = await QueryRowsAsync(_dataSync, $@"SELECT ""Id"", ""UserId"", ""Username"", ""RequestType"", ""Source"",
 ""ImageSizeBytes"", ""QuestionCount"", ""DetectedCount"", ""SuccessCount"", ""Status"", ""QuotaConsumed"",
 ""PromptTokens"", ""CompletionTokens"", ""DurationMs"", ""ErrorMessage"", ""CreatedAt""
FROM ""SolverUsageRecords"" ORDER BY ""Id"" DESC LIMIT {limit}");
                return rows.Select(r => new SolverUsageRecordSummary
                {
                    Id = Int(r, "Id"),
                    UserId = Int(r, "UserId"),
                    Username = Text(r, "Username"),
                    RequestType = Text(r, "RequestType", "upload"),
                    Source = Text(r, "Source"),
                    ImageSizeBytes = Long(r, "ImageSizeBytes"),
                    QuestionCount = Int(r, "QuestionCount"),
                    DetectedCount = Int(r, "DetectedCount"),
                    SuccessCount = Int(r, "SuccessCount"),
                    Status = Text(r, "Status", "failed"),
                    QuotaConsumed = Bool(r, "QuotaConsumed"),
                    PromptTokens = Int(r, "PromptTokens"),
                    CompletionTokens = Int(r, "CompletionTokens"),
                    DurationMs = Long(r, "DurationMs"),
                    ErrorMessage = Truncate(Text(r, "ErrorMessage"), 200),
                    CreatedAt = ParseDate(Text(r, "CreatedAt"))
                }).ToList();
            }
            return await _db.SolverUsageRecords.AsNoTracking()
                .OrderByDescending(r => r.Id)
                .Take(limit)
                .Select(r => new SolverUsageRecordSummary
                {
                    Id = r.Id,
                    UserId = r.UserId,
                    Username = r.Username,
                    RequestType = r.RequestType,
                    Source = r.Source,
                    ImageSizeBytes = r.ImageSizeBytes,
                    QuestionCount = r.QuestionCount,
                    DetectedCount = r.DetectedCount,
                    SuccessCount = r.SuccessCount,
                    Status = r.Status,
                    QuotaConsumed = r.QuotaConsumed,
                    PromptTokens = r.PromptTokens,
                    CompletionTokens = r.CompletionTokens,
                    DurationMs = r.DurationMs,
                    ErrorMessage = r.ErrorMessage.Length > 200 ? r.ErrorMessage.Substring(0, 200) + "…" : r.ErrorMessage,
                    CreatedAt = r.CreatedAt
                }).ToListAsync();
        }

        public async Task DeleteRecordAsync(int id)
        {
            if (UseTurso)
            {
                await _dataSync.ExecuteSqlAsync($"DELETE FROM \"SolverUsageRecords\" WHERE \"Id\" = {id}");
                return;
            }
            var entity = await _db.SolverUsageRecords.FirstOrDefaultAsync(r => r.Id == id);
            if (entity == null) return;
            _db.SolverUsageRecords.Remove(entity);
            await _db.SaveChangesAsync();
        }

        // ============================================================
        // 统计
        // ============================================================

        public async Task<SolverStats> GetStatsAsync()
        {
            var today = DateTime.Today;
            var tomorrow = today.AddDays(1);

            if (UseTurso)
            {
                var startSql = L(DateText(today));
                var endSql = L(DateText(tomorrow));
                var todayCond = $"\"CreatedAt\" >= {startSql} AND \"CreatedAt\" < {endSql}";
                var rows = await QueryRowsAsync(_dataSync, $@"SELECT
 COUNT(*) AS TotalRequests,
 COALESCE(SUM(CASE WHEN ""QuotaConsumed"" = 1 THEN 1 ELSE 0 END), 0) AS TotalQuotaConsumed,
 COALESCE(SUM(""QuestionCount""), 0) AS TotalQuestions,
 COALESCE(SUM(""SuccessCount""), 0) AS TotalSolved,
 COALESCE(SUM(""PromptTokens""), 0) AS TotalPromptTokens,
 COALESCE(SUM(""CompletionTokens""), 0) AS TotalCompletionTokens,
 COALESCE(SUM(CASE WHEN {todayCond} THEN 1 ELSE 0 END), 0) AS TodayRequests,
 COALESCE(SUM(CASE WHEN {todayCond} AND ""QuotaConsumed"" = 1 THEN 1 ELSE 0 END), 0) AS TodayQuotaConsumed,
 COALESCE(SUM(CASE WHEN {todayCond} AND ""Status"" = 'success' THEN 1 ELSE 0 END), 0) AS TodaySuccess,
 COALESCE(SUM(CASE WHEN {todayCond} AND ""Status"" = 'partial' THEN 1 ELSE 0 END), 0) AS TodayPartial,
 COALESCE(SUM(CASE WHEN {todayCond} AND ""Status"" = 'failed' THEN 1 ELSE 0 END), 0) AS TodayFailed,
 COUNT(DISTINCT CASE WHEN {todayCond} THEN ""UserId"" END) AS TodayActiveUsers,
 COALESCE(SUM(CASE WHEN {todayCond} THEN ""PromptTokens"" ELSE 0 END), 0) AS TodayPromptTokens,
 COALESCE(SUM(CASE WHEN {todayCond} THEN ""CompletionTokens"" ELSE 0 END), 0) AS TodayCompletionTokens
FROM ""SolverUsageRecords""");
                if (rows.Count == 0) return new SolverStats();
                var row = rows[0];
                return new SolverStats
                {
                    TotalRequests = Int(row, "TotalRequests"),
                    TotalQuotaConsumed = Int(row, "TotalQuotaConsumed"),
                    TotalQuestions = Long(row, "TotalQuestions"),
                    TotalSolved = Long(row, "TotalSolved"),
                    TotalPromptTokens = Long(row, "TotalPromptTokens"),
                    TotalCompletionTokens = Long(row, "TotalCompletionTokens"),
                    TodayRequests = Int(row, "TodayRequests"),
                    TodayQuotaConsumed = Int(row, "TodayQuotaConsumed"),
                    TodaySuccess = Int(row, "TodaySuccess"),
                    TodayPartial = Int(row, "TodayPartial"),
                    TodayFailed = Int(row, "TodayFailed"),
                    TodayActiveUsers = Int(row, "TodayActiveUsers"),
                    TodayPromptTokens = Long(row, "TodayPromptTokens"),
                    TodayCompletionTokens = Long(row, "TodayCompletionTokens")
                };
            }

            var all = await _db.SolverUsageRecords.AsNoTracking()
                .GroupBy(_ => 1)
                .Select(g => new SolverStats
                {
                    TotalRequests = g.Count(),
                    TotalQuotaConsumed = g.Count(r => r.QuotaConsumed),
                    TotalQuestions = g.Sum(r => (long)r.QuestionCount),
                    TotalSolved = g.Sum(r => (long)r.SuccessCount),
                    TotalPromptTokens = g.Sum(r => (long)r.PromptTokens),
                    TotalCompletionTokens = g.Sum(r => (long)r.CompletionTokens)
                }).FirstOrDefaultAsync() ?? new SolverStats();

            var todayRows = _db.SolverUsageRecords.AsNoTracking().Where(r => r.CreatedAt >= today && r.CreatedAt < tomorrow);
            var todayStats = await todayRows.GroupBy(_ => 1)
                .Select(g => new SolverStats
                {
                    TodayRequests = g.Count(),
                    TodayQuotaConsumed = g.Count(r => r.QuotaConsumed),
                    TodaySuccess = g.Count(r => r.Status == "success"),
                    TodayPartial = g.Count(r => r.Status == "partial"),
                    TodayFailed = g.Count(r => r.Status == "failed"),
                    TodayPromptTokens = g.Sum(r => (long)r.PromptTokens),
                    TodayCompletionTokens = g.Sum(r => (long)r.CompletionTokens)
                }).FirstOrDefaultAsync() ?? new SolverStats();

            all.TodayRequests = todayStats.TodayRequests;
            all.TodayQuotaConsumed = todayStats.TodayQuotaConsumed;
            all.TodaySuccess = todayStats.TodaySuccess;
            all.TodayPartial = todayStats.TodayPartial;
            all.TodayFailed = todayStats.TodayFailed;
            all.TodayPromptTokens = todayStats.TodayPromptTokens;
            all.TodayCompletionTokens = todayStats.TodayCompletionTokens;
            all.TodayActiveUsers = await todayRows.Select(r => r.UserId).Distinct().CountAsync();
            return all;
        }

        public async Task<SolverDashboardDto> GetDashboardAsync()
        {
            var settings = await GetSettingsAsync();
            var stats = await GetStatsAsync();
            var records = await GetRecentRecordsAsync(200);
            var users = await GetPolicyUsersAsync();
            return new SolverDashboardDto
            {
                Settings = settings,
                Stats = stats,
                Records = records,
                Users = users,
                Storage = UseTurso ? "Turso 云端主库" : "本地 SQLite",
                ServerTime = DateText(DateTime.Now)
            };
        }
    }
}
