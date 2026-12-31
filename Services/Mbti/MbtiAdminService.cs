using System.Globalization;
using System.Text;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    public class MbtiAdminSettingsRequest
    {
        public int WeeklyLimit { get; set; } = 1;
        public bool StandardEnabled { get; set; } = true;
        public bool FullEnabled { get; set; } = true;
        public bool AiEnabled { get; set; } = true;
        public bool FollowUpEnabled { get; set; } = true;
        public int MaxFollowUps { get; set; } = 2;
        public int AiUnlockDays { get; set; } = 7;
        public bool PublicWallEnabled { get; set; } = true;
        public bool HomeBannerEnabled { get; set; } = true;
        public string DefaultVisibility { get; set; } = "public";
        public bool AllowTitleVisibility { get; set; } = true;
        public int DataRetentionDays { get; set; } = 365;
    }

    public class MbtiAdminService
    {
        private readonly MbtiDbContext _db;
        private readonly MbtiQuestionBank _bank;
        private readonly MbtiAiClient _ai;
        private readonly MbtiLocalAuthService _localAuth;
        private readonly DataSyncService _dataSync;
        private readonly MbtiService _mbti;
        private readonly ILogger<MbtiAdminService> _logger;

        public MbtiAdminService(
            MbtiDbContext db,
            MbtiQuestionBank bank,
            MbtiAiClient ai,
            MbtiLocalAuthService localAuth,
            DataSyncService dataSync,
            MbtiService mbti,
            ILogger<MbtiAdminService> logger)
        {
            _db = db;
            _bank = bank;
            _ai = ai;
            _localAuth = localAuth;
            _dataSync = dataSync;
            _mbti = mbti;
            _logger = logger;
        }

        private sealed class KnownUser
        {
            public int Id { get; set; }
            public string Username { get; set; } = "";
            public string Email { get; set; } = "";
            public bool IsAdmin { get; set; }
            public string Source { get; set; } = "site";
        }

        private async Task<List<KnownUser>> GetKnownUsersAsync(List<MbtiSession>? sessions = null)
        {
            var map = new Dictionary<int, KnownUser>();

            try
            {
                var siteUsers = await _dataSync.GetAllUsersAsync();
                foreach (var u in siteUsers.Where(u => !u.IsDeleted))
                {
                    map[u.Id] = new KnownUser
                    {
                        Id = u.Id, Username = u.Username, Email = u.Email ?? "", IsAdmin = u.IsAdmin, Source = "site"
                    };
                }
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "读取站点用户失败，仅使用本地/测评用户");
            }

            try
            {
                foreach (var a in await _localAuth.GetAllAsync())
                {
                    // 站点用户优先；本地演示账号只在同一 ID 未被站点账号占用时补入，
                    // 避免两套账号体系自增 ID 重叠时把真实站点用户“覆盖”成 demo/admin。
                    if (!map.ContainsKey(a.Id))
                    {
                        map[a.Id] = new KnownUser
                        {
                            Id = a.Id, Username = a.Username, Email = a.Email, IsAdmin = a.IsAdmin, Source = "local-demo"
                        };
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "读取本地演示账号失败");
            }

            if (sessions != null)
            {
                foreach (var s in sessions)
                {
                    if (map.TryGetValue(s.UserId, out var existing))
                    {
                        if (string.IsNullOrWhiteSpace(existing.Username) && !string.IsNullOrWhiteSpace(s.Username))
                            existing.Username = s.Username;
                    }
                    else
                    {
                        map[s.UserId] = new KnownUser
                        {
                            Id = s.UserId, Username = s.Username, Email = "", IsAdmin = s.IsAdminBypass, Source = "assessment"
                        };
                    }
                }
            }

            return map.Values.OrderByDescending(u => u.IsAdmin).ThenBy(u => u.Id).ToList();
        }

        private static MbtiSettings CloneSettings(MbtiSettings s) => new()
        {
            Id = s.Id, WeeklyLimit = s.WeeklyLimit, StandardEnabled = s.StandardEnabled, FullEnabled = s.FullEnabled,
            AiEnabled = s.AiEnabled, FollowUpEnabled = s.FollowUpEnabled, MaxFollowUps = s.MaxFollowUps,
            AiUnlockDays = s.AiUnlockDays, PublicWallEnabled = s.PublicWallEnabled, HomeBannerEnabled = s.HomeBannerEnabled,
            DefaultVisibility = s.DefaultVisibility, AllowTitleVisibility = s.AllowTitleVisibility,
            DataRetentionDays = s.DataRetentionDays, PrivacyVersion = s.PrivacyVersion, DisclaimerVersion = s.DisclaimerVersion,
            UpdatedAtUtc = s.UpdatedAtUtc
        };

        private static object SettingsPayload(MbtiSettings s) => new
        {
            weeklyLimit = s.WeeklyLimit,
            standardEnabled = s.StandardEnabled,
            fullEnabled = s.FullEnabled,
            aiEnabled = s.AiEnabled,
            followUpEnabled = s.FollowUpEnabled,
            maxFollowUps = s.MaxFollowUps,
            aiUnlockDays = s.AiUnlockDays,
            publicWallEnabled = s.PublicWallEnabled,
            homeBannerEnabled = s.HomeBannerEnabled,
            defaultVisibility = s.DefaultVisibility,
            allowTitleVisibility = s.AllowTitleVisibility,
            dataRetentionDays = s.DataRetentionDays,
            privacyVersion = s.PrivacyVersion,
            disclaimerVersion = s.DisclaimerVersion,
            updatedAt = MbtiClock.ToIsoChina(s.UpdatedAtUtc)
        };

        // ============================================================
        // 总览
        // ============================================================

        public async Task<object> GetDashboardAsync()
        {
            await _mbti.WithdrawExpiredSessionsAsync();
            var settings = await _db.MbtiSettings.AsNoTracking().FirstOrDefaultAsync() ?? new MbtiSettings();
            var now = MbtiClock.UtcNow;
            var weekStart = MbtiClock.WeekStartUtc(now);

            var sessions = await _db.MbtiSessions.AsNoTracking().OrderByDescending(s => s.StartedAtUtc).ToListAsync();
            var logs = await _db.MbtiAiLogs.AsNoTracking().OrderByDescending(l => l.CreatedAtUtc).ToListAsync();
            var profiles = await _db.MbtiProfiles.AsNoTracking().ToListAsync();
            var awards = await _db.MbtiTitleAwards.AsNoTracking().ToListAsync();
            var quotaRows = await _db.MbtiUserQuotas.AsNoTracking().ToListAsync();
            var users = await GetKnownUsersAsync(sessions);
            var userMap = users.ToDictionary(u => u.Id, u => u.Username);
            var sessionMap = sessions.ToDictionary(s => s.Id, s => s.PublicId);
            var sessionByPublic = sessions.ToDictionary(s => s.PublicId, s => s);

            var valid = sessions.Where(s => !s.IsVoided).ToList();
            var completed = valid.Where(s => s.Status == "completed").ToList();
            var inProgress = valid.Where(s => s.Status == "in_progress").ToList();
            var terminated = valid.Where(s => s.Status == "terminated").ToList();
            var liveLogs = logs.Where(l => l.Provider == "deepseek").ToList();
            var localLogs = logs.Where(l => l.Provider != "deepseek").ToList();

            // 每日趋势（最近 14 天，按北京时间自然日）
            var todayChina = MbtiClock.ToChina(now).Date;
            var daily = new List<object>();
            for (var i = 13; i >= 0; i--)
            {
                var day = todayChina.AddDays(-i);
                var startUtc = MbtiClock.ChinaDateTimeToUtc(day);
                var endUtc = MbtiClock.ChinaDateTimeToUtc(day.AddDays(1));
                var ds = valid.Where(s => s.StartedAtUtc >= startUtc && s.StartedAtUtc < endUtc).ToList();
                var dl = liveLogs.Where(l => l.CreatedAtUtc >= startUtc && l.CreatedAtUtc < endUtc).ToList();
                daily.Add(new
                {
                    date = day.ToString("MM-dd"),
                    fullDate = day.ToString("yyyy-MM-dd"),
                    sessions = ds.Count,
                    completed = ds.Count(s => s.Status == "completed"),
                    tokens = dl.Sum(l => l.TotalTokens),
                    cost = Math.Round(dl.Sum(l => l.EstimatedCost), 6),
                    calls = dl.Count
                });
            }

            var modeDist = new[] { "standard", "full", "ai" }.Select(m => new
            {
                mode = m,
                label = MbtiCatalog.ModeShort(m),
                count = valid.Count(s => s.Mode == m),
                completed = completed.Count(s => s.Mode == m)
            }).ToList();

            // 用户维度配额与用量
            var weekUsers = new List<object>();
            foreach (var u in users)
            {
                var qr = quotaRows.FirstOrDefault(q => q.UserId == u.Id);
                var effectiveStart = weekStart;
                if (qr?.LastResetAtUtc != null && qr.LastResetAtUtc.Value > effectiveStart) effectiveStart = qr.LastResetAtUtc.Value;
                var userSessions = sessions.Where(s => s.UserId == u.Id).ToList();
                var used = u.IsAdmin ? 0 : userSessions.Count(s => s.CountsTowardQuota && !s.IsVoided && s.StartedAtUtc >= effectiveStart);
                var limit = qr?.WeeklyLimitOverride ?? settings.WeeklyLimit;
                var unlockSessions = userSessions.Where(s => s.Mode != MbtiCatalog.ModeAi && s.Status == "completed" && !s.IsVoided
                                                             && s.AiUnlockExpiresAt != null && s.AiUnlockExpiresAt > now && s.AiUnlockUsedByPublicId == null).ToList();
                var lastSession = userSessions.OrderByDescending(s => s.LastActivityAtUtc).FirstOrDefault();
                weekUsers.Add(new
                {
                    userId = u.Id,
                    username = u.Username,
                    email = u.Email,
                    isAdmin = u.IsAdmin,
                    source = u.Source,
                    weeklyLimitOverride = qr?.WeeklyLimitOverride,
                    effectiveLimit = limit,
                    used,
                    remaining = u.IsAdmin ? 999 : Math.Max(0, limit - used),
                    unlimited = u.IsAdmin,
                    isOverride = qr?.WeeklyLimitOverride != null,
                    resetAt = qr?.LastResetAtUtc == null ? null : MbtiClock.ToIsoChina(qr.LastResetAtUtc),
                    note = qr?.Note,
                    updatedBy = qr?.UpdatedBy,
                    totalSessions = userSessions.Count(s => !s.IsVoided),
                    completedSessions = userSessions.Count(s => !s.IsVoided && s.Status == "completed"),
                    terminatedSessions = userSessions.Count(s => !s.IsVoided && s.Status == "terminated"),
                    aiUnlockCount = unlockSessions.Count,
                    aiUnlockExpiresAt = unlockSessions.Count > 0 ? MbtiClock.ToIsoChina(unlockSessions.Max(s => s.AiUnlockExpiresAt)) : null,
                    lastAssessmentAt = lastSession == null ? null : MbtiClock.ToIsoChina(lastSession.LastActivityAtUtc)
                });
            }

            // 按用户汇总 AI 用量
            var aiUsageByUser = liveLogs.GroupBy(l => l.UserId).Select(g =>
            {
                var u = users.FirstOrDefault(x => x.Id == g.Key);
                var total = g.Sum(l => l.TotalTokens);
                return new
                {
                    userId = g.Key,
                    username = u?.Username ?? g.FirstOrDefault()?.SessionPublicId ?? ("用户 #" + g.Key),
                    calls = g.Count(),
                    failedCalls = g.Count(l => !l.Success),
                    promptTokens = g.Sum(l => l.PromptTokens),
                    completionTokens = g.Sum(l => l.CompletionTokens),
                    totalTokens = total,
                    cost = Math.Round(g.Sum(l => l.EstimatedCost), 6),
                    avgLatencyMs = g.Any() ? (long)g.Average(l => l.LatencyMs) : 0
                };
            }).OrderByDescending(x => x.totalTokens).ToList();

            var recentSessions = valid.Take(12).Select(s => new
            {
                publicId = s.PublicId,
                userId = s.UserId,
                username = userMap.GetValueOrDefault(s.UserId, s.Username),
                    mode = s.Mode,
                    modeLabel = MbtiCatalog.ModeShort(s.Mode),
                    status = s.Status,
                    userDeleted = s.UserDeletedAtUtc != null,
                    userDeletedAt = MbtiClock.ToIsoChina(s.UserDeletedAtUtc),
                    mbtiType = s.MbtiType,
                title = s.Title,
                validityScore = s.ValidityScore,
                validityLabel = s.ValidityLabel,
                totalTokens = s.PromptTokens + s.CompletionTokens,
                estimatedCost = s.EstimatedCost,
                engine = s.Engine,
                startedAt = MbtiClock.ToIsoChina(s.StartedAtUtc),
                completedAt = MbtiClock.ToIsoChina(s.CompletedAtUtc)
                , terminatedAt = MbtiClock.ToIsoChina(s.TerminatedAtUtc)
                , terminationCode = s.TerminationCode
                , terminationTitle = s.TerminationTitle
                , terminationReason = s.TerminationReason
            }).ToList();

            var recentLogs = logs.Take(40).Select(l => new
            {
                id = l.Id,
                sessionPublicId = l.SessionPublicId,
                username = sessionByPublic.TryGetValue(l.SessionPublicId, out var ss) ? userMap.GetValueOrDefault(ss.UserId, ss.Username) : userMap.GetValueOrDefault(l.UserId, ""),
                userId = l.UserId,
                step = l.Step,
                provider = l.Provider,
                model = l.Model,
                promptTokens = l.PromptTokens,
                completionTokens = l.CompletionTokens,
                totalTokens = l.TotalTokens,
                estimatedCost = l.EstimatedCost,
                latencyMs = l.LatencyMs,
                success = l.Success,
                error = l.Error,
                createdAt = MbtiClock.ToIsoChina(l.CreatedAtUtc)
            }).ToList();

            var aiStatus = _ai.GetStatus();
            var unlockedAi = valid.Count(s => s.Mode != MbtiCatalog.ModeAi && s.Status == "completed" && s.AiUnlockExpiresAt > now && s.AiUnlockUsedByPublicId == null);

            return new
            {
                success = true,
                generatedAt = MbtiClock.ToIsoChina(now),
                stats = new
                {
                    totalSessions = valid.Count,
                    completedSessions = completed.Count,
                    inProgress = inProgress.Count,
                    terminatedSessions = terminated.Count,
                    voidedSessions = sessions.Count(s => s.IsVoided),
                    completionRate = valid.Count > 0 ? Math.Round(completed.Count * 100.0 / valid.Count, 1) : 0,
                    avgValidity = completed.Count > 0 ? Math.Round(completed.Average(s => s.ValidityScore), 1) : 0,
                    aiModeSessions = valid.Count(s => s.Mode == MbtiCatalog.ModeAi),
                    liveCalls = liveLogs.Count,
                    failedCalls = liveLogs.Count(l => !l.Success),
                    localReportCalls = localLogs.Count,
                    promptTokens = liveLogs.Sum(l => l.PromptTokens),
                    completionTokens = liveLogs.Sum(l => l.CompletionTokens),
                    totalTokens = liveLogs.Sum(l => l.TotalTokens),
                    totalCost = Math.Round(liveLogs.Sum(l => l.EstimatedCost), 6),
                    avgLatencyMs = liveLogs.Count > 0 ? (long)liveLogs.Average(l => l.LatencyMs) : 0,
                    weeklySessions = valid.Count(s => s.StartedAtUtc >= weekStart),
                    weeklyActiveUsers = valid.Where(s => s.StartedAtUtc >= weekStart).Select(s => s.UserId).Distinct().Count(),
                    todaySessions = valid.Count(s => s.StartedAtUtc >= MbtiClock.ChinaDateTimeToUtc(todayChina)),
                    unlockedAi,
                    publicProfiles = profiles.Count(p => p.Visibility == "public"),
                    totalTitles = awards.Count,
                    totalExplorers = valid.Where(s => s.Status == "completed").Select(s => s.UserId).Distinct().Count()
                },
                daily,
                modeDistribution = modeDist,
                ai = new
                {
                    live = aiStatus.Live,
                    provider = aiStatus.Provider,
                    model = aiStatus.Model,
                    endpointHost = aiStatus.EndpointHost,
                    inputPricePerMillion = aiStatus.InputPricePerMillion,
                    outputPricePerMillion = aiStatus.OutputPricePerMillion,
                    modeLabel = aiStatus.ModeLabel,
                    timeoutSeconds = aiStatus.TimeoutSeconds,
                    reportTimeoutSeconds = aiStatus.ReportTimeoutSeconds,
                    fallbackEnabled = true,
                    fallbackLabel = "本地心象推演引擎（零 Token 消耗，自动兜底）"
                },
                settings = SettingsPayload(settings),
                users = weekUsers,
                aiUsageByUser,
                recentSessions,
                recentLogs,
                aiDurations = MbtiCatalog.AiDurations.Select(m =>
                {
                    var meta = MbtiCatalog.GetAiDurationMeta(m);
                    return new { minutes = m, label = meta.label, desc = meta.desc, questions = meta.coreMin };
                }).ToList()
            };
        }

        // ============================================================
        // 测评记录列表 / 详情
        // ============================================================

        public async Task<object> GetSessionsAsync(string? search, string? mode, string? status, int page = 1, int pageSize = 20, int? userId = null)
        {
            await _mbti.WithdrawExpiredSessionsAsync();
            var settings = await _db.MbtiSettings.AsNoTracking().FirstOrDefaultAsync() ?? new MbtiSettings();
            var sessions = await _db.MbtiSessions.AsNoTracking().OrderByDescending(s => s.StartedAtUtc).ToListAsync();
            var users = await GetKnownUsersAsync(sessions);
            var userMap = users.ToDictionary(u => u.Id, u => u.Username);

            IEnumerable<MbtiSession> q = sessions;
            if (userId.HasValue && userId.Value > 0)
                q = q.Where(s => s.UserId == userId.Value);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim();
                q = q.Where(s => (userMap.GetValueOrDefault(s.UserId, s.Username) ?? "").Contains(term, StringComparison.OrdinalIgnoreCase)
                                 || s.Username.Contains(term, StringComparison.OrdinalIgnoreCase)
                                 || s.PublicId.Contains(term, StringComparison.OrdinalIgnoreCase)
                                 || (s.MbtiType ?? "").Contains(term, StringComparison.OrdinalIgnoreCase)
                                 || (s.Title ?? "").Contains(term, StringComparison.OrdinalIgnoreCase));
            }
            if (!string.IsNullOrWhiteSpace(mode))
                q = q.Where(s => s.Mode == mode);
            if (!string.IsNullOrWhiteSpace(status))
            {
                if (status == "user_deleted") q = q.Where(s => s.UserDeletedAtUtc != null);
                else if (status == "voided") q = q.Where(s => s.IsVoided);
                else if (status == "valid") q = q.Where(s => !s.IsVoided);
                else q = q.Where(s => !s.IsVoided && s.Status == status);
            }

            var list = q.ToList();
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 1, 100);
            var total = list.Count;
            var items = list.Skip((page - 1) * pageSize).Take(pageSize).Select(s => new
            {
                publicId = s.PublicId,
                userId = s.UserId,
                username = userMap.GetValueOrDefault(s.UserId, s.Username),
                mode = s.Mode,
                modeLabel = MbtiCatalog.ModeShort(s.Mode),
                targetMinutes = s.TargetMinutes,
                status = s.Status,
                isVoided = s.IsVoided,
                voidedAt = MbtiClock.ToIsoChina(s.VoidedAtUtc),
                voidSource = s.VoidSource,
                userDeleted = s.UserDeletedAtUtc != null,
                userDeletedAt = MbtiClock.ToIsoChina(s.UserDeletedAtUtc),
                mbtiType = s.MbtiType,
                title = s.Title,
                rarity = s.TitleRarity,
                validityScore = s.ValidityScore,
                validityLabel = s.ValidityLabel,
                answered = s.CoreAnswered + s.FollowUpAnswered,
                planned = s.CoreTarget + s.FollowUpTarget,
                countsTowardQuota = s.CountsTowardQuota,
                isAdminBypass = s.IsAdminBypass,
                engine = s.Engine,
                model = s.ModelName,
                promptTokens = s.PromptTokens,
                completionTokens = s.CompletionTokens,
                totalTokens = s.PromptTokens + s.CompletionTokens,
                estimatedCost = s.EstimatedCost,
                aiCalls = s.AiCalls,
                aiLatencyMs = s.AiLatencyMs,
                startedAt = MbtiClock.ToIsoChina(s.StartedAtUtc),
                completedAt = MbtiClock.ToIsoChina(s.CompletedAtUtc),
                terminatedAt = MbtiClock.ToIsoChina(s.TerminatedAtUtc),
                terminationCode = s.TerminationCode,
                terminationTitle = s.TerminationTitle,
                terminationReason = s.TerminationReason,
                userContextSummary = MbtiUserContext.FromJson(s.UserContextJson)?.ToSummary(),
                adminNote = s.AdminNote,
                hasReport = !string.IsNullOrEmpty(s.ResultJson)
            }).ToList();

            // 管理员端「按用户查看」用的全量用户清单（含没有测评的用户，便于确认覆盖范围）。
            var sessionUsers = users.Select(u =>
            {
                var own = sessions.Where(s => s.UserId == u.Id).ToList();
                return new
                {
                    userId = u.Id,
                    username = u.Username,
                    email = u.Email,
                    isAdmin = u.IsAdmin,
                    source = u.Source,
                    count = own.Count,
                    completed = own.Count(s => !s.IsVoided && s.Status == "completed"),
                    terminated = own.Count(s => !s.IsVoided && s.Status == "terminated"),
                    lastAt = own.Count == 0 ? null : MbtiClock.ToIsoChina(own.Max(s => s.LastActivityAtUtc))
                };
            }).OrderByDescending(u => u.isAdmin).ThenBy(u => u.userId).ToList();
            var totalUsersWithSessions = sessions.Select(s => s.UserId).Distinct().Count();
            var totalDataOwners = sessionUsers.Count(u => u.count > 0);

            return new
            {
                success = true, total, page, pageSize, items,
                users = sessionUsers,
                totalUsers = sessionUsers.Count,
                usersWithSessions = totalUsersWithSessions,
                dataOwners = totalDataOwners,
                settings = new { weeklyLimit = settings.WeeklyLimit }
            };
        }

        public async Task<object> GetSessionDetailAsync(string publicId)
        {
            await _mbti.WithdrawExpiredSessionsAsync();
            var s = await _db.MbtiSessions.AsNoTracking().FirstOrDefaultAsync(x => x.PublicId == publicId);
            if (s == null) return new { success = false, message = "记录不存在" };
            var users = await GetKnownUsersAsync(new List<MbtiSession> { s });
            var u = users.FirstOrDefault(x => x.Id == s.UserId);
            var answers = await _db.MbtiAnswers.AsNoTracking().Where(a => a.SessionId == s.Id).OrderBy(a => a.Sequence).ToListAsync();
            var logs = await _db.MbtiAiLogs.AsNoTracking().Where(l => l.SessionId == s.Id).OrderBy(l => l.CreatedAtUtc).ToListAsync();
            var awards = await _db.MbtiTitleAwards.AsNoTracking().Where(t => t.SessionId == s.Id).ToListAsync();
            var profile = await _db.MbtiProfiles.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == s.UserId);
            var settings = await _db.MbtiSettings.AsNoTracking().FirstOrDefaultAsync() ?? new MbtiSettings();
            var quota = await _db.MbtiUserQuotas.AsNoTracking().FirstOrDefaultAsync(q => q.UserId == s.UserId);
            var report = MbtiJson.Deserialize<MbtiReport>(s.ResultJson);
            if (report != null && s.GeneratedAtUtc.HasValue)
            {
                // 管理后台统一使用 ISO 时间展示；用户报告页使用中文时间（构建时写入）。
                report.GeneratedAt = MbtiClock.ToIsoChina(s.GeneratedAtUtc);
            }
            var validity = MbtiJson.Deserialize<MbtiValidityReport>(s.ValidityJson);
            var unlockSessions = await _db.MbtiSessions.AsNoTracking()
                .Where(x => x.UserId == s.UserId && x.Mode != MbtiCatalog.ModeAi && x.Status == "completed" && !x.IsVoided
                            && x.AiUnlockExpiresAt != null && x.AiUnlockUsedByPublicId == null)
                .OrderByDescending(x => x.AiUnlockExpiresAt)
                .ToListAsync();

            return new
            {
                success = true,
                session = new
                {
                    publicId = s.PublicId,
                    userId = s.UserId,
                    username = u?.Username ?? s.Username,
                    email = u?.Email ?? "",
                    isAdmin = u?.IsAdmin ?? s.IsAdminBypass,
                    source = u?.Source ?? "assessment",
                    mode = s.Mode,
                    modeLabel = MbtiCatalog.ModeLabel(s.Mode),
                    status = s.Status,
                    isVoided = s.IsVoided,
                    voidedAt = MbtiClock.ToIsoChina(s.VoidedAtUtc),
                    voidSource = s.VoidSource,
                    userDeleted = s.UserDeletedAtUtc != null,
                    userDeletedAt = MbtiClock.ToIsoChina(s.UserDeletedAtUtc),
                    targetMinutes = s.TargetMinutes,
                    stage = s.Stage,
                    coreTarget = s.CoreTarget,
                    coreAnswered = s.CoreAnswered,
                    followUpTarget = s.FollowUpTarget,
                    followUpAnswered = s.FollowUpAnswered,
                    startedAt = MbtiClock.ToIsoChina(s.StartedAtUtc),
                    lastActivityAt = MbtiClock.ToIsoChina(s.LastActivityAtUtc),
                    completedAt = MbtiClock.ToIsoChina(s.CompletedAtUtc),
                    terminatedAt = MbtiClock.ToIsoChina(s.TerminatedAtUtc),
                    terminationCode = s.TerminationCode,
                    terminationTitle = s.TerminationTitle,
                    terminationReason = s.TerminationReason,
                    terminationEvidence = string.IsNullOrWhiteSpace(s.TerminationEvidenceJson) ? null : MbtiJson.Deserialize<MbtiIntegrityEvidence>(s.TerminationEvidenceJson),
                    userContextText = MbtiUserContext.FromJson(s.UserContextJson)?.ToAdminText(),
                    userContextSummary = MbtiUserContext.FromJson(s.UserContextJson)?.ToSummary(),
                    generatedAt = MbtiClock.ToIsoChina(s.GeneratedAtUtc),
                    mbtiType = s.MbtiType,
                    title = s.Title,
                    rarity = s.TitleRarity,
                    validityScore = s.ValidityScore,
                    validityLabel = s.ValidityLabel,
                    countsTowardQuota = s.CountsTowardQuota,
                    isAdminBypass = s.IsAdminBypass,
                    unlockSourceSessionId = s.UnlockSourceSessionId,
                    aiUnlockExpiresAt = s.AiUnlockExpiresAt == null ? null : MbtiClock.ToIsoChina(s.AiUnlockExpiresAt),
                    aiUnlockUsedAt = s.AiUnlockUsedAtUtc == null ? null : MbtiClock.ToIsoChina(s.AiUnlockUsedAtUtc),
                    aiUnlockUsedByPublicId = s.AiUnlockUsedByPublicId,
                    engine = s.Engine,
                    model = s.ModelName,
                    promptTokens = s.PromptTokens,
                    completionTokens = s.CompletionTokens,
                    totalTokens = s.PromptTokens + s.CompletionTokens,
                    estimatedCost = s.EstimatedCost,
                    aiCalls = s.AiCalls,
                    aiLatencyMs = s.AiLatencyMs,
                    adminNote = s.AdminNote,
                    consentVersion = s.ConsentVersion,
                    consentAt = MbtiClock.ToIsoChina(s.ConsentAtUtc),
                    baselineScores = MbtiJson.Deserialize<Dictionary<string, int>>(s.BaselineScoresJson),
                    followUpAxes = MbtiJson.Deserialize<List<string>>(s.FollowUpAxesJson)
                },
                user = new
                {
                    id = s.UserId,
                    username = u?.Username ?? s.Username,
                    email = u?.Email ?? "",
                    isAdmin = u?.IsAdmin ?? s.IsAdminBypass,
                    source = u?.Source ?? "assessment",
                    visibility = profile?.Visibility ?? settings.DefaultVisibility,
                    visibilityLabel = MbtiCatalog.VisibilityLabel(profile?.Visibility ?? settings.DefaultVisibility),
                    weeklyLimitOverride = quota?.WeeklyLimitOverride,
                    effectiveWeeklyLimit = quota?.WeeklyLimitOverride ?? settings.WeeklyLimit,
                    quotaResetAt = quota?.LastResetAtUtc == null ? null : MbtiClock.ToIsoChina(quota.LastResetAtUtc),
                    quotaNote = quota?.Note,
                    availableAiUnlocks = unlockSessions.Count,
                    nextAiUnlockExpiresAt = unlockSessions.Count > 0 ? MbtiClock.ToIsoChina(unlockSessions[0].AiUnlockExpiresAt) : null
                },
                validity,
                report,
                answers = answers.Select(a => new
                {
                    id = a.Id,
                    sequence = a.Sequence,
                    bankItemId = a.BankItemId,
                    questionType = a.QuestionType,
                    system = a.System,
                    axis = a.Axis,
                    facet = a.Facet,
                    direction = a.Direction,
                    prompt = a.Prompt,
                    value = a.Value,
                    optionText = a.OptionText,
                    isAttention = a.IsAttention,
                    expectedValue = a.ExpectedValue,
                    isFollowUp = a.IsFollowUp,
                    stage = a.Stage,
                    responseMs = a.ResponseMs,
                    clientMs = a.ClientMs,
                    weight = a.Weight,
                    flagged = a.Flagged,
                    flagReason = a.FlagReason,
                    createdAt = MbtiClock.ToIsoChina(a.CreatedAtUtc)
                }).ToList(),
                aiLogs = logs.Select(l => new
                {
                    id = l.Id,
                    step = l.Step,
                    provider = l.Provider,
                    model = l.Model,
                    promptTokens = l.PromptTokens,
                    completionTokens = l.CompletionTokens,
                    totalTokens = l.TotalTokens,
                    estimatedCost = l.EstimatedCost,
                    latencyMs = l.LatencyMs,
                    success = l.Success,
                    error = l.Error,
                    requestText = l.RequestText,
                    responseText = l.ResponseText,
                    createdAt = MbtiClock.ToIsoChina(l.CreatedAtUtc)
                }).ToList(),
                titleAwards = awards.Select(t => new { id = t.Id, title = t.Title, subtitle = t.Subtitle, rarity = t.Rarity, source = t.Source, isEquipped = t.IsEquipped, awardedAt = MbtiClock.ToIsoChina(t.AwardedAtUtc) }).ToList()
            };
        }

        // ============================================================
        // 管理与设置
        // ============================================================

        public async Task<object> UpdateSettingsAsync(MbtiAdminSettingsRequest req, string adminName)
        {
            var s = await _db.MbtiSettings.FirstOrDefaultAsync();
            if (s == null)
            {
                s = new MbtiSettings();
                _db.MbtiSettings.Add(s);
            }
            s.WeeklyLimit = Math.Clamp(req.WeeklyLimit, 0, 100);
            s.StandardEnabled = req.StandardEnabled;
            s.FullEnabled = req.FullEnabled;
            s.AiEnabled = req.AiEnabled;
            s.FollowUpEnabled = req.FollowUpEnabled;
            s.MaxFollowUps = Math.Clamp(req.MaxFollowUps, 0, 4);
            s.AiUnlockDays = Math.Clamp(req.AiUnlockDays, 1, 90);
            s.PublicWallEnabled = req.PublicWallEnabled;
            s.HomeBannerEnabled = req.HomeBannerEnabled;
            s.DefaultVisibility = req.DefaultVisibility is "public" or "members" or "private" ? req.DefaultVisibility : "public";
            s.AllowTitleVisibility = req.AllowTitleVisibility;
            s.DataRetentionDays = Math.Clamp(req.DataRetentionDays, 30, 3650);
            s.UpdatedAtUtc = MbtiClock.UtcNow;
            await _db.SaveChangesAsync();
            _logger.LogInformation("管理员 {Admin} 更新了人格星图设置", adminName);
            return new { success = true, message = "系统设置已保存并即时生效", settings = SettingsPayload(s) };
        }

        public async Task<object> SetUserQuotaAsync(int userId, int? weeklyLimit, string? note, string adminName)
        {
            if (userId <= 0) return new { success = false, message = "无效的用户" };
            if (weeklyLimit.HasValue)
                weeklyLimit = Math.Clamp(weeklyLimit.Value, 0, 1000);
            var row = await _db.MbtiUserQuotas.FirstOrDefaultAsync(q => q.UserId == userId);
            if (row == null)
            {
                row = new MbtiUserQuota { UserId = userId };
                _db.MbtiUserQuotas.Add(row);
            }
            row.WeeklyLimitOverride = weeklyLimit;
            if (note != null) row.Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim()[..Math.Min(note.Trim().Length, 200)];
            row.UpdatedBy = adminName;
            row.UpdatedAtUtc = MbtiClock.UtcNow;
            await _db.SaveChangesAsync();
            return new
            {
                success = true,
                message = weeklyLimit.HasValue ? $"已将用户 #{userId} 的每周基础测评上限设为 {weeklyLimit.Value} 次" : $"已清除用户 #{userId} 的专属配额，恢复全局默认",
                userId,
                weeklyLimitOverride = row.WeeklyLimitOverride,
                note = row.Note
            };
        }

        public async Task<object> ResetUserQuotaAsync(int userId, string adminName)
        {
            if (userId <= 0) return new { success = false, message = "无效的用户" };
            var row = await _db.MbtiUserQuotas.FirstOrDefaultAsync(q => q.UserId == userId);
            if (row == null)
            {
                row = new MbtiUserQuota { UserId = userId };
                _db.MbtiUserQuotas.Add(row);
            }
            row.LastResetAtUtc = MbtiClock.UtcNow;
            row.UpdatedBy = adminName;
            row.UpdatedAtUtc = MbtiClock.UtcNow;
            await _db.SaveChangesAsync();
            return new { success = true, message = $"已重置用户 #{userId} 的本周已用次数（当前周剩余次数按上限重新计算）", userId };
        }

        public async Task<object> SetSessionNoteAsync(string publicId, string? note)
        {
            var s = await _db.MbtiSessions.FirstOrDefaultAsync(x => x.PublicId == publicId);
            if (s == null) return new { success = false, message = "记录不存在" };
            s.AdminNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim()[..Math.Min(note.Trim().Length, 1000)];
            await _db.SaveChangesAsync();
            return new { success = true, message = "管理员备注已保存", adminNote = s.AdminNote };
        }

        public async Task<object> SetSessionVoidAsync(string publicId, bool voided, string adminName)
        {
            var s = await _db.MbtiSessions.FirstOrDefaultAsync(x => x.PublicId == publicId);
            if (s == null) return new { success = false, message = "记录不存在" };
            var now = MbtiClock.UtcNow;
            var wasVoided = s.IsVoided;
            var wasTimeout = string.Equals(s.VoidSource, "timeout", StringComparison.OrdinalIgnoreCase);
            var clockRestarted = false;
            if (voided)
            {
                if (!s.IsVoided)
                {
                    s.IsVoided = true;
                    s.VoidSource = "admin";
                    s.VoidedAtUtc = now;
                }
            }
            else if (s.IsVoided)
            {
                // 超时撤回会返还 AI 星钥；管理员恢复时应重新占用该星钥，避免同一枚星钥被重复使用。
                if (wasTimeout && s.Mode == MbtiCatalog.ModeAi && !s.IsAdminBypass)
                {
                    var baseSession = s.UnlockSourceSessionId.HasValue
                        ? await _db.MbtiSessions.FirstOrDefaultAsync(b => b.Id == s.UnlockSourceSessionId.Value && b.UserId == s.UserId)
                        : null;
                    baseSession ??= await _db.MbtiSessions.FirstOrDefaultAsync(b =>
                        b.UserId == s.UserId && b.Mode != MbtiCatalog.ModeAi && b.AiUnlockUsedByPublicId == s.PublicId);
                    if (baseSession == null || baseSession.AiUnlockExpiresAt == null || baseSession.AiUnlockExpiresAt <= now)
                        return new { success = false, message = "这场 AI 测评的星钥已过期，无法恢复；请让用户重新完成一次基础测评获得新的星钥。" };
                    if (baseSession.IsVoided)
                        return new { success = false, message = "对应的基础版记录已被撤回，星钥不可用；请先恢复基础版记录，再恢复这场 AI 测评。" };
                    if (!string.IsNullOrEmpty(baseSession.AiUnlockUsedByPublicId) && baseSession.AiUnlockUsedByPublicId != s.PublicId)
                        return new { success = false, message = "这枚 AI 星钥已被另一场 AI 测评使用，无法恢复本场；请先处理正在使用星钥的那场测评。" };
                    if (string.IsNullOrEmpty(baseSession.AiUnlockUsedByPublicId))
                    {
                        baseSession.AiUnlockUsedByPublicId = s.PublicId;
                        baseSession.AiUnlockUsedAtUtc = now;
                    }
                }
                s.IsVoided = false;
                s.VoidSource = null;
                s.VoidedAtUtc = null;
                if (s.Status == "in_progress" && now - s.StartedAtUtc >= MbtiService.SessionTimeLimit)
                {
                    // 超时撤回后管理员若选择恢复，本场已超过原时限，重新计时 1 小时，避免下一轮扫描立刻再次撤回。
                    s.StartedAtUtc = now;
                    clockRestarted = true;
                }
            }
            var awards = await _db.MbtiTitleAwards.Where(t => t.SessionId == s.Id).ToListAsync();
            var profile = await _db.MbtiProfiles.FirstOrDefaultAsync(p => p.UserId == s.UserId);
            if (voided)
            {
                foreach (var a in awards) a.IsEquipped = false;
                if (profile != null && awards.Any(a => a.Id == profile.EquippedTitleId))
                {
                    var remaining = await _db.MbtiTitleAwards.Where(t => t.UserId == s.UserId && t.Id != (profile.EquippedTitleId ?? 0)).ToListAsync();
                    var voidedSessionIds = await _db.MbtiSessions.AsNoTracking().Where(x => x.IsVoided).Select(x => x.Id).ToHashSetAsync();
                    var fallback = remaining.Where(t => t.Source == "admin" || !t.SessionId.HasValue || !voidedSessionIds.Contains(t.SessionId.Value))
                        .OrderByDescending(t => t.AwardedAtUtc).FirstOrDefault();
                    if (fallback != null)
                    {
                        fallback.IsEquipped = true;
                        profile.EquippedTitleId = fallback.Id;
                    }
                    else
                    {
                        profile.EquippedTitleId = null;
                    }
                    profile.UpdatedAtUtc = MbtiClock.UtcNow;
                }
            }
            await _db.SaveChangesAsync();
            _logger.LogInformation("管理员 {Admin} {Action} 测评记录 {PublicId}", adminName, voided ? "撤回" : "恢复", publicId);
            var message = s.Status == "terminated"
                ? (voided
                    ? "已撤回该 AI 风控终止记录；本次扣除的本周基础次数已释放，记录仍保留，可随时恢复。"
                    : "已恢复该 AI 风控终止记录；本次扣除的本周基础次数重新生效。")
                : s.Mode == MbtiCatalog.ModeAi
                    ? (voided
                        ? "已撤回该 AI 测评记录；若为超时撤回，占用的 AI 星钥已释放，记录仍保留，可随时恢复。"
                        : "已恢复该 AI 测评记录；若原为超时撤回，已重新占用对应 AI 星钥" + (clockRestarted ? "，并重新计时 1 小时" : "") + "，头衔可在用户「我的星图」中重新佩戴。")
                    : (voided
                        ? "已撤回该测评记录；对应头衔已从成员光谱隐藏，本周配额占用已释放"
                        : "已恢复该测评记录；" + (clockRestarted ? "因原时限已过，已重新计时 1 小时；" : "") + "头衔可在用户「我的星图」中重新佩戴");
            return new
            {
                success = true,
                message,
                isVoided = s.IsVoided,
                wasVoided
            };
        }

        /// <summary>管理员永久删除一场测评记录及其答案、AI 日志与关联头衔（不可恢复）。</summary>
        public async Task<object> DeleteSessionAsync(string publicId, string adminName)
        {
            var s = await _db.MbtiSessions.FirstOrDefaultAsync(x => x.PublicId == publicId);
            if (s == null) return new { success = false, message = "记录不存在" };

            var answers = await _db.MbtiAnswers.Where(a => a.SessionId == s.Id).ToListAsync();
            var logs = await _db.MbtiAiLogs.Where(l => l.SessionId == s.Id).ToListAsync();
            var awards = await _db.MbtiTitleAwards.Where(t => t.SessionId == s.Id).ToListAsync();
            var profile = await _db.MbtiProfiles.FirstOrDefaultAsync(p => p.UserId == s.UserId);

            _db.MbtiAnswers.RemoveRange(answers);
            _db.MbtiAiLogs.RemoveRange(logs);
            _db.MbtiTitleAwards.RemoveRange(awards);

            if (profile != null && awards.Any(a => a.Id == profile.EquippedTitleId))
            {
                var removedIds = awards.Select(a => a.Id).ToList();
                var remaining = await _db.MbtiTitleAwards
                    .Where(t => t.UserId == s.UserId && !removedIds.Contains(t.Id))
                    .ToListAsync();
                var fallback = remaining.Where(t => t.Source == "admin" || !t.SessionId.HasValue).OrderByDescending(t => t.AwardedAtUtc).FirstOrDefault()
                               ?? remaining.OrderByDescending(t => t.AwardedAtUtc).FirstOrDefault();
                profile.EquippedTitleId = fallback?.Id;
                if (fallback != null) fallback.IsEquipped = true;
                profile.UpdatedAtUtc = MbtiClock.UtcNow;
            }

            _db.MbtiSessions.Remove(s);
            await _db.SaveChangesAsync();
            _logger.LogInformation("管理员 {Admin} 永久删除了测评记录 {PublicId}", adminName, publicId);
            return new { success = true, message = "该测评记录及其逐题答案、AI 日志与关联头衔已永久删除，不可恢复", publicId };
        }

        public async Task<object> AwardAdminTitleAsync(int userId, string? title, string? subtitle, string? mbtiType, string? rarity, string? note, string adminName)
        {
            if (userId <= 0) return new { success = false, message = "无效的用户" };
            title = (title ?? "").Trim();
            if (title.Length < 2 || title.Length > 24) return new { success = false, message = "头衔长度需为 2–24 个字" };
            mbtiType = (mbtiType ?? "INFJ").Trim().ToUpperInvariant();
            if (!MbtiCatalog.TypeNames.ContainsKey(mbtiType)) return new { success = false, message = "请选择有效的 16 型人格代码" };
            rarity = (rarity ?? "R").Trim().ToUpperInvariant();
            if (rarity != "SSR" && rarity != "SR" && rarity != "R") return new { success = false, message = "稀有度须为 SSR / SR / R" };

            string rarityLabel = rarity switch { "SSR" => "SSR · 稀有星核", "SR" => "SR · 闪耀星核", _ => "R · 独特星核" };
            string tagline = "";
            try
            {
                var p = _bank.GetTypeProfile(mbtiType);
                tagline = p.Tagline;
            }
            catch { }

            var users = await GetKnownUsersAsync();
            var username = users.FirstOrDefault(u => u.Id == userId)?.Username ?? $"探索者 #{userId}";
            var now = MbtiClock.UtcNow;
            var adminAward = await _db.MbtiTitleAwards.FirstOrDefaultAsync(t => t.UserId == userId && t.Source == "admin");
            if (adminAward == null)
            {
                adminAward = new MbtiTitleAward { UserId = userId, Source = "admin", AwardedAtUtc = now };
                _db.MbtiTitleAwards.Add(adminAward);
            }
            adminAward.Title = title;
            adminAward.Subtitle = string.IsNullOrWhiteSpace(subtitle) ? $"{mbtiType} · 管理员授予" : subtitle.Trim()[..Math.Min(subtitle.Trim().Length, 40)];
            adminAward.MbtiType = mbtiType;
            adminAward.Rarity = rarity;
            adminAward.RarityLabel = rarityLabel;
            adminAward.Tagline = tagline;
            adminAward.Note = string.IsNullOrWhiteSpace(note) ? "由管理员授予" : note.Trim()[..Math.Min(note.Trim().Length, 200)];
            adminAward.AwardedAtUtc = now;
            adminAward.IsEquipped = true;
            await _db.SaveChangesAsync();

            var all = await _db.MbtiTitleAwards.Where(t => t.UserId == userId).ToListAsync();
            foreach (var a in all) a.IsEquipped = a.Id == adminAward.Id;
            var profile = await _db.MbtiProfiles.FirstOrDefaultAsync(p => p.UserId == userId);
            var settings = await _db.MbtiSettings.AsNoTracking().FirstOrDefaultAsync() ?? new MbtiSettings();
            if (profile == null)
            {
                profile = new MbtiProfile
                {
                    UserId = userId, Username = username, Visibility = settings.DefaultVisibility,
                    CreatedAtUtc = now, UpdatedAtUtc = now, EquippedTitleId = adminAward.Id
                };
                _db.MbtiProfiles.Add(profile);
            }
            else
            {
                profile.EquippedTitleId = adminAward.Id;
                profile.Username = username;
                profile.UpdatedAtUtc = now;
            }
            await _db.SaveChangesAsync();
            _logger.LogInformation("管理员 {Admin} 为用户 {User} 授予头衔 {Title}", adminName, username, title);
            return new { success = true, message = $"已为 {username} 授予并佩戴头衔「{title}」", titleId = adminAward.Id, username };
        }

        // ============================================================
        // CSV 导出
        // ============================================================

        private static string Csv(string? s)
        {
            s ??= "";
            if (s.Contains(',') || s.Contains('"') || s.Contains('\n') || s.Contains('\r')) return "\"" + s.Replace("\"", "\"\"") + "\"";
            return s;
        }

        public async Task<string> ExportSessionsCsvAsync()
        {
            var sessions = await _db.MbtiSessions.AsNoTracking().OrderByDescending(s => s.StartedAtUtc).ToListAsync();
            var users = (await GetKnownUsersAsync(sessions)).ToDictionary(u => u.Id, u => u.Username);
            var sb = new StringBuilder();
            sb.AppendLine("记录ID,用户ID,用户名,版本,状态,是否撤回,MBTI,头衔,稀有度,可信度分,可信度等级,开始时间(北京时间),完成时间(北京时间),AI引擎,模型,输入Tokens,输出Tokens,总Tokens,估算成本(元),AI调用次数,累计AI耗时ms,管理员备注,终止时间(北京时间),终止代码,终止判定,终止原因,是否扣除本周次数,是否消耗AI星钥,用户已删除,AI前情");
            foreach (var s in sessions)
            {
                var status = s.IsVoided ? "已撤回" : (s.Status == "completed" ? "已完成" : (s.Status == "terminated" ? "AI风控终止" : "进行中"));
                var row = new[]
                {
                    s.PublicId, s.UserId.ToString(), Csv(users.GetValueOrDefault(s.UserId, s.Username)), MbtiCatalog.ModeLabel(s.Mode), status, s.IsVoided ? "是" : "否",
                    Csv(s.MbtiType), Csv(s.Title), Csv(s.TitleRarity), s.ValidityScore.ToString(), Csv(s.ValidityLabel),
                    Csv(MbtiClock.FormatChina(s.StartedAtUtc, "yyyy-MM-dd HH:mm:ss")), Csv(MbtiClock.FormatChina(s.CompletedAtUtc, "yyyy-MM-dd HH:mm:ss")),
                    Csv(s.Engine), Csv(s.ModelName), s.PromptTokens.ToString(), s.CompletionTokens.ToString(), (s.PromptTokens + s.CompletionTokens).ToString(),
                    s.EstimatedCost.ToString("F6", CultureInfo.InvariantCulture), s.AiCalls.ToString(), s.AiLatencyMs.ToString(), Csv(s.AdminNote),
                    Csv(MbtiClock.FormatChina(s.TerminatedAtUtc, "yyyy-MM-dd HH:mm:ss")), Csv(s.TerminationCode), Csv(s.TerminationTitle), Csv(s.TerminationReason),
                    s.CountsTowardQuota ? "是" : "否", s.Mode == MbtiCatalog.ModeAi ? "是" : "否", s.UserDeletedAtUtc != null ? "是" : "否",
                    Csv(MbtiUserContext.FromJson(s.UserContextJson)?.ToAdminText() ?? "")
                };
                sb.AppendLine(string.Join(",", row));
            }
            return sb.ToString();
        }

        public async Task<string> ExportTokensCsvAsync()
        {
            var logs = await _db.MbtiAiLogs.AsNoTracking().ToListAsync();
            var sessions = await _db.MbtiSessions.AsNoTracking().ToListAsync();
            var users = (await GetKnownUsersAsync(sessions)).ToDictionary(u => u.Id, u => u.Username);
            var sb = new StringBuilder();
            sb.AppendLine("用户ID,用户名,AI调用次数,失败次数,输入Tokens,输出Tokens,总Tokens,估算成本(元),平均延迟ms,模型列表");
            foreach (var g in logs.Where(l => l.Provider == "deepseek").GroupBy(l => l.UserId))
            {
                var list = g.ToList();
                var row = new[]
                {
                    g.Key.ToString(), Csv(users.GetValueOrDefault(g.Key, "用户 #" + g.Key)), list.Count.ToString(), list.Count(l => !l.Success).ToString(),
                    list.Sum(l => l.PromptTokens).ToString(), list.Sum(l => l.CompletionTokens).ToString(), list.Sum(l => l.TotalTokens).ToString(),
                    list.Sum(l => l.EstimatedCost).ToString("F6", CultureInfo.InvariantCulture),
                    (list.Count > 0 ? (long)list.Average(l => l.LatencyMs) : 0).ToString(),
                    Csv(string.Join(" / ", list.Select(l => l.Model).Where(m => !string.IsNullOrWhiteSpace(m)).Distinct()))
                };
                sb.AppendLine(string.Join(",", row));
            }
            return sb.ToString();
        }

        public async Task<string> ExportAiLogsCsvAsync()
        {
            var logs = await _db.MbtiAiLogs.AsNoTracking().OrderByDescending(l => l.CreatedAtUtc).ToListAsync();
            var sessions = await _db.MbtiSessions.AsNoTracking().ToListAsync();
            var users = (await GetKnownUsersAsync(sessions)).ToDictionary(u => u.Id, u => u.Username);
            var sb = new StringBuilder();
            sb.AppendLine("日志ID,记录ID,用户ID,用户名,步骤,Provider,模型,输入Tokens,输出Tokens,总Tokens,估算成本(元),延迟ms,是否成功,错误信息,时间(北京时间)");
            foreach (var l in logs)
            {
                var row = new[]
                {
                    l.Id.ToString(), Csv(l.SessionPublicId), l.UserId.ToString(), Csv(users.GetValueOrDefault(l.UserId, "")), Csv(l.Step), Csv(l.Provider), Csv(l.Model),
                    l.PromptTokens.ToString(), l.CompletionTokens.ToString(), l.TotalTokens.ToString(), l.EstimatedCost.ToString("F6", CultureInfo.InvariantCulture),
                    l.LatencyMs.ToString(), l.Success ? "是" : "否", Csv(l.Error), Csv(MbtiClock.FormatChina(l.CreatedAtUtc, "yyyy-MM-dd HH:mm:ss"))
                };
                sb.AppendLine(string.Join(",", row));
            }
            return sb.ToString();
        }

        public async Task<string> ExportAnswersCsvAsync(string? publicId = null)
        {
            var sessions = await _db.MbtiSessions.AsNoTracking().ToListAsync();
            var filteredSessions = string.IsNullOrWhiteSpace(publicId) ? sessions : sessions.Where(s => s.PublicId == publicId).ToList();
            var ids = filteredSessions.Select(s => s.Id).ToList();
            var idToPublic = filteredSessions.ToDictionary(s => s.Id, s => s.PublicId);
            var idToSession = filteredSessions.ToDictionary(s => s.Id, s => s);
            var answers = await _db.MbtiAnswers.AsNoTracking().Where(a => ids.Contains(a.SessionId)).OrderBy(a => a.SessionId).ThenBy(a => a.Sequence).ToListAsync();
            var users = (await GetKnownUsersAsync(sessions)).ToDictionary(u => u.Id, u => u.Username);

            var sb = new StringBuilder();
            sb.AppendLine("记录ID,用户ID,用户名,题序,系统,维度/目标,面向,题型,题干,所选选项,分值,方向,服务端用时ms,客户端用时ms,质量权重,是否异常,异常原因,是否效度题,是否追问,作答时间(北京时间),AI前情");
            foreach (var a in answers)
            {
                var pub = idToPublic.GetValueOrDefault(a.SessionId, "");
                var row = new[]
                {
                    Csv(pub), a.UserId.ToString(), Csv(users.GetValueOrDefault(a.UserId, "")), a.Sequence.ToString(), Csv(a.System), Csv(a.Axis), Csv(a.Facet),
                    Csv(a.QuestionType), Csv(a.Prompt), Csv(a.OptionText), a.Value.ToString(), a.Direction.ToString(), a.ResponseMs.ToString(), a.ClientMs.ToString(),
                    a.Weight.ToString("0.###", CultureInfo.InvariantCulture), a.Flagged ? "是" : "否", Csv(a.FlagReason), a.IsAttention ? "是" : "否", a.IsFollowUp ? "是" : "否",
                    Csv(MbtiClock.FormatChina(a.CreatedAtUtc, "yyyy-MM-dd HH:mm:ss")),
                    Csv(idToSession.TryGetValue(a.SessionId, out var session) ? (MbtiUserContext.FromJson(session.UserContextJson)?.ToAdminText() ?? "") : "")
                };
                sb.AppendLine(string.Join(",", row));
            }
            return sb.ToString();
        }
    }
}
