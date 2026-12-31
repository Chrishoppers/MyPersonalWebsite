using System.Data;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Helpers;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    /// <summary>
    /// 本地演示登录回退：仅当站点以 Development 运行且未配置 Turso 时启用。
    /// 生产环境配置 Turso 后此服务完全失效，不会创建演示账号。
    /// </summary>
    public class MbtiLocalAuthService
    {
        private readonly MbtiDbContext _db;
        public bool IsEnabled { get; }

        public const string DemoAdminUsername = "admin";
        public const string DemoAdminPassword = "admin123456";
        public const string DemoUserUsername = "demo";
        public const string DemoUserPassword = "demo123456";

        public MbtiLocalAuthService(MbtiDbContext db, IWebHostEnvironment env, IConfiguration config)
        {
            _db = db;
            var url = Environment.GetEnvironmentVariable("TURSO_DATABASE_URL") ?? config["Turso:Url"] ?? "";
            var token = Environment.GetEnvironmentVariable("TURSO_AUTH_TOKEN") ?? config["Turso:Token"] ?? "";
            var tursoConfigured = !string.IsNullOrWhiteSpace(url) && !string.IsNullOrWhiteSpace(token);
            var enableFlag = config.GetValue<bool?>("Mbti:EnableLocalDemo") ?? true;
            IsEnabled = env.IsDevelopment() && !tursoConfigured && enableFlag;
        }

        public async Task EnsureSeededAsync()
        {
            if (!IsEnabled) return;
            if (await _db.MbtiLocalAccounts.AnyAsync()) return;

            _db.MbtiLocalAccounts.AddRange(
                new MbtiLocalAccount
                {
                    Username = DemoAdminUsername,
                    Email = "admin@eidolon.local",
                    PasswordHash = PasswordHelper.HashPassword(DemoAdminPassword),
                    IsAdmin = true,
                    IsApproved = true,
                    CreatedAtUtc = DateTime.UtcNow
                },
                new MbtiLocalAccount
                {
                    Username = DemoUserUsername,
                    Email = "demo@eidolon.local",
                    PasswordHash = PasswordHelper.HashPassword(DemoUserPassword),
                    IsAdmin = false,
                    IsApproved = true,
                    CreatedAtUtc = DateTime.UtcNow
                });
            await _db.SaveChangesAsync();
        }

        public async Task<MbtiLocalAccount?> ValidateAsync(string usernameOrEmail, string password)
        {
            if (!IsEnabled || string.IsNullOrWhiteSpace(usernameOrEmail) || string.IsNullOrEmpty(password)) return null;
            var key = usernameOrEmail.Trim();
            var account = await _db.MbtiLocalAccounts.FirstOrDefaultAsync(a =>
                (a.Username == key || a.Email == key) && !a.IsDeleted && a.IsApproved);
            if (account == null) return null;
            try
            {
                if (!PasswordHelper.VerifyPassword(password, account.PasswordHash)) return null;
            }
            catch
            {
                return null;
            }
            account.LastLoginAtUtc = DateTime.UtcNow;
            await _db.SaveChangesAsync();
            return account;
        }

        public async Task<MbtiLocalAccount?> GetByIdAsync(int id)
        {
            if (!IsEnabled) return null;
            return await _db.MbtiLocalAccounts.FirstOrDefaultAsync(a => a.Id == id && !a.IsDeleted);
        }

        public async Task<List<MbtiLocalAccount>> GetAllAsync()
        {
            if (!IsEnabled) return new List<MbtiLocalAccount>();
            return await _db.MbtiLocalAccounts.Where(a => !a.IsDeleted).OrderBy(a => a.Id).ToListAsync();
        }

        public User ToSiteUser(MbtiLocalAccount a) => new User
        {
            Id = a.Id,
            Username = a.Username,
            Email = a.Email,
            IsAdmin = a.IsAdmin,
            IsApproved = a.IsApproved,
            IsEmailVerified = true,
            IsDeleted = a.IsDeleted,
            IsBanned = false,
            IsAvatarApproved = false,
            CreatedAt = a.CreatedAtUtc.ToLocalTime(),
            LastLoginAt = a.LastLoginAtUtc?.ToLocalTime()
        };
    }

    public class MbtiBootstrapService
    {
        private readonly MbtiDbContext _db;
        private readonly MbtiLocalAuthService _localAuth;
        private readonly ILogger<MbtiBootstrapService> _logger;

        public MbtiBootstrapService(MbtiDbContext db, MbtiLocalAuthService localAuth, ILogger<MbtiBootstrapService> logger)
        {
            _db = db;
            _localAuth = localAuth;
            _logger = logger;
        }

        public async Task InitializeAsync()
        {
            await _db.Database.EnsureCreatedAsync();
            await EnsureSessionSchemaAsync();
            var settings = await _db.MbtiSettings.OrderBy(s => s.Id).FirstOrDefaultAsync();
            if (settings == null)
            {
                _db.MbtiSettings.Add(new MbtiSettings());
                await _db.SaveChangesAsync();
            }
            else
            {
                // 法律文本升级：旧库里的默认版本号（v1.0）不会随代码默认值自动更新，
                // 这里在新版首次启动时把仍为旧默认值的版本升到 v1.1，确保新同意书记录与实际文本一致。
                // 管理员手工填写过的其他版本值不受影响。
                var upgraded = false;
                if (string.Equals(settings.PrivacyVersion, "v1.0", StringComparison.OrdinalIgnoreCase))
                {
                    settings.PrivacyVersion = "v1.1";
                    upgraded = true;
                }
                if (string.Equals(settings.DisclaimerVersion, "v1.0", StringComparison.OrdinalIgnoreCase))
                {
                    settings.DisclaimerVersion = "v1.1";
                    upgraded = true;
                }
                if (upgraded)
                {
                    settings.UpdatedAtUtc = DateTime.UtcNow;
                    await _db.SaveChangesAsync();
                    _logger.LogInformation("Mbti 数据库升级：法律文本版本已从 v1.0 更新为 v1.1");
                }
            }
            await _localAuth.EnsureSeededAsync();
            _logger.LogInformation("Mbti 数据库已就绪" + (_localAuth.IsEnabled ? "（本地演示登录已启用）" : ""));
        }

        /// <summary>
        /// EnsureCreated 不会为已存在的 SQLite 数据库补列；这里为 AI 风控终止与超时撤回字段做轻量在线升级。
        /// 新库会由 EF 模型直接包含这些列，此方法对它们是无操作。
        /// </summary>
        private async Task EnsureSessionSchemaAsync()
        {
            var conn = _db.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync();
            try
            {
                var columns = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = "PRAGMA table_info('MbtiSessions')";
                    using var reader = await cmd.ExecuteReaderAsync();
                    while (await reader.ReadAsync()) columns.Add(reader.GetString(1));
                }
                var definitions = new Dictionary<string, string>
                {
                    ["TerminatedAtUtc"] = "TEXT NULL",
                    ["TerminationCode"] = "TEXT NULL",
                    ["TerminationTitle"] = "TEXT NULL",
                    ["TerminationReason"] = "TEXT NULL",
                    ["TerminationEvidenceJson"] = "TEXT NULL",
                    ["VoidedAtUtc"] = "TEXT NULL",
                    ["VoidSource"] = "TEXT NULL",
                    ["UserDeletedAtUtc"] = "TEXT NULL",
                    ["PrefetchedQuestionsJson"] = "TEXT NULL",
                    ["UserContextJson"] = "TEXT NULL"
                };
                foreach (var pair in definitions)
                {
                    if (columns.Contains(pair.Key)) continue;
                    using var alter = conn.CreateCommand();
                    alter.CommandText = $"ALTER TABLE \"MbtiSessions\" ADD COLUMN \"{pair.Key}\" {pair.Value}";
                    await alter.ExecuteNonQueryAsync();
                    _logger.LogInformation("Mbti 数据库升级：已添加 MbtiSessions.{Column}", pair.Key);
                }

                var awardColumns = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandText = "PRAGMA table_info('MbtiTitleAwards')";
                    using var reader = await cmd.ExecuteReaderAsync();
                    while (await reader.ReadAsync()) awardColumns.Add(reader.GetString(1));
                }
                if (!awardColumns.Contains("UserDeletedAtUtc"))
                {
                    using var alter = conn.CreateCommand();
                    alter.CommandText = "ALTER TABLE \"MbtiTitleAwards\" ADD COLUMN \"UserDeletedAtUtc\" TEXT NULL";
                    await alter.ExecuteNonQueryAsync();
                    _logger.LogInformation("Mbti 数据库升级：已添加 MbtiTitleAwards.UserDeletedAtUtc");
                }
            }
            finally
            {
                if (shouldClose) await conn.CloseAsync();
            }
        }
    }
}
