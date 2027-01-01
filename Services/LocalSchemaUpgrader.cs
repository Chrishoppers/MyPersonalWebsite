using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services
{
    /// <summary>
    /// 兼容旧版本地 SQLite：EnsureCreated 不会给已有库补列，
    /// 这里按当前 EF 模型补全 Users 缺列，并创建扫码注册 / 邮箱重发状态表。
    /// </summary>
    public static class LocalSchemaUpgrader
    {
        public static async Task EnsureAsync(AppDbContext db)
        {
            var connection = db.Database.GetDbConnection();
            var shouldClose = connection.State != System.Data.ConnectionState.Open;
            if (shouldClose) await connection.OpenAsync();

            var existingColumns = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            try
            {
                await using var command = connection.CreateCommand();
                command.CommandText = "PRAGMA table_info(\"Users\")";
                await using var reader = await command.ExecuteReaderAsync();
                while (await reader.ReadAsync())
                    existingColumns.Add(reader.GetString(1));
            }
            finally
            {
                if (shouldClose) await connection.CloseAsync();
            }

            var userType = db.Model.FindEntityType(typeof(User));
            if (userType != null)
            {
                foreach (var property in userType.GetProperties())
                {
                    var column = property.GetColumnName();
                    if (string.Equals(column, "Id", StringComparison.OrdinalIgnoreCase) ||
                        existingColumns.Contains(column))
                        continue;

                    var clrType = Nullable.GetUnderlyingType(property.ClrType) ?? property.ClrType;
                    string sqlType;
                    if (clrType == typeof(int) || clrType == typeof(long) || clrType == typeof(bool))
                        sqlType = "INTEGER";
                    else if (clrType == typeof(double) || clrType == typeof(float) || clrType == typeof(decimal))
                        sqlType = "REAL";
                    else
                        sqlType = "TEXT";

                    // 旧表可能已有数据：非空列必须带默认值，新增的可空资料列保持 NULL。
                    var definition = sqlType;
                    if (!property.IsNullable)
                    {
                        if (clrType == typeof(string))
                            definition += " NOT NULL DEFAULT ''";
                        else if (clrType == typeof(bool) || clrType == typeof(int) || clrType == typeof(long))
                            definition += " NOT NULL DEFAULT 0";
                        else if (clrType == typeof(DateTime))
                            definition += " NOT NULL DEFAULT '0001-01-01 00:00:00'";
                        else if (clrType == typeof(DateTimeOffset))
                            definition += " NOT NULL DEFAULT '0001-01-01 00:00:00+00:00'";
                    }

                    await db.Database.ExecuteSqlRawAsync(
                        $"ALTER TABLE \"Users\" ADD COLUMN \"{column.Replace("\"", "\"\"")}\" {definition}");
                }
            }

            await db.Database.ExecuteSqlRawAsync(@"
CREATE TABLE IF NOT EXISTS ""RegistrationPasses"" (
    ""Id"" INTEGER NOT NULL CONSTRAINT ""PK_RegistrationPasses"" PRIMARY KEY AUTOINCREMENT,
    ""Token"" TEXT NOT NULL,
    ""Username"" TEXT NOT NULL,
    ""Email"" TEXT NOT NULL,
    ""RealName"" TEXT NULL,
    ""Tag"" TEXT NULL,
    ""AdminNote"" TEXT NULL,
    ""CreatedBy"" TEXT NOT NULL,
    ""CreatedAtUtc"" TEXT NOT NULL,
    ""ExpiresAtUtc"" TEXT NOT NULL,
    ""UsedAtUtc"" TEXT NULL,
    ""UsedByUserId"" INTEGER NULL,
    ""RevokedAtUtc"" TEXT NULL,
    ""RevokedBy"" TEXT NULL
);");
            await db.Database.ExecuteSqlRawAsync(
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_RegistrationPasses_Token\" ON \"RegistrationPasses\" (\"Token\");");

            await db.Database.ExecuteSqlRawAsync(@"
CREATE TABLE IF NOT EXISTS ""EmailVerificationStates"" (
    ""Id"" INTEGER NOT NULL CONSTRAINT ""PK_EmailVerificationStates"" PRIMARY KEY AUTOINCREMENT,
    ""Email"" TEXT NOT NULL,
    ""ResendCount"" INTEGER NOT NULL,
    ""LastSentAtUtc"" TEXT NOT NULL,
    ""UpdatedAtUtc"" TEXT NOT NULL
);");
            await db.Database.ExecuteSqlRawAsync(
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_EmailVerificationStates_Email\" ON \"EmailVerificationStates\" (\"Email\");");

            // ============================================================
            // 持久登录（“记住我”）：兼容已有本地库
            // ============================================================
            await db.Database.ExecuteSqlRawAsync(@"
CREATE TABLE IF NOT EXISTS ""UserRememberTokens"" (
    ""Id"" INTEGER NOT NULL CONSTRAINT ""PK_UserRememberTokens"" PRIMARY KEY AUTOINCREMENT,
    ""UserId"" INTEGER NOT NULL,
    ""TokenHash"" TEXT NOT NULL,
    ""ExpiresAt"" TEXT NOT NULL,
    ""CreatedAt"" TEXT NOT NULL,
    ""LastUsedAt"" TEXT NULL
);");
            await db.Database.ExecuteSqlRawAsync(
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_UserRememberTokens_TokenHash\" ON \"UserRememberTokens\" (\"TokenHash\");");
            await db.Database.ExecuteSqlRawAsync(
                "CREATE INDEX IF NOT EXISTS \"IX_UserRememberTokens_UserId\" ON \"UserRememberTokens\" (\"UserId\");");

            // ============================================================
            // 智能拍题：设置 / 个人策略 / 使用记录（兼容已有本地库）
            // ============================================================
            await db.Database.ExecuteSqlRawAsync(@"
CREATE TABLE IF NOT EXISTS ""SolverSettings"" (
    ""Id"" INTEGER NOT NULL CONSTRAINT ""PK_SolverSettings"" PRIMARY KEY,
    ""IsEnabled"" INTEGER NOT NULL,
    ""DailyLimit"" INTEGER NOT NULL,
    ""MaxQuestionsPerRequest"" INTEGER NOT NULL,
    ""MaxImageSizeMb"" INTEGER NOT NULL,
    ""MaxQuestionChars"" INTEGER NOT NULL,
    ""MaxTokensPerQuestion"" INTEGER NOT NULL,
    ""SubjectScope"" TEXT NOT NULL,
    ""GradeScope"" TEXT NOT NULL,
    ""UserNotice"" TEXT NOT NULL,
    ""AnswerRequirements"" TEXT NOT NULL,
    ""UpdatedAt"" TEXT NOT NULL,
    ""UpdatedBy"" TEXT NULL
);");

            await db.Database.ExecuteSqlRawAsync(@"
CREATE TABLE IF NOT EXISTS ""SolverUserPolicies"" (
    ""Id"" INTEGER NOT NULL CONSTRAINT ""PK_SolverUserPolicies"" PRIMARY KEY AUTOINCREMENT,
    ""UserId"" INTEGER NOT NULL,
    ""Username"" TEXT NOT NULL,
    ""DailyLimitOverride"" INTEGER NULL,
    ""IsBlocked"" INTEGER NOT NULL,
    ""Note"" TEXT NOT NULL,
    ""UpdatedAt"" TEXT NOT NULL,
    ""UpdatedBy"" TEXT NOT NULL
);");
            await db.Database.ExecuteSqlRawAsync(
                "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_SolverUserPolicies_UserId\" ON \"SolverUserPolicies\" (\"UserId\");");

            await db.Database.ExecuteSqlRawAsync(@"
CREATE TABLE IF NOT EXISTS ""SolverUsageRecords"" (
    ""Id"" INTEGER NOT NULL CONSTRAINT ""PK_SolverUsageRecords"" PRIMARY KEY AUTOINCREMENT,
    ""UserId"" INTEGER NOT NULL,
    ""Username"" TEXT NOT NULL,
    ""RequestType"" TEXT NOT NULL,
    ""Source"" TEXT NOT NULL,
    ""ImageSizeBytes"" INTEGER NOT NULL,
    ""QuestionCount"" INTEGER NOT NULL,
    ""DetectedCount"" INTEGER NOT NULL,
    ""SuccessCount"" INTEGER NOT NULL,
    ""Status"" TEXT NOT NULL,
    ""QuotaConsumed"" INTEGER NOT NULL,
    ""PromptTokens"" INTEGER NOT NULL,
    ""CompletionTokens"" INTEGER NOT NULL,
    ""DurationMs"" INTEGER NOT NULL,
    ""OcrText"" TEXT NOT NULL,
    ""ProblemsJson"" TEXT NOT NULL,
    ""ErrorMessage"" TEXT NOT NULL,
    ""CreatedAt"" TEXT NOT NULL
);");
            await db.Database.ExecuteSqlRawAsync(
                "CREATE INDEX IF NOT EXISTS \"IX_SolverUsageRecords_UserId_CreatedAt\" ON \"SolverUsageRecords\" (\"UserId\", \"CreatedAt\");");
            await db.Database.ExecuteSqlRawAsync(
                "CREATE INDEX IF NOT EXISTS \"IX_SolverUsageRecords_CreatedAt\" ON \"SolverUsageRecords\" (\"CreatedAt\");");

            var defaults = SolverSettings.CreateDefault();
            static string SqlText(string value) => "'" + value.Replace("'", "''") + "'";
            await db.Database.ExecuteSqlRawAsync($@"
INSERT OR IGNORE INTO ""SolverSettings""
    (""Id"", ""IsEnabled"", ""DailyLimit"", ""MaxQuestionsPerRequest"", ""MaxImageSizeMb"",
     ""MaxQuestionChars"", ""MaxTokensPerQuestion"", ""SubjectScope"", ""GradeScope"", ""UserNotice"",
     ""AnswerRequirements"", ""UpdatedAt"", ""UpdatedBy"")
VALUES
    (1, {(defaults.IsEnabled ? 1 : 0)}, {defaults.DailyLimit}, {defaults.MaxQuestionsPerRequest}, {defaults.MaxImageSizeMb},
     {defaults.MaxQuestionChars}, {defaults.MaxTokensPerQuestion}, {SqlText(defaults.SubjectScope)}, {SqlText(defaults.GradeScope)},
     {SqlText(defaults.UserNotice)}, {SqlText(defaults.AnswerRequirements)}, {SqlText(defaults.UpdatedAt.ToString("yyyy-MM-dd HH:mm:ss"))}, '系统');");
        }
    }
}
