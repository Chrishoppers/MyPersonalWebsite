using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    public partial class MbtiService
    {
        private readonly MbtiDbContext _db;
        private readonly MbtiQuestionBank _bank;
        private readonly MbtiScoringService _scoring;
        private readonly MbtiReportBuilder _reportBuilder;
        private readonly MbtiAiClient _ai;
        private readonly MbtiLocalAuthService _localAuth;
        private readonly DataSyncService _dataSync;
        private readonly IConfiguration _config;
        private readonly ILogger<MbtiService> _logger;
        private readonly MbtiQuestionPrefetchQueue _prefetch;

        private static readonly ConcurrentDictionary<int, SemaphoreSlim> UserGates = new();
        private static readonly ConcurrentDictionary<string, SemaphoreSlim> SessionGates = new();

        public MbtiService(
            MbtiDbContext db,
            MbtiQuestionBank bank,
            MbtiScoringService scoring,
            MbtiReportBuilder reportBuilder,
            MbtiAiClient ai,
            MbtiLocalAuthService localAuth,
            DataSyncService dataSync,
            IConfiguration config,
            ILogger<MbtiService> logger,
            MbtiQuestionPrefetchQueue prefetch)
        {
            _db = db;
            _bank = bank;
            _scoring = scoring;
            _reportBuilder = reportBuilder;
            _ai = ai;
            _localAuth = localAuth;
            _dataSync = dataSync;
            _config = config;
            _logger = logger;
            _prefetch = prefetch;
        }

        private static SemaphoreSlim GateForUser(int userId) => UserGates.GetOrAdd(userId, _ => new SemaphoreSlim(1, 1));
        private static SemaphoreSlim GateForSession(string publicId) => SessionGates.GetOrAdd(publicId, _ => new SemaphoreSlim(1, 1));

        private sealed class QuotaSnapshot
        {
            public int Limit { get; set; }
            public int Used { get; set; }
            public int Remaining { get; set; }
            public bool Unlimited { get; set; }
            public bool IsOverride { get; set; }
            public MbtiUserQuota? Row { get; set; }
            public DateTime WeekStartUtc { get; set; }
            public DateTime WeekEndUtc { get; set; }
        }

        private sealed class UnlockInfo
        {
            public MbtiSession? BaseSession { get; set; }
            public bool Available { get; set; }
            public bool IsAdminBypass { get; set; }
            public string Reason { get; set; } = string.Empty;
            public DateTime? ExpiresAtUtc { get; set; }
        }

        public async Task<MbtiSettings> GetSettingsAsync()
        {
            return await _db.MbtiSettings.AsNoTracking().OrderBy(s => s.Id).FirstOrDefaultAsync() ?? new MbtiSettings();
        }

        // ============================================================
        // 配额 / 星钥
        // ============================================================

        private async Task<QuotaSnapshot> ComputeQuotaAsync(int userId, bool isAdmin, MbtiSettings settings, DateTime nowUtc, MbtiUserQuota? row = null)
        {
            row ??= await _db.MbtiUserQuotas.AsNoTracking().FirstOrDefaultAsync(q => q.UserId == userId);
            var weekStart = MbtiClock.WeekStartUtc(nowUtc);
            var effectiveStart = weekStart;
            if (row?.LastResetAtUtc != null && row.LastResetAtUtc.Value > effectiveStart)
                effectiveStart = row.LastResetAtUtc.Value;

            var used = await _db.MbtiSessions.CountAsync(s =>
                s.UserId == userId && s.CountsTowardQuota && !s.IsVoided && s.StartedAtUtc >= effectiveStart);

            var limit = row?.WeeklyLimitOverride ?? settings.WeeklyLimit;
            return new QuotaSnapshot
            {
                Limit = limit,
                Used = isAdmin ? 0 : used,
                Remaining = isAdmin ? 999 : Math.Max(0, limit - used),
                Unlimited = isAdmin,
                IsOverride = row?.WeeklyLimitOverride != null,
                Row = row,
                WeekStartUtc = weekStart,
                WeekEndUtc = weekStart.AddDays(7)
            };
        }

        private async Task<UnlockInfo> FindUnlockAsync(int userId, bool isAdmin, MbtiSettings settings, DateTime nowUtc)
        {
            var baseSession = await _db.MbtiSessions.AsNoTracking()
                .Where(s => s.UserId == userId && s.Mode != MbtiCatalog.ModeAi && s.Status == "completed" && !s.IsVoided
                            && s.UserDeletedAtUtc == null
                            && s.AiUnlockExpiresAt != null && s.AiUnlockExpiresAt > nowUtc
                            && s.AiUnlockUsedByPublicId == null)
                .OrderByDescending(s => s.CompletedAtUtc)
                .FirstOrDefaultAsync();

            if (baseSession != null)
            {
                return new UnlockInfo
                {
                    BaseSession = baseSession,
                    Available = true,
                    IsAdminBypass = isAdmin,
                    ExpiresAtUtc = baseSession.AiUnlockExpiresAt,
                    Reason = "已完成基础测评，AI 星钥可用"
                };
            }

            if (isAdmin)
            {
                return new UnlockInfo
                {
                    Available = true,
                    IsAdminBypass = true,
                    Reason = "管理员不受解锁与配额限制"
                };
            }

            var completedAny = await _db.MbtiSessions.AsNoTracking()
                .AnyAsync(s => s.UserId == userId && s.Mode != MbtiCatalog.ModeAi && s.Status == "completed" && !s.IsVoided && s.UserDeletedAtUtc == null);
            var usedBefore = await _db.MbtiSessions.AsNoTracking()
                .AnyAsync(s => s.UserId == userId && s.Mode != MbtiCatalog.ModeAi && s.Status == "completed" && !s.IsVoided
                               && s.UserDeletedAtUtc == null
                               && s.AiUnlockUsedByPublicId != null);
            var expiredBefore = await _db.MbtiSessions.AsNoTracking()
                .AnyAsync(s => s.UserId == userId && s.Mode != MbtiCatalog.ModeAi && s.Status == "completed" && !s.IsVoided
                               && s.UserDeletedAtUtc == null
                               && s.AiUnlockExpiresAt != null && s.AiUnlockExpiresAt <= nowUtc
                               && s.AiUnlockUsedByPublicId == null);

            string reason;
            if (!completedAny) reason = "先完成标准版或完整版，即可解锁 AI 智能体";
            else if (usedBefore) reason = "本轮 AI 星钥已使用；完成下一次基础测评可获得新的星钥";
            else if (expiredBefore) reason = $"AI 星钥已过期（有效期 {settings.AiUnlockDays} 天）；完成一次新的基础测评即可再次解锁";
            else reason = "先完成标准版或完整版，即可解锁 AI 智能体";

            return new UnlockInfo { Available = false, Reason = reason };
        }

        private static int PlannedTotal(MbtiSession session)
        {
            return session.CoreTarget + (session.Stage == "followup" ? session.FollowUpTarget : 0);
        }

        private static int AnsweredCount(MbtiSession session) => session.CoreAnswered + session.FollowUpAnswered;

        private object BuildProgress(MbtiSession session, DateTime nowUtc)
        {
            var planned = Math.Max(1, PlannedTotal(session));
            var answered = AnsweredCount(session);
            var index = Math.Min(planned, answered + 1);
            var canEarly = false;
            var minEarly = 0;
            int? remainingSec = null;
            var elapsedSec = (int)Math.Max(0, (nowUtc - session.StartedAtUtc).TotalSeconds);
            if (session.Mode == MbtiCatalog.ModeAi)
            {
                var meta = MbtiCatalog.GetAiDurationMeta(session.TargetMinutes);
                minEarly = meta.minEarlyFinish;
                canEarly = answered >= minEarly;
                remainingSec = Math.Max(0, session.TargetMinutes * 60 - elapsedSec);
            }
            return new
            {
                answered,
                planned,
                index,
                percent = (int)Math.Round(answered * 100.0 / planned),
                canEarlyFinish = canEarly,
                minEarlyFinish = minEarly,
                elapsedSec,
                remainingSec
            };
        }

        // ============================================================
        // 开始 / 继续测评
        // ============================================================

        public async Task<object> StartSessionAsync(int userId, string username, bool isAdmin, string? modeRaw, int? targetMinutes, bool consent, string? userAgent = null, MbtiUserContext? userContext = null)
        {
            var gate = GateForUser(userId);
            await gate.WaitAsync();
            try
            {
                var now = MbtiClock.UtcNow;
                var settings = await GetSettingsAsync();
                var mode = (modeRaw ?? "").Trim().ToLowerInvariant();
                if (mode != MbtiCatalog.ModeStandard && mode != MbtiCatalog.ModeFull && mode != MbtiCatalog.ModeAi)
                    return new { success = false, code = "invalid_mode", message = "请选择有效的测评版本" };
                if (mode == MbtiCatalog.ModeStandard && !settings.StandardEnabled) return new { success = false, code = "disabled", message = "标准版暂时关闭，请选择其他版本或稍后再来" };
                if (mode == MbtiCatalog.ModeFull && !settings.FullEnabled) return new { success = false, code = "disabled", message = "完整版暂时关闭，请选择其他版本或稍后再来" };
                if (mode == MbtiCatalog.ModeAi && !settings.AiEnabled) return new { success = false, code = "disabled", message = "AI 智能体版本暂时关闭，请稍后再来" };
                if (!consent)
                    return new { success = false, code = "consent_required", message = "请先阅读并同意《隐私声明》与《免责声明》后再开始" };

                // 超过 1 小时未完成的进行中测评先自动撤回，释放次数/星钥后再继续开新测评。
                var autoWithdrawn = await WithdrawExpiredSessionsAsync(userId);

                // 有未完成测评时，直接续测，不重复消耗次数。
                var active = await _db.MbtiSessions
                    .Where(s => s.UserId == userId && s.Status == "in_progress" && !s.IsVoided && s.UserDeletedAtUtc == null)
                    .OrderByDescending(s => s.LastActivityAtUtc)
                    .FirstOrDefaultAsync();
                if (active != null)
                {
                    return new
                    {
                        success = true,
                        resumed = true,
                        publicId = active.PublicId,
                        mode = active.Mode,
                        modeLabel = MbtiCatalog.ModeLabel(active.Mode),
                        message = "已为你继续上次未完成的探索"
                    };
                }

                MbtiUserContext? normalizedContext = null;
                if (mode == MbtiCatalog.ModeAi)
                {
                    normalizedContext = MbtiUserContext.FromInput(userContext);
                    if (normalizedContext == null)
                    {
                        return new
                        {
                            success = false,
                            code = "context_required",
                            field = "userContext",
                            message = "请先完成「前情探索」：告诉我们你当前的生活处境，才能为你出更贴合、不尴尬的题目。"
                        };
                    }
                    if (!normalizedContext.Validate(out var contextError))
                    {
                        return new
                        {
                            success = false,
                            code = "context_required",
                            field = "userContext",
                            message = contextError
                        };
                    }
                }

                var minutes = 40;
                if (mode == MbtiCatalog.ModeAi)
                {
                    minutes = targetMinutes ?? 40;
                    if (!MbtiCatalog.AiDurations.Contains(minutes))
                        return new { success = false, code = "invalid_duration", message = "请选择 30 / 40 / 50 分钟的大致答题时间" };
                }

                MbtiSession? unlockBase = null;
                if (mode == MbtiCatalog.ModeAi)
                {
                    var unlock = await FindUnlockAsync(userId, isAdmin, settings, now);
                    if (!unlock.Available)
                        return new { success = false, code = "ai_locked", message = unlock.Reason, unlockExpired = false };
                    unlockBase = unlock.BaseSession;
                }
                else
                {
                    var quota = await ComputeQuotaAsync(userId, isAdmin, settings, now);
                    if (!quota.Unlimited && quota.Used >= quota.Limit)
                    {
                        var msg = quota.Limit <= 0
                            ? "管理员已暂停你本周的基础测评机会，请下周再来或联系管理员"
                            : $"本周基础测评机会已用完（{quota.Used}/{quota.Limit}），下周一 00:00（北京时间）重置";
                        return new
                        {
                            success = false,
                            code = "quota_exhausted",
                            message = msg,
                            quota = new { limit = quota.Limit, used = quota.Used, remaining = quota.Remaining, nextResetAt = MbtiClock.ToIsoChina(quota.WeekEndUtc) }
                        };
                    }
                }

                var plan = BuildPlan(settings, mode, minutes);
                if (plan.Count == 0)
                    return new { success = false, code = "no_questions", message = "题库尚未准备好，请稍后再试" };

                var session = new MbtiSession
                {
                    PublicId = Guid.NewGuid().ToString("N"),
                    UserId = userId,
                    Username = string.IsNullOrWhiteSpace(username) ? "探索者" : username,
                    Mode = mode,
                    Status = "in_progress",
                    Stage = "core",
                    TargetMinutes = mode == MbtiCatalog.ModeAi ? minutes : 0,
                    CoreTarget = plan.Count,
                    PlanJson = MbtiJson.Serialize(plan),
                    AskedItemsJson = "[]",
                    UserContextJson = normalizedContext?.ToJson(),
                    CountsTowardQuota = mode != MbtiCatalog.ModeAi && !isAdmin,
                    IsAdminBypass = isAdmin,
                    UnlockSourceSessionId = unlockBase?.Id,
                    Engine = "local",
                    ModelName = "心象推演引擎",
                    StartedAtUtc = now,
                    LastActivityAtUtc = now,
                    ConsentVersion = $"{settings.PrivacyVersion} / {settings.DisclaimerVersion}",
                    ConsentAtUtc = now
                };
                _db.MbtiSessions.Add(session);

                _db.MbtiConsents.Add(new MbtiConsent
                {
                    UserId = userId,
                    SessionPublicId = session.PublicId,
                    Version = $"{settings.PrivacyVersion} / {settings.DisclaimerVersion}",
                    Scope = "privacy+disclaimer",
                    Accepted = true,
                    UserAgent = string.IsNullOrWhiteSpace(userAgent) ? null : Truncate(userAgent, 400),
                    AcceptedAtUtc = now
                });

                if (mode == MbtiCatalog.ModeAi && unlockBase != null && !isAdmin)
                {
                    var trackedBase = await _db.MbtiSessions.FirstAsync(s => s.Id == unlockBase.Id);
                    trackedBase.AiUnlockUsedAtUtc = now;
                    trackedBase.AiUnlockUsedByPublicId = session.PublicId;
                }

                await _db.SaveChangesAsync(); // 取得 session.Id，AI 日志需要关联

                var answers = new List<MbtiAnswer>();
                var firstQuestion = await EnsureCurrentQuestionAsync(session, answers, settings, now, false);
                if (firstQuestion == null)
                {
                    // 极端情况：生成失败，回滚这次占用。
                    session.Status = "in_progress";
                    session.Stage = "core";
                    session.CurrentQuestionJson = null;
                    await _db.SaveChangesAsync();
                    return new { success = false, code = "question_failed", message = "出题失败，请稍后再试（本次未消耗机会）" };
                }
                await _db.SaveChangesAsync();

                return new
                {
                    success = true,
                    resumed = false,
                    autoWithdrawn = autoWithdrawn > 0,
                    publicId = session.PublicId,
                    mode = session.Mode,
                    modeLabel = MbtiCatalog.ModeLabel(session.Mode),
                    targetMinutes = session.TargetMinutes,
                    message = "星图已展开，开始探索吧"
                };
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "开始人格测评失败");
                return new { success = false, code = "server_error", message = "开始测评时出了点小问题，请稍后重试" };
            }
            finally
            {
                gate.Release();
            }
        }

        private List<MbtiPlanEntry> BuildPlan(MbtiSettings settings, string mode, int minutes)
        {
            var content = new List<MbtiPlanEntry>();
            var attentionEntries = new List<MbtiPlanEntry>();

            if (mode == MbtiCatalog.ModeStandard || mode == MbtiCatalog.ModeFull)
            {
                var isFull = mode == MbtiCatalog.ModeFull;
                foreach (var item in _bank.Core.Mbti.Where(i => isFull || i.Standard))
                {
                    content.Add(new MbtiPlanEntry
                    {
                        Type = "bank", BankItemId = item.Id, Kind = "mbti", System = "MBTI",
                        Axis = item.Axis, Direction = item.Direction, Facet = item.Facet
                    });
                }
                attentionEntries = PickAttention(isFull ? 8 : 4, fullPool: isFull);
            }
            else
            {
                content = MbtiCatalog.BuildAiContentPlan(minutes);
                foreach (var e in content) e.Type = "ai";
                attentionEntries = PickAttention(4, fullPool: true);
            }

            return ArrangeWithAttention(content, attentionEntries);
        }

        /// <summary>
        /// 从注意力校验池中抽取本场题目。保证每场至少包含：
        /// 1) 一道明确指令题（expected 为 2/3/4）—— 只有真正读题的人能选对；
        /// 2) 一道反向陈述题（expected=1）与一道正向陈述题（expected=5）—— 防止全选一端蒙混。
        /// 其余题目随机补足，且不重复。标准版只从 standard 池抽取，完整版与 AI 版从全池抽取。
        /// </summary>
        private List<MbtiPlanEntry> PickAttention(int count, bool fullPool)
        {
            var pool = _bank.Core.Attention.Where(a => fullPool || a.Standard).ToList();
            var picked = new List<MbtiAttentionItem>();
            if (count <= 0) return new List<MbtiPlanEntry>();

            var instructions = pool.Where(a => a.Expected is 2 or 3 or 4).ToList();
            if (instructions.Count > 0 && picked.Count < count)
                picked.Add(instructions[Random.Shared.Next(instructions.Count)]);

            foreach (var target in new[] { 1, 5 })
            {
                if (picked.Count >= count || picked.Any(a => a.Expected == target)) continue;
                var candidates = pool.Where(a => a.Expected == target && !picked.Contains(a)).ToList();
                if (candidates.Count > 0)
                    picked.Add(candidates[Random.Shared.Next(candidates.Count)]);
            }

            var rest = pool.Where(a => !picked.Contains(a)).OrderBy(_ => Random.Shared.Next());
            picked.AddRange(rest.Take(Math.Max(0, count - picked.Count)));
            picked = picked.OrderBy(_ => Random.Shared.Next()).ToList();

            return picked.Select(att => new MbtiPlanEntry
            {
                Type = "bank", BankItemId = att.Id, Kind = "attention", System = "VALIDITY", Direction = 1
            }).ToList();
        }

        private static List<MbtiPlanEntry> ArrangeWithAttention(List<MbtiPlanEntry> content, List<MbtiPlanEntry> attention)
        {
            var shuffled = content.OrderBy(_ => Random.Shared.Next()).ToList();
            if (attention.Count == 0) return shuffled;

            var positions = new List<int>();
            for (var i = 0; i < attention.Count; i++)
            {
                var basePos = (int)Math.Round((i + 1.0) * shuffled.Count / (attention.Count + 1.0));
                var jitter = Random.Shared.Next(-2, 3);
                var maxPos = Math.Max(2, shuffled.Count - 4);
                positions.Add(Math.Clamp(basePos + jitter, 2, maxPos));
            }
            positions.Sort();
            for (var i = 0; i < attention.Count; i++)
            {
                var idx = Math.Min(shuffled.Count, positions[i] + i);
                shuffled.Insert(idx, attention[i]);
            }
            return shuffled;
        }

        // ============================================================
        // 题目生成（标准 / 完整 / AI 智能体 / 边界追问）
        // ============================================================

        private static bool IsMbtiAxis(string? target) => target is "EI" or "SN" or "TF" or "JP";

        private static string SystemForTarget(string target)
        {
            if (IsMbtiAxis(target)) return "MBTI";
            if (target == "BIG_N") return "BIG_N";
            if (target.StartsWith("DISC_")) return "DISC";
            if (target.StartsWith("RIASEC_")) return "RIASEC";
            if (target.StartsWith("ATTACH_")) return "ATTACH";
            return "MBTI";
        }

        private static string CleanQuestionText(string? raw)
        {
            var t = (raw ?? "").Trim();
            t = Regex.Replace(t, @"\s+", " ");
            t = t.Trim('"', '\'', '“', '”', '‘', '’', '「', '」', '《', '》');
            t = Regex.Replace(t, @"^(\d+[\.、\)]|[（(]?\d+[）)])\s*", "");
            return t.Trim();
        }

        private static bool IsAcceptableQuestionText(string? text)
        {
            if (string.IsNullOrWhiteSpace(text)) return false;
            if (text.Length < 12 || text.Length > 86) return false;
            if (text.Contains('\n') || text.Contains('\r')) return false;
            if (!Regex.IsMatch(text, @"[\u4e00-\u9fff]")) return false;
            var forbidden = new[]
            {
                "MBTI", "DISC", "RIASEC", "霍兰德", "九型", "依恋型", "神经质", "大五", "维度", "得分", "评分", "问卷", "量表", "测试",
                "E/I", "I/E", "S/N", "T/F", "J/P", "外向型", "内向型", "直觉型", "实感型", "思考型", "情感型", "判断型", "知觉型",
                "焦虑型", "回避型", "作为AI", "AI 认为", "选项"
            };
            foreach (var f in forbidden)
                if (text.Contains(f, StringComparison.OrdinalIgnoreCase)) return false;
            return true;
        }

        private static string TryExtractAiQuestion(MbtiAiCallResult r)
        {
            if (!r.Success || string.IsNullOrWhiteSpace(r.Content)) return "";
            try
            {
                using var doc = JsonDocument.Parse(r.Content);
                if (doc.RootElement.ValueKind != JsonValueKind.Object) return "";
                foreach (var name in new[] { "text", "question", "statement", "content" })
                {
                    if (doc.RootElement.TryGetProperty(name, out var el) && el.ValueKind == JsonValueKind.String)
                    {
                        var cleaned = CleanQuestionText(el.GetString());
                        if (IsAcceptableQuestionText(cleaned)) return cleaned;
                    }
                }
                return "";
            }
            catch
            {
                var cleaned = CleanQuestionText(r.Content);
                return IsAcceptableQuestionText(cleaned) ? cleaned : "";
            }
        }

        private string DescribeTargetForPrompt(string target, int direction, MbtiUserContext? ctx = null)
        {
            var noWork = ctx?.AvoidWorkScenes == true;
            var noRomance = ctx?.AvoidRomanceScenes == true;
            if (IsMbtiAxis(target))
            {
                var meta = MbtiCatalog.Axes.First(a => a.Axis == target);
                var pole = direction > 0 ? $"{meta.LeftName}（{meta.LeftPole}）" : $"{meta.RightName}（{meta.RightPole}）";
                var other = direction > 0 ? $"{meta.RightName}（{meta.RightPole}）" : $"{meta.LeftName}（{meta.LeftPole}）";
                return $"测量「{meta.Label}」。这是一道方向为「同意→{pole}」的陈述：越同意越说明用户偏向{pole}，越不同意则偏向{other}。请只测这一个倾向。";
            }
            return target switch
            {
                "BIG_N" => direction > 0
                    ? "测量情绪反应性/神经质：同意表示情绪更容易波动、担忧或对压力敏感；只写一个具体情境下的真实反应。"
                    : "测量情绪稳定性：同意表示情绪较稳定、恢复较快、面对压力时更松弛；只写一个具体情境下的真实反应。",
                "DISC_D" => noWork
                    ? "测量 DISC 中的 D（掌控型）：同意表示在小组/学习任务中更直接、果断、结果导向、喜欢主导。请写一个学生熟悉的具体行为倾向（社团、小组作业、班级活动、朋友相处）。"
                    : "测量 DISC 中的 D（掌控型）：同意表示在团队/任务中更直接、果断、结果导向、喜欢主导。请写一个具体行为倾向。",
                "DISC_I" => "测量 DISC 中的 I（影响型）：同意表示更外向、热情、善于表达和感染他人、喜欢与人互动。请写一个具体行为倾向。",
                "DISC_S" => noWork
                    ? "测量 DISC 中的 S（稳健型）：同意表示更耐心、重视稳定与关系和谐、节奏平稳、不喜欢突变。请写一个校园/小组/朋友相处中的具体行为倾向。"
                    : "测量 DISC 中的 S（稳健型）：同意表示更耐心、重视稳定与关系和谐、节奏平稳、不喜欢突变。请写一个具体行为倾向。",
                "DISC_C" => noWork
                    ? "测量 DISC 中的 C（严谨型）：同意表示重视准确、规则、逻辑、细节和品质标准。请写一个学习、社团事务或小组作业中的具体行为倾向。"
                    : "测量 DISC 中的 C（严谨型）：同意表示重视准确、规则、逻辑、细节和品质标准。请写一个具体行为倾向。",
                "RIASEC_R" => "测量霍兰德 R 现实型兴趣：同意表示喜欢动手操作、工具器械、户外或看得见成果的实践。请写一个具体的兴趣偏好。",
                "RIASEC_I" => "测量霍兰德 I 研究型兴趣：同意表示喜欢分析、解谜、研究原理、探索知识。请写一个具体的兴趣偏好。",
                "RIASEC_A" => "测量霍兰德 A 艺术型兴趣：同意表示喜欢创作、审美、表达与不设限的想象。请写一个具体的兴趣偏好。",
                "RIASEC_S" => "测量霍兰德 S 社会型兴趣：同意表示喜欢倾听、帮助、教导、照护他人。请写一个具体的兴趣偏好。",
                "RIASEC_E" => "测量霍兰德 E 企业型兴趣：同意表示喜欢影响、说服、领导、推动项目或结果。请写一个具体的兴趣偏好。",
                "RIASEC_C" => "测量霍兰德 C 常规型兴趣：同意表示喜欢整理数据、遵循规则、维持秩序与稳定。请写一个具体的兴趣偏好。",
                "ATTACH_ANX" => direction > 0
                    ? (noRomance
                        ? "测量依恋焦虑：同意表示在亲近关系（值得信任的朋友、家人、室友等）中更容易担心被冷落、需要反复确认对方是否在乎自己。请写一个具体感受或反应，不要提伴侣/恋人/婚姻。"
                        : "测量依恋焦虑：同意表示在亲密关系中更容易担心被抛下、需要反复确认对方是否在乎自己。请写一个具体感受或反应。")
                    : (noRomance
                        ? "测量低依恋焦虑：同意表示在亲近关系（值得信任的朋友、家人、室友等）中较安心、不太担心被冷落或失去对方。请写一个具体感受或反应，不要提伴侣/恋人/婚姻。"
                        : "测量低依恋焦虑：同意表示在亲密关系中较安心、不太担心被抛下或失去对方。请写一个具体感受或反应。"),
                "ATTACH_AVOID" => direction > 0
                    ? (noRomance
                        ? "测量依恋回避：同意表示在亲近关系里更重视独立空间、不太愿意依赖或暴露脆弱。请写一个与朋友/家人/室友相处的具体感受或反应，不要提伴侣/恋人/婚姻。"
                        : "测量依恋回避：同意表示在关系里更重视独立空间、不太愿意依赖或暴露脆弱。请写一个具体感受或反应。")
                    : (noRomance
                        ? "测量低依恋回避：同意表示在亲近关系（朋友、家人、室友等）里能较自在地靠近、信任并表达需要。请写一个具体感受或反应，不要提伴侣/恋人/婚姻。"
                        : "测量低依恋回避：同意表示能较自在地靠近、信任并表达需要。请写一个具体感受或反应。"),
                _ => "测量一个具体、日常、可观察的人格倾向。"
            };
        }

        private string ChooseFacetHint(string target, List<MbtiAnswer> answers, string? explicitFacet, MbtiUserContext? ctx = null)
        {
            if (!string.IsNullOrWhiteSpace(explicitFacet)) return explicitFacet!;
            if (IsMbtiAxis(target))
            {
                var meta = MbtiCatalog.Axes.First(a => a.Axis == target);
                var facets = meta.FacetNames.Split('·', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();
                var used = answers.Where(a => a.Axis == target && !string.IsNullOrWhiteSpace(a.Facet)).Select(a => a.Facet!).ToHashSet();
                var available = facets.Where(f => !used.Contains(f)).ToList();
                if (available.Count == 0) available = facets;
                return available[Random.Shared.Next(available.Count)];
            }
            return target switch
            {
                "BIG_N" => "日常压力下的情绪反应",
                "DISC_D" or "DISC_I" or "DISC_S" or "DISC_C" => ctx?.AvoidWorkScenes == true
                    ? "校园、小组活动或朋友相处中的真实反应"
                    : "工作协作中的真实反应",
                "RIASEC_R" or "RIASEC_I" or "RIASEC_A" or "RIASEC_S" or "RIASEC_E" or "RIASEC_C" => "日常兴趣与投入感",
                "ATTACH_ANX" or "ATTACH_AVOID" => ctx?.AvoidRomanceScenes == true
                    ? "与亲近的朋友、家人或信任的人相处时的感受与反应"
                    : "亲密关系中的感受与反应",
                _ => "日常情境"
            };
        }

        private string BuildAdaptiveHint(string target, List<MbtiAnswer> answers)
        {
            if (!IsMbtiAxis(target)) return "请从具体、日常、可观察的场景切入；如果已有同体系题目，请更换情境角度，避免重复。";
            var axisAnswers = answers.Where(a => a.System == "MBTI" && a.Axis == target && !a.IsAttention && !a.IsFollowUp).ToList();
            if (axisAnswers.Count == 0) return "尚无该维度的作答信息。请从日常场景切入，设计一道中性、具体的陈述。";
            double sum = 0;
            foreach (var a in axisAnswers) sum += (a.Value - 3) * a.Direction;
            var meta = MbtiCatalog.Axes.First(a => a.Axis == target);
            if (Math.Abs(sum) < 0.5) return "用户在该维度上的已有回答接近中间。请设计一个更具体、更有区分度的二选一情境，让用户凭第一反应作答。";
            if (Math.Abs(sum) < 2.5) return $"用户目前略偏向「{(sum > 0 ? meta.LeftName : meta.RightName)}」，边界并不稳固。请换一个生活场景，温柔地检验这一倾向，不要直接提及维度名称或类型。";
            return $"用户目前较明显地偏向「{(sum > 0 ? meta.LeftName : meta.RightName)}」。请设计一个能在日常压力或新鲜情境中检验这一倾向的题目，保持中性，不暗示哪种更好。";
        }

        private sealed class AiQuestionAttempt
        {
            public MbtiAiCallResult Result { get; set; } = new();
            public string Text { get; set; } = string.Empty;
            public bool Ok { get; set; }
            public string? Rejection { get; set; }
            public int MaxTokens { get; set; }
        }

        /// <summary>
        /// 纯生成：只调用模型并校验题目，不读写数据库、不记日志、不碰 session。
        /// 同步出题与后台预加载共用，保证两条路径的 prompt 与校验完全一致。
        /// </summary>
        private async Task<AiQuestionAttempt> GenerateAiQuestionAttemptAsync(
            string target,
            int direction,
            string facetHint,
            List<MbtiAnswer> answers,
            bool isFollowUp,
            int? provisionalLeft = null,
            IEnumerable<string>? avoidExtra = null,
            MbtiUserContext? ctx = null)
        {
            if (!_ai.IsLiveEnabled)
            {
                return new AiQuestionAttempt
                {
                    Result = new MbtiAiCallResult { Success = false, Error = "AI 未启用" },
                    Rejection = "AI 未启用"
                };
            }

            var systemPrompt = isFollowUp
                ? "你是「心象 EIDOLON」人格测评的首席边界追问设计师。你每次只写一道中文、第一人称、5 点同意度的陈述句，用来区分用户在两端之间的细微偏好。陈述句必须为 12–86 个字符、只写一句、不要换行。要求：必须是一个具体、画面感强的单一情境，最好暗含两种反应的自然取舍；单维、无双重否定、无极端词、无社会赞许暗示；不得直接出现任何测评体系名称、维度名称、类型字母、分数或“测试/问卷/选项”等词；不得重复已有题目。只输出合法 JSON 对象 {\"text\":\"陈述句\"}，不要 markdown，不要解释。"
                : "你是「心象 EIDOLON」人格测评的首席出题师。你每次只写一道中文、第一人称、5 点同意度的单维陈述句。陈述句必须为 12–86 个字符、只写一句、不要换行。要求：具体、日常、自然、有画面感；只测一个倾向；避免双重问题、双重否定、极端词、社会赞许暗示；不得直接出现任何测评体系名称、维度名称、类型字母、分数或“测试/问卷/选项”等词；不要暗示哪种选择更好；不得与已问题目重复或只是换词。只输出合法 JSON 对象 {\"text\":\"陈述句\"}，不要 markdown，不要解释。";
            if (ctx != null)
                systemPrompt += "\n\n" + ctx.ToPromptBlock(includeNote: true) +
                    "\n以上前情只用于选择题目情境，不要改变测量目标、不要降低题目区分度，也不要在题目中评论或揭示用户身份。";

            var recent = answers.OrderByDescending(a => a.Sequence).Take(12).Select(a => "- " + Truncate(a.Prompt, 80)).ToList();
            if (avoidExtra != null)
            {
                recent.AddRange(avoidExtra.Where(p => !string.IsNullOrWhiteSpace(p)).Take(8).Select(p => "- " + Truncate(p, 80)));
            }
            var adaptive = BuildAdaptiveHint(target, answers);
            if (isFollowUp && provisionalLeft.HasValue && IsMbtiAxis(target))
            {
                var meta = MbtiCatalog.Axes.First(a => a.Axis == target);
                var left = provisionalLeft.Value;
                var lean = left >= 50 ? meta.LeftName : meta.RightName;
                adaptive = $"用户在该维度上此前接近两端之间（约 {(left >= 50 ? left : 100 - left)}% 偏向{lean}）。这是边界追问，请把两种倾向放进同一个具体场景里，用一件小事来检验真实偏好。方向：同意更偏向「{(direction > 0 ? meta.LeftName : meta.RightName)}」。";
            }

            var userPrompt =
                $"【本轮测量目标】\n{DescribeTargetForPrompt(target, direction, ctx)}\n\n" +
                (ctx != null ? ctx.ToPromptBlock(includeNote: true) + "\n" : "") +
                $"【建议面向 / 情境角度】\n{facetHint}\n\n" +
                $"【当前作答线索】\n{adaptive}\n\n" +
                $"【已问题目（务必避免重复或近似改写）】\n{(recent.Count > 0 ? string.Join("\n", recent) : "（暂无）")}\n\n" +
                (isFollowUp
                    ? "请生成一道更有区分度的边界追问。输出 JSON：{\"text\":\"……\"}"
                    : "请生成下一道题。输出 JSON：{\"text\":\"……\"}");

            // 出题 / 追问关闭思考模式（见 MbtiAiClient.disableThinking），
            // 并给足普通 JSON 输出的余量，避免 deepseek-v4-pro 的推理 token 占满旧 320 上限。
            var maxTokens = int.TryParse(_config["Mbti:AiQuestionMaxTokens"], out var mt) ? Math.Clamp(mt, 800, 2000) : 800;
            var r = await _ai.CompleteJsonAsync(systemPrompt, userPrompt, maxTokens, 0.92, disableThinking: true);
            var text = TryExtractAiQuestion(r);
            var ok = r.Success && !string.IsNullOrEmpty(text);
            var contextRejected = false;
            if (ok && !MbtiUserContext.QuestionFitsContext(text, ctx))
            {
                // 模型忽略了前情限制（例如给在校学生写了“同事/伴侣”）：不放行，调用方会回退到已适配的本地题库。
                ok = false;
                text = "";
                contextRejected = true;
            }
            string? rejection = null;
            if (!r.Success) rejection = r.Error;
            else if (!ok)
            {
                rejection = contextRejected
                    ? "题目包含不适应前情的职场/婚恋情境，回退本地题库"
                    : (r.FinishReason == "length"
                        ? $"题目被截断（finish_reason=length，max_tokens={maxTokens}）"
                        : "题目未通过出题校验，回退本地题库");
            }
            return new AiQuestionAttempt { Result = r, Text = text, Ok = ok, Rejection = ok ? null : rejection, MaxTokens = maxTokens };
        }

        private async Task<string> TryGenerateAiQuestionAsync(
            MbtiSession session,
            string target,
            int direction,
            string facetHint,
            List<MbtiAnswer> answers,
            MbtiSettings settings,
            bool isFollowUp,
            int? provisionalLeft = null,
            MbtiUserContext? ctx = null)
        {
            if (!_ai.IsLiveEnabled) return "";
            var attempt = await GenerateAiQuestionAttemptAsync(target, direction, facetHint, answers, isFollowUp, provisionalLeft, null, ctx);
            await RecordAiLogAsync(session, isFollowUp ? "followup" : "question", attempt.Result, attempt.Ok, attempt.Ok ? null : attempt.Rejection);
            return attempt.Ok ? attempt.Text : "";
        }

        private async Task RecordAiLogAsync(MbtiSession session, string step, MbtiAiCallResult r, bool success, string? error)
        {
            _db.MbtiAiLogs.Add(new MbtiAiLog
            {
                SessionId = session.Id,
                SessionPublicId = session.PublicId,
                UserId = session.UserId,
                Step = step,
                Provider = r.Provider,
                Model = string.IsNullOrWhiteSpace(r.Model) ? _ai.Model : r.Model,
                PromptTokens = r.PromptTokens,
                CompletionTokens = r.CompletionTokens,
                TotalTokens = r.TotalTokens,
                EstimatedCost = r.Cost,
                LatencyMs = r.LatencyMs,
                Success = success,
                Error = string.IsNullOrWhiteSpace(error) ? null : Truncate(error, 500),
                RequestText = string.IsNullOrWhiteSpace(r.RequestText) ? null : Truncate(r.RequestText, 7000),
                ResponseText = string.IsNullOrWhiteSpace(r.Content) ? null : Truncate(r.Content, 6000),
                CreatedAtUtc = MbtiClock.UtcNow
            });

            // 无论成功与否，实际产生的 token 与费用都如实计入（成本审计需要真实）。
            session.AiCalls += 1;
            session.AiLatencyMs += r.LatencyMs;
            session.PromptTokens += r.PromptTokens;
            session.CompletionTokens += r.CompletionTokens;
            session.EstimatedCost += r.Cost;
            if (success)
            {
                session.Engine = "deepseek";
                if (!string.IsNullOrWhiteSpace(r.Model)) session.ModelName = r.Model;
            }
            else if (string.IsNullOrWhiteSpace(session.ModelName))
            {
                session.ModelName = _ai.Model;
            }
            await Task.CompletedTask;
        }

        private void AddAsked(MbtiSession session, string itemId)
        {
            var asked = MbtiJson.Deserialize<List<string>>(session.AskedItemsJson) ?? new List<string>();
            if (!asked.Contains(itemId))
            {
                asked.Add(itemId);
                session.AskedItemsJson = MbtiJson.Serialize(asked);
            }
        }

        private async Task<MbtiQuestionInternal> CreateBankQuestionAsync(MbtiSession session, MbtiPlanEntry entry, DateTime now)
        {
            if (entry.Kind == "attention")
            {
                var att = _bank.FindAttention(entry.BankItemId ?? "") ?? throw new InvalidOperationException("效度题缺失");
                return new MbtiQuestionInternal
                {
                    Key = Guid.NewGuid().ToString("N"), BankItemId = att.Id, Source = "bank", Kind = "attention", System = "VALIDITY",
                    Prompt = att.Text, Direction = 1, IsAttention = true, Expected = att.Expected, IsFollowUp = false, Stage = "core", ServedAtUtc = now
                };
            }
            var core = _bank.FindCore(entry.BankItemId ?? "") ?? throw new InvalidOperationException("核心题缺失");
            AddAsked(session, core.Id);
            return new MbtiQuestionInternal
            {
                Key = Guid.NewGuid().ToString("N"), BankItemId = core.Id, Source = "bank", Kind = "mbti", System = "MBTI",
                Axis = core.Axis, Facet = core.Facet, Prompt = core.Text, Direction = core.Direction, IsAttention = false, IsFollowUp = false, Stage = "core", ServedAtUtc = now
            };
        }

        private MbtiQuestionInternal PickBankQuestionForTarget(MbtiSession session, string target, int preferredDirection, string facetHint, DateTime now)
        {
            var asked = (MbtiJson.Deserialize<List<string>>(session.AskedItemsJson) ?? new List<string>()).ToHashSet();
            var ctx = MbtiUserContext.FromSession(session);
            if (IsMbtiAxis(target))
            {
                var all = _bank.Core.Mbti.Where(i => i.Axis == target).ToList();
                var pool = all.Where(i => !asked.Contains(i.Id)).ToList();
                if (pool.Count == 0) pool = all;
                var preferred = pool.Where(i => i.Direction == preferredDirection).ToList();
                if (preferred.Count > 0) pool = preferred;
                var item = pool[Random.Shared.Next(pool.Count)];
                AddAsked(session, item.Id);
                return new MbtiQuestionInternal
                {
                    Key = Guid.NewGuid().ToString("N"), BankItemId = item.Id, Source = "bank", Kind = "mbti", System = "MBTI",
                    Axis = item.Axis, Facet = item.Facet, Prompt = MbtiUserContext.AdaptBankText(item.Text, ctx), Direction = item.Direction,
                    IsAttention = false, IsFollowUp = false, Stage = "core", ServedAtUtc = now
                };
            }
            var system = SystemForTarget(target);
            var allCross = _bank.Cross.Items.Where(i => i.Target == target).ToList();
            var poolCross = allCross.Where(i => !asked.Contains(i.Id)).ToList();
            if (poolCross.Count == 0) poolCross = allCross;
            var prefCross = poolCross.Where(i => i.Direction == preferredDirection).ToList();
            if (prefCross.Count > 0) poolCross = prefCross;
            var cross = poolCross[Random.Shared.Next(poolCross.Count)];
            AddAsked(session, cross.Id);
            return new MbtiQuestionInternal
            {
                Key = Guid.NewGuid().ToString("N"), BankItemId = cross.Id, Source = "bank", Kind = "cross", System = system,
                Axis = target, Facet = string.IsNullOrWhiteSpace(cross.Facet) ? facetHint : cross.Facet, Prompt = MbtiUserContext.AdaptBankText(cross.Text, ctx),
                Direction = cross.Direction, IsAttention = false, IsFollowUp = false, Stage = "core", ServedAtUtc = now
            };
        }

        private async Task<MbtiQuestionInternal> CreateAiModeQuestionAsync(MbtiSession session, MbtiPlanEntry entry, List<MbtiAnswer> answers, MbtiSettings settings, DateTime now)
        {
            var target = entry.Axis ?? entry.Target ?? "EI";
            var direction = entry.Direction;
            var system = SystemForTarget(target);
            var kind = IsMbtiAxis(target) ? "mbti" : "cross";
            var ctx = MbtiUserContext.FromSession(session);
            var facet = ChooseFacetHint(target, answers, entry.Facet, ctx);

            if (_ai.IsLiveEnabled)
            {
                var aiText = await TryGenerateAiQuestionAsync(session, target, direction, facet, answers, settings, false, null, ctx);
                if (!string.IsNullOrWhiteSpace(aiText))
                {
                    return new MbtiQuestionInternal
                    {
                        Key = Guid.NewGuid().ToString("N"), BankItemId = null, Source = "ai", Kind = kind, System = system,
                        Axis = target, Facet = facet, Prompt = aiText, Direction = direction,
                        IsAttention = false, IsFollowUp = false, Stage = "core", ServedAtUtc = now
                    };
                }
            }
            return PickBankQuestionForTarget(session, target, direction, facet, now);
        }

        private async Task<MbtiQuestionInternal> CreateQuestionForPlanEntryAsync(MbtiSession session, MbtiPlanEntry entry, List<MbtiAnswer> answers, MbtiSettings settings, DateTime now)
        {
            if (entry.Kind == "attention" || entry.Type == "bank")
                return await CreateBankQuestionAsync(session, entry, now);
            return await CreateAiModeQuestionAsync(session, entry, answers, settings, now);
        }

        private async Task<MbtiQuestionInternal> GenerateFollowUpQuestionAsync(
            MbtiSession session,
            MbtiPendingFollowUp pending,
            List<MbtiAnswer> answers,
            MbtiSettings settings,
            int baselineLeft,
            DateTime now)
        {
            var meta = MbtiCatalog.Axes.First(a => a.Axis == pending.Axis);
            var ctx = MbtiUserContext.FromSession(session);
            if (_ai.IsLiveEnabled)
            {
                var aiText = await TryGenerateAiQuestionAsync(session, pending.Axis, pending.Direction, "边界情境 · 二选一", answers, settings, true, baselineLeft, ctx);
                if (!string.IsNullOrWhiteSpace(aiText))
                {
                    return new MbtiQuestionInternal
                    {
                        Key = Guid.NewGuid().ToString("N"), BankItemId = null, Source = "ai", Kind = "followup", System = "MBTI",
                        Axis = pending.Axis, Facet = "AI 边界追问", Prompt = aiText, Direction = pending.Direction,
                        IsAttention = false, IsFollowUp = true, Stage = "followup", ServedAtUtc = now
                    };
                }
            }

            var asked = (MbtiJson.Deserialize<List<string>>(session.AskedItemsJson) ?? new List<string>()).ToHashSet();
            var all = _bank.Core.Followups.Where(f => f.Axis == pending.Axis).ToList();
            var preferred = all.Where(f => f.Direction == pending.Direction).ToList();
            var pool = preferred.Count > 0 ? preferred : all;
            var unused = pool.Where(f => !asked.Contains(f.Id)).ToList();
            if (unused.Count == 0) unused = all.Where(f => !asked.Contains(f.Id)).ToList();
            if (unused.Count == 0) unused = all;
            var item = unused[Random.Shared.Next(unused.Count)];
            AddAsked(session, item.Id);
            return new MbtiQuestionInternal
            {
                Key = Guid.NewGuid().ToString("N"), BankItemId = item.Id, Source = "bank", Kind = "followup", System = "MBTI",
                Axis = pending.Axis, Facet = "边界情境", Prompt = MbtiUserContext.AdaptBankText(item.Text, ctx), Direction = item.Direction,
                IsAttention = false, IsFollowUp = true, Stage = "followup", ServedAtUtc = now
            };
        }

        private static List<MbtiPendingFollowUp> BuildPendingFollowUps(MbtiScoreOutcome outcome, MbtiSettings settings)
        {
            var list = new List<MbtiPendingFollowUp>();
            if (!settings.FollowUpEnabled || settings.MaxFollowUps <= 0) return list;
            var axes = outcome.BorderlineAxes
                .OrderBy(a => Math.Abs(outcome.AxisLeftPercent.GetValueOrDefault(a, 50) - 50))
                .Take(Math.Clamp(settings.MaxFollowUps, 0, 4))
                .ToList();
            foreach (var axis in axes)
            {
                var left = outcome.AxisLeftPercent.GetValueOrDefault(axis, 50);
                // 用与当前倾向相反方向的题目来检验边界：若仍同意，则倾向被翻转/确认。
                list.Add(new MbtiPendingFollowUp { Axis = axis, Direction = left >= 50 ? -1 : 1, Asked = false });
            }
            return list;
        }

        /// <summary>
        /// 确保 session 拥有“当前题”。返回 null 表示核心题与（如已触发的）追问已经全部作答完成，可以生成报告。
        /// 该方法不会向客户端泄露任何分数／维度信息。
        /// </summary>
        private async Task<MbtiQuestionInternal?> EnsureCurrentQuestionAsync(
            MbtiSession session,
            List<MbtiAnswer> answers,
            MbtiSettings settings,
            DateTime now,
            bool resetTimer)
        {
            var current = MbtiJson.Deserialize<MbtiQuestionInternal>(session.CurrentQuestionJson);
            if (current != null)
            {
                if (resetTimer)
                {
                    current.ServedAtUtc = now;
                    session.CurrentQuestionJson = MbtiJson.Serialize(current);
                    session.LastActivityAtUtc = now;
                    await _db.SaveChangesAsync();
                }
                QueueAiPrefetch(session);
                return current;
            }

            if (session.Stage == "core" || session.Stage == "in_progress" || string.IsNullOrEmpty(session.Stage))
            {
                if (session.CoreAnswered < session.CoreTarget)
                {
                    var plan = MbtiJson.Deserialize<List<MbtiPlanEntry>>(session.PlanJson) ?? new List<MbtiPlanEntry>();
                    var idx = session.CoreAnswered;
                    if (idx >= plan.Count) return null;
                    MbtiQuestionInternal q;
                    var planEntry = plan[idx];
                    var ctx = MbtiUserContext.FromSession(session);
                    var cache = CleanPrefetchCache(session, plan, ctx);
                    var hit = planEntry.Type == "ai" ? cache.FirstOrDefault(c => c.PlanIndex == idx) : null;
                    if (hit != null && IsAcceptableQuestionText(hit.Prompt) && MbtiUserContext.QuestionFitsContext(hit.Prompt, ctx))
                    {
                        // 命中后台预加载：直接揭晓题目，不再等待一次模型往返。
                        cache.Remove(hit);
                        session.PrefetchedQuestionsJson = cache.Count > 0 ? MbtiJson.Serialize(cache) : null;
                        var target = planEntry.Axis ?? planEntry.Target ?? hit.Target;
                        q = new MbtiQuestionInternal
                        {
                            Key = Guid.NewGuid().ToString("N"),
                            BankItemId = null,
                            Source = "ai",
                            Kind = IsMbtiAxis(target) ? "mbti" : "cross",
                            System = SystemForTarget(target),
                            Axis = target,
                            Facet = string.IsNullOrWhiteSpace(hit.Facet) ? ChooseFacetHint(target, answers, planEntry.Facet, ctx) : hit.Facet,
                            Prompt = hit.Prompt,
                            Direction = planEntry.Direction,
                            IsAttention = false,
                            IsFollowUp = false,
                            Stage = "core",
                            ServedAtUtc = now
                        };
                    }
                    else
                    {
                        q = await CreateQuestionForPlanEntryAsync(session, planEntry, answers, settings, now);
                    }
                    session.Stage = "core";
                    session.CurrentQuestionJson = MbtiJson.Serialize(q);
                    session.LastActivityAtUtc = now;
                    await _db.SaveChangesAsync();
                    QueueAiPrefetch(session);
                    return q;
                }

                // 核心题全部答完：先在服务端内部完成初步计分，再决定是否设置边界追问（不返回客户端）。
                var outcome = _scoring.AnalyzeAndScore(answers);
                var pending = BuildPendingFollowUps(outcome, settings);
                if (pending.Count > 0)
                {
                    session.FollowUpTarget = pending.Count;
                    session.FollowUpAnswered = answers.Count(a => a.IsFollowUp);
                    session.FollowUpAxesJson = MbtiJson.Serialize(pending.Select(p => p.Axis).ToList());
                    session.BaselineScoresJson = MbtiJson.Serialize(outcome.AxisLeftPercent);
                    session.PendingFollowUpsJson = MbtiJson.Serialize(pending);
                    session.Stage = "followup";
                    session.CoreAnswered = answers.Count(a => !a.IsFollowUp);
                    session.PrefetchedQuestionsJson = null;
                    await _db.SaveChangesAsync();

                    var first = pending[0];
                    var baseline = outcome.AxisLeftPercent.GetValueOrDefault(first.Axis, 50);
                    var fq = await GenerateFollowUpQuestionAsync(session, first, answers, settings, baseline, now);
                    first.Asked = true;
                    session.PendingFollowUpsJson = MbtiJson.Serialize(pending);
                    session.CurrentQuestionJson = MbtiJson.Serialize(fq);
                    session.LastActivityAtUtc = now;
                    await _db.SaveChangesAsync();
                    return fq;
                }
                return null;
            }

            if (session.Stage == "followup")
            {
                var pending = MbtiJson.Deserialize<List<MbtiPendingFollowUp>>(session.PendingFollowUpsJson) ?? new List<MbtiPendingFollowUp>();
                var next = pending.FirstOrDefault(p => !p.Asked);
                if (next == null) return null;
                var baseline = (MbtiJson.Deserialize<Dictionary<string, int>>(session.BaselineScoresJson) ?? new Dictionary<string, int>())
                    .GetValueOrDefault(next.Axis, 50);
                var q = await GenerateFollowUpQuestionAsync(session, next, answers, settings, baseline, now);
                next.Asked = true;
                session.PendingFollowUpsJson = MbtiJson.Serialize(pending);
                session.CurrentQuestionJson = MbtiJson.Serialize(q);
                session.LastActivityAtUtc = now;
                await _db.SaveChangesAsync();
                return q;
            }

            return null;
        }

        // ============================================================
        // 获取状态 / 提交答案 / 提前生成报告
        // ============================================================

        public async Task<object> GetStateAsync(string publicId, int userId, bool isAdmin)
        {
            var gate = GateForSession(publicId);
            await gate.WaitAsync();
            try
            {
                var now = MbtiClock.UtcNow;
                var session = await _db.MbtiSessions.FirstOrDefaultAsync(s => s.PublicId == publicId);
                if (session == null) return new { success = false, code = "not_found", message = "未找到这场探索" };
                if (session.UserId != userId && !isAdmin) return new { success = false, code = "forbidden", message = "无权访问这场探索" };
                if (session.UserDeletedAtUtc != null)
                    return new { success = false, code = "deleted", message = "你已删除这场测评的数据，原记录不可恢复。", redirectUrl = "/Mbti?deleted=1" };

                var withdrawal = await BuildWithdrawalResponseIfNeededAsync(session, now);
                if (withdrawal != null) return withdrawal;

                if (session.Status == "terminated")
                    return await BuildTerminatedResponseAsync(session, now);

                if (session.Status == "completed")
                    return new { success = true, done = true, publicId = session.PublicId, reportUrl = $"/Mbti/Report/{session.PublicId}" };

                var settings = await GetSettingsAsync();
                var answers = await _db.MbtiAnswers.Where(a => a.SessionId == session.Id).OrderBy(a => a.Sequence).ToListAsync();
                var current = await EnsureCurrentQuestionAsync(session, answers, settings, now, true);
                if (current == null)
                {
                    var report = await FinalizeSessionAsync(session, answers, settings, now);
                    return new { success = true, done = true, publicId = session.PublicId, reportUrl = $"/Mbti/Report/{session.PublicId}", reportSummary = new { mbtiType = report.Mbti.Type, title = report.Mbti.Title } };
                }

                var progress = BuildProgress(session, now);
                return new
                {
                    success = true,
                    done = false,
                    session = new
                    {
                        publicId = session.PublicId,
                        mode = session.Mode,
                        modeLabel = MbtiCatalog.ModeLabel(session.Mode),
                        targetMinutes = session.TargetMinutes,
                        isAdmin = isAdmin
                    },
                    question = ToPublicQuestion(session, current),
                    progress,
                    resumed = true
                };
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "获取测评状态失败 {PublicId}", publicId);
                return new { success = false, code = "server_error", message = "加载题目失败，请刷新重试" };
            }
            finally
            {
                gate.Release();
            }
        }

        private static MbtiPublicQuestion ToPublicQuestion(MbtiSession session, MbtiQuestionInternal q)
        {
            var planned = Math.Max(1, PlannedTotal(session));
            var answered = AnsweredCount(session);
            return new MbtiPublicQuestion
            {
                Id = q.Key,
                Text = q.Prompt,
                Index = Math.Min(planned, answered + 1),
                PlannedTotal = planned,
                IsFollowUp = q.IsFollowUp,
                Stage = q.Stage,
                Hint = q.IsFollowUp
                    ? "AI 想更懂你一点 · 凭第一感觉作答即可"
                    : (session.Mode == MbtiCatalog.ModeAi ? "AI 正根据你的回答实时出题 · 跟随第一感觉" : "请跟随第一感觉，选择最贴近你的程度")
            };
        }

        public async Task<object> SubmitAnswerAsync(string publicId, int userId, bool isAdmin, string? questionId, int? value, int? clientMs)
        {
            if (string.IsNullOrWhiteSpace(questionId) || !value.HasValue || value.Value < 1 || value.Value > 5)
                return new { success = false, code = "invalid_answer", message = "请选择一个有效选项（1–5）" };

            var gate = GateForSession(publicId);
            await gate.WaitAsync();
            try
            {
                var now = MbtiClock.UtcNow;
                var session = await _db.MbtiSessions.FirstOrDefaultAsync(s => s.PublicId == publicId);
                if (session == null) return new { success = false, code = "not_found", message = "未找到这场探索" };
                if (session.UserId != userId && !isAdmin) return new { success = false, code = "forbidden", message = "无权操作这场探索" };
                if (session.UserDeletedAtUtc != null)
                    return new { success = false, code = "deleted", message = "你已删除这场测评的数据，原记录不可恢复。", redirectUrl = "/Mbti?deleted=1" };
                var withdrawal = await BuildWithdrawalResponseIfNeededAsync(session, now);
                if (withdrawal != null) return withdrawal;
                if (session.Status == "terminated")
                    return await BuildTerminatedResponseAsync(session, now);
                if (session.Status == "completed")
                    return new { success = true, done = true, publicId = session.PublicId, reportUrl = $"/Mbti/Report/{session.PublicId}" };

                var settings = await GetSettingsAsync();
                var answers = await _db.MbtiAnswers.Where(a => a.SessionId == session.Id).OrderBy(a => a.Sequence).ToListAsync();
                var current = MbtiJson.Deserialize<MbtiQuestionInternal>(session.CurrentQuestionJson);
                if (current == null || current.Key != questionId)
                    return new { success = false, code = "stale_question", message = "题目已更新，请重新加载当前题目" };

                var serverMs = (int)Math.Clamp((now - current.ServedAtUtc).TotalMilliseconds, 0, 3_600_000);
                var safeClientMs = Math.Clamp(clientMs ?? 0, 0, 3_600_000);
                var v = value.Value;

                var answer = new MbtiAnswer
                {
                    SessionId = session.Id,
                    UserId = session.UserId,
                    Sequence = answers.Count + 1,
                    QuestionKey = current.Key,
                    BankItemId = current.BankItemId,
                    QuestionType = current.Kind,
                    System = current.System,
                    Axis = current.Axis,
                    Facet = current.Facet,
                    Direction = current.Direction,
                    Prompt = current.Prompt,
                    Value = v,
                    OptionText = MbtiCatalog.LikertLabels[v],
                    IsAttention = current.IsAttention,
                    ExpectedValue = current.Expected,
                    IsFollowUp = current.IsFollowUp,
                    Stage = current.Stage,
                    ResponseMs = serverMs,
                    ClientMs = safeClientMs,
                    Weight = 1.0m,
                    CreatedAtUtc = now
                };
                _db.MbtiAnswers.Add(answer);
                answers.Add(answer);

                session.CurrentQuestionJson = null;
                session.CoreAnswered = answers.Count(a => !a.IsFollowUp);
                session.FollowUpAnswered = answers.Count(a => a.IsFollowUp);
                session.LastActivityAtUtc = now;
                await _db.SaveChangesAsync();

                // AI 行为风控：仅非管理员；命中后立即终止，不生成下一题/报告，不授予头衔或星钥。
                if (!isAdmin && !session.IsAdminBypass)
                {
                    var verdict = await EvaluateIntegrityAsync(session, answers, now);
                    if (verdict != null)
                        return await TerminateForIntegrityAsync(session, answers, verdict, now);
                }

                var next = await EnsureCurrentQuestionAsync(session, answers, settings, now, false);
                if (next == null)
                {
                    var report = await FinalizeSessionAsync(session, answers, settings, now);
                    return new
                    {
                        success = true,
                        done = true,
                        publicId = session.PublicId,
                        reportUrl = $"/Mbti/Report/{session.PublicId}",
                        reportSummary = new { mbtiType = report.Mbti.Type, title = report.Mbti.Title, engine = report.Engine }
                    };
                }

                await _db.SaveChangesAsync();
                return new
                {
                    success = true,
                    done = false,
                    question = ToPublicQuestion(session, next),
                    progress = BuildProgress(session, now),
                    acknowledged = true
                };
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "提交答案失败 {PublicId}", publicId);
                return new { success = false, code = "server_error", message = "提交答案时出了点问题，请刷新后重试" };
            }
            finally
            {
                gate.Release();
            }
        }

        public async Task<object> FinishEarlyAsync(string publicId, int userId, bool isAdmin)
        {
            var gate = GateForSession(publicId);
            await gate.WaitAsync();
            try
            {
                var now = MbtiClock.UtcNow;
                var session = await _db.MbtiSessions.FirstOrDefaultAsync(s => s.PublicId == publicId);
                if (session == null) return new { success = false, code = "not_found", message = "未找到这场探索" };
                if (session.UserId != userId && !isAdmin) return new { success = false, code = "forbidden", message = "无权操作这场探索" };
                if (session.UserDeletedAtUtc != null)
                    return new { success = false, code = "deleted", message = "你已删除这场测评的数据，原记录不可恢复。", redirectUrl = "/Mbti?deleted=1" };
                var withdrawal = await BuildWithdrawalResponseIfNeededAsync(session, now);
                if (withdrawal != null) return withdrawal;
                if (session.Status == "terminated")
                    return await BuildTerminatedResponseAsync(session, now);
                if (session.Status == "completed")
                    return new { success = true, done = true, publicId = session.PublicId, reportUrl = $"/Mbti/Report/{session.PublicId}" };
                if (session.Mode != MbtiCatalog.ModeAi)
                    return new { success = false, code = "not_allowed", message = "标准版与完整版需要完成全部题目后才能生成报告" };

                var settings = await GetSettingsAsync();
                var answers = await _db.MbtiAnswers.Where(a => a.SessionId == session.Id).OrderBy(a => a.Sequence).ToListAsync();
                var meta = MbtiCatalog.GetAiDurationMeta(session.TargetMinutes);
                if (answers.Count < meta.minEarlyFinish && session.CoreAnswered < session.CoreTarget)
                    return new { success = false, code = "too_early", message = $"再完成 {meta.minEarlyFinish - answers.Count} 题即可生成报告，让星图更清晰一点" };

                session.CurrentQuestionJson = null;
                session.Stage = "done";
                session.PendingFollowUpsJson = "[]";
                session.LastActivityAtUtc = now;
                await _db.SaveChangesAsync();

                var report = await FinalizeSessionAsync(session, answers, settings, now);
                return new
                {
                    success = true,
                    done = true,
                    publicId = session.PublicId,
                    reportUrl = $"/Mbti/Report/{session.PublicId}",
                    reportSummary = new { mbtiType = report.Mbti.Type, title = report.Mbti.Title, engine = report.Engine }
                };
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "提前生成报告失败 {PublicId}", publicId);
                return new { success = false, code = "server_error", message = "生成报告时出了点问题，请稍后重试" };
            }
            finally
            {
                gate.Release();
            }
        }

        // ============================================================
        // 生成报告（本地引擎 + 可选实时 AI 润色）
        // ============================================================

        private List<MbtiFollowUpNote> BuildFollowUpNotes(MbtiSession session, MbtiScoreOutcome outcome, List<MbtiAnswer> answers)
        {
            var notes = new List<MbtiFollowUpNote>();
            var askedAxes = MbtiJson.Deserialize<List<string>>(session.FollowUpAxesJson) ?? new List<string>();
            var baseline = MbtiJson.Deserialize<Dictionary<string, int>>(session.BaselineScoresJson) ?? new Dictionary<string, int>();
            foreach (var axis in askedAxes)
            {
                var followAnswers = answers.Where(a => a.IsFollowUp && a.Axis == axis).ToList();
                if (followAnswers.Count == 0) continue;
                var meta = MbtiCatalog.Axes.FirstOrDefault(a => a.Axis == axis);
                if (meta == null) continue;
                var initial = baseline.GetValueOrDefault(axis, 50);
                var final = outcome.AxisLeftPercent.GetValueOrDefault(axis, 50);
                var initialPref = initial >= 50 ? meta.LeftName : meta.RightName;
                var finalPref = final >= 50 ? meta.LeftName : meta.RightName;
                var stillBorderline = Math.Abs(final - 50) <= 6.0;
                string text;
                if (stillBorderline)
                {
                    text = $"在「{meta.Label}」上，你最初的作答接近两端之间（约 {initial}% 偏向{initialPref}）。AI 追加了 {followAnswers.Count} 道情境追问后，最终约 {Math.Max(final, 100 - final)}% 偏向{finalPref}，仍处于流动区间。系统保留更接近的一侧作为当前偏好，并把它看作一种可以随情境调用的弹性能力。";
                }
                else
                {
                    text = $"在「{meta.Label}」上，你最初的作答接近两端之间（约 {initial}% 偏向{initialPref}）。AI 追加了 {followAnswers.Count} 道情境追问后，结果调整为约 {Math.Max(final, 100 - final)}% 偏向{finalPref}，偏好方向更加清晰。";
                }
                notes.Add(new MbtiFollowUpNote { Axis = axis, Label = meta.Label, Text = text });
            }
            return notes;
        }

        private async Task<MbtiReport> FinalizeSessionAsync(MbtiSession session, List<MbtiAnswer> answers, MbtiSettings settings, DateTime now)
        {
            var outcome = _scoring.AnalyzeAndScore(answers);
            var notes = BuildFollowUpNotes(session, outcome, answers);
            var profile = _bank.GetTypeProfile(outcome.MbtiType);
            var report = _reportBuilder.Build(session, outcome, answers, notes, profile, session.Mode == MbtiCatalog.ModeAi);
            var context = MbtiUserContext.FromSession(session);
            if (context != null) report.UserContextSummary = context.ToSummary();

            session.CoreAnswered = answers.Count(a => !a.IsFollowUp);
            session.FollowUpAnswered = answers.Count(a => a.IsFollowUp);
            session.ValidityScore = outcome.Validity.Score;
            session.ValidityLabel = outcome.Validity.Label;
            session.ValidityJson = MbtiJson.Serialize(outcome.Validity);
            session.MbtiType = outcome.MbtiType;
            session.Title = profile.Title;
            session.TitleRarity = profile.Rarity;
            session.GeneratedAtUtc = now;
            session.LastActivityAtUtc = now;

            // ---------- AI 解读增强（本地引擎永远保底） ----------
            var reportEnhanced = false;
            if (_ai.IsLiveEnabled)
            {
                try
                {
                    reportEnhanced = await TryEnhanceReportWithAiAsync(session, report, outcome, settings);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "AI 解读增强异常，保留本地推演报告");
                }
            }
            else
            {
                var sw = Stopwatch.StartNew();
                _db.MbtiAiLogs.Add(new MbtiAiLog
                {
                    SessionId = session.Id,
                    SessionPublicId = session.PublicId,
                    UserId = session.UserId,
                    Step = "report",
                    Provider = "local",
                    Model = "心象推演引擎",
                    PromptTokens = 0,
                    CompletionTokens = 0,
                    TotalTokens = 0,
                    EstimatedCost = 0,
                    LatencyMs = sw.ElapsedMilliseconds,
                    Success = true,
                    RequestText = null,
                    ResponseText = Truncate(report.Summary, 2000),
                    CreatedAtUtc = now
                });
            }

            report.Engine = session.Engine;
            report.EngineLabel = session.Engine == "deepseek"
                ? (reportEnhanced ? "DeepSeek 深度共创" : "DeepSeek 出题 + 心象推演解读")
                : (session.Mode == MbtiCatalog.ModeAi ? "心象推演引擎 · 本地智能体" : "心象推演引擎");

            // ---------- 头衔授予与佩戴 ----------
            var existing = await _db.MbtiTitleAwards.FirstOrDefaultAsync(t => t.UserId == session.UserId && t.SessionId == session.Id);
            if (existing == null)
            {
                existing = new MbtiTitleAward
                {
                    UserId = session.UserId,
                    SessionId = session.Id,
                    AwardedAtUtc = now,
                    Source = "earned"
                };
                _db.MbtiTitleAwards.Add(existing);
            }
            existing.Title = profile.Title;
            existing.Subtitle = session.Mode == MbtiCatalog.ModeAi ? $"{outcome.MbtiType} · 全维探索者" : $"{outcome.MbtiType} · 星图旅人";
            existing.MbtiType = outcome.MbtiType;
            existing.Rarity = profile.Rarity;
            existing.RarityLabel = report.Mbti.RarityLabel;
            existing.Tagline = profile.Tagline;
            existing.IsEquipped = true;
            await _db.SaveChangesAsync();

            var allAwards = await _db.MbtiTitleAwards.Where(t => t.UserId == session.UserId).ToListAsync();
            foreach (var a in allAwards) a.IsEquipped = a.Id == existing.Id;

            var userProfile = await _db.MbtiProfiles.FirstOrDefaultAsync(p => p.UserId == session.UserId);
            if (userProfile == null)
            {
                userProfile = new MbtiProfile
                {
                    UserId = session.UserId,
                    Username = session.Username,
                    EquippedTitleId = existing.Id,
                    Visibility = string.IsNullOrWhiteSpace(settings.DefaultVisibility) ? "public" : settings.DefaultVisibility,
                    CreatedAtUtc = now,
                    UpdatedAtUtc = now
                };
                _db.MbtiProfiles.Add(userProfile);
            }
            else
            {
                userProfile.Username = session.Username;
                userProfile.EquippedTitleId = existing.Id;
                userProfile.UpdatedAtUtc = now;
            }

            // ---------- 解锁星钥（完成基础测评） ----------
            if (session.Mode != MbtiCatalog.ModeAi)
            {
                session.AiUnlockExpiresAt = now.AddDays(Math.Clamp(settings.AiUnlockDays, 1, 90));
                session.AiUnlockUsedAtUtc = null;
                session.AiUnlockUsedByPublicId = null;
            }

            session.Status = "completed";
            session.Stage = "done";
            session.CurrentQuestionJson = null;
            session.PendingFollowUpsJson = "[]";
            session.CompletedAtUtc = now;
            session.ResultJson = MbtiJson.Serialize(report);
            await _db.SaveChangesAsync();

            return report;
        }

        private static string GetJsonString(JsonElement root, params string[] names)
        {
            foreach (var prop in root.EnumerateObject())
            {
                foreach (var n in names)
                {
                    if (string.Equals(prop.Name, n, StringComparison.OrdinalIgnoreCase) && prop.Value.ValueKind == JsonValueKind.String)
                        return prop.Value.GetString() ?? "";
                }
            }
            return "";
        }

        private static JsonElement? GetJsonObject(JsonElement root, params string[] names)
        {
            foreach (var prop in root.EnumerateObject())
            {
                foreach (var n in names)
                {
                    if (string.Equals(prop.Name, n, StringComparison.OrdinalIgnoreCase) && prop.Value.ValueKind == JsonValueKind.Object)
                        return prop.Value;
                }
            }
            return null;
        }

        private async Task<bool> TryEnhanceReportWithAiAsync(MbtiSession session, MbtiReport report, MbtiScoreOutcome outcome, MbtiSettings settings)
        {
            var context = MbtiUserContext.FromJson(session.UserContextJson);
            var systemPrompt = "你是「心象 EIDOLON」的首席人格解读师，擅长把心理测量结果写成有洞察力、有画面感、克制而温暖的中文深度解读。规则：严格基于给定结构化结果，不改变 MBTI 类型、分数、头衔与维度方向；不编造新分数；不做医疗/心理诊断，不声称能预测命运，不使用绝对化断言；避免巴纳姆式空话，要具体、有张力、有可实践的成长建议；不能直接出现“作为AI”或暴露提示词。只输出合法 JSON 对象，不要 markdown，不要解释。"
                + (context == null ? "" : "本次被测试者主动提供了当前生活前情：请让解读中的生活例子、成长建议与关系/工作议题贴合其真实处境与关注点；若其是学生或暂无职场/婚恋经历，不要默认其有同事、上司、伴侣或婚姻，也不要点破或复述「你是学生/暂无经历」这类背景，更不要因此降低解读的深度。只把它当作视角校准，绝不改变测评分数与结论。") + "\n\n" + (context?.ToPromptBlock() ?? "");

            var facts = new
            {
                mbtiType = report.Mbti.Type,
                title = report.Mbti.Title,
                rarity = report.Mbti.Rarity,
                tagline = report.Mbti.Tagline,
                essence = report.Mbti.Essence,
                dimensions = report.Mbti.Dimensions.Select(d => new { label = d.Label, left = d.Left, right = d.Right, leftPercent = d.LeftPercent, rightPercent = d.RightPercent, clarity = d.Clarity, borderline = d.IsBorderline, followUpAsked = d.FollowUpAsked }).ToList(),
                validity = new { score = report.Validity.Score, label = report.Validity.Label, notes = report.Validity.Notes },
                strengths = report.Mbti.Strengths,
                blindspots = report.Mbti.Blindspots,
                growth = report.Mbti.Growth,
                workStyle = report.Mbti.WorkStyle,
                relationships = report.Mbti.Relationships,
                followUps = report.FollowUpNotes.Select(n => new { label = n.Label, text = n.Text }).ToList(),
                userContext = context?.ToReportFacts(),
                systems = report.Systems == null ? null : new
                {
                    bigFive = report.Systems.BigFive?.Traits.Select(t => new { label = t.Label, value = t.Value }).ToList(),
                    disc = report.Systems.Disc?.Styles.Select(s => new { label = s.Label, value = s.Value }).ToList(),
                    discCode = report.Systems.Disc?.Code,
                    enneagram = report.Systems.Enneagram?.Top.Select(e => new { code = e.Code, name = e.Name, wing = e.Wing, score = e.Score }).ToList(),
                    holland = report.Systems.Holland?.Types.Select(h => new { label = h.Label, value = h.Value }).ToList(),
                    hollandCode = report.Systems.Holland?.Code,
                    attachment = report.Systems.Attachment == null ? null : new { style = report.Systems.Attachment.Style, anxiety = report.Systems.Attachment.Anxiety, avoidance = report.Systems.Attachment.Avoidance }
                }
            };

            var schema = "{\n  \"headline\": \"12–24个汉字的报告主标题（有画面感，不浮夸）\",\n  \"summary\": \"80–150个汉字的总体画像，直接点出核心张力\",\n  \"portrait\": \"180–300个汉字的深度人物侧写，第二人称，有具体生活画面\",\n  \"chapters\": [\n    {\"icon\":\"🌌\",\"title\":\"4–8字标题\",\"content\":\"110–180字\"},\n    {\"icon\":\"⚡\",\"title\":\"4–8字标题\",\"content\":\"110–180字\"},\n    {\"icon\":\"🌑\",\"title\":\"4–8字标题\",\"content\":\"110–180字\"},\n    {\"icon\":\"🌱\",\"title\":\"4–8字标题\",\"content\":\"110–180字\"}\n  ],\n  \"systemInsights\": {\"bigFive\":\"50–110字\",\"disc\":\"50–110字\",\"enneagram\":\"50–110字\",\"holland\":\"50–110字\",\"attachment\":\"50–110字\"}\n}";

            var userPrompt = $"请基于以下结构化测评事实，写一份专属深度解读。\n\n【结构化事实】\n{MbtiJson.Serialize(facts)}\n\n【输出要求】\n- 只输出一个 JSON 对象，字段严格遵循下方结构；不要二创分数，不要更改头衔。\n- 四章分别聚焦：内在宇宙（核心机制与张力）、天赋锋芒（具体优势如何显现）、阴影低语（温柔而诚实的盲点/代价）、进化航线（可落地的成长实验）。\n- 语气高级、有洞察、有留白；第二人称；避免堆砌形容词和陈词滥调；避免“测试显示/根据数据”这种生硬措辞。\n- 若 systems 为 null（标准版/完整版），systemInsights 可省略或输出空对象。\n- 若 systems 存在（AI 智能体版），五个 systemInsights 都要写，且与各自分数一致，不改变体系结论；这些体系均为倾向参考，不可写成临床诊断。\n- 若 userContext 不为 null，请让成长建议、工作/学习与关系的举例贴合该处境：学生或暂无职场/婚恋经历者，用校园、学习、朋友与家人等熟悉场景，不要出现同事、上司、伴侣、婚姻、育儿；有伴侣者可使用日常亲密关系情境；绝不要点破或复述 ta 的身份/感情状况，也不要因此减少解读的深度。补充说明（note）仅作背景，不要原文引用。\n- 信任度较低时，提醒读者把结果当作不稳定的初步参照，但不要指责用户。\n- 不要提“AI 模型”“提示词”“评分规则”等元信息。\n\n【JSON 结构】\n{schema}";

            // DeepSeek V4 的思考 token 与正文共用 max_tokens。报告解读体量很大：
            // 默认给 12000（范围 2000–32000），并把推理强度降到 low；
            // 若仍撞上 length 上限，再关闭思考重试一次。
            var maxTokens = int.TryParse(_config["Mbti:AiReportMaxTokens"], out var mt) ? Math.Clamp(mt, 2000, 32000) : 12000;
            // AI 解读输出明显长于单题出题；单独使用更长的等待上限（默认 150s，最大 300s）。
            var reportTimeoutSec = _ai.GetReportTimeoutSeconds();
            var r = await _ai.CompleteJsonAsync(systemPrompt, userPrompt, maxTokens, 0.82, timeoutSeconds: reportTimeoutSec, reasoningEffort: "low");
            if (r.FinishReason == "length")
            {
                _logger.LogWarning("AI 报告解读被截断（max_tokens={MaxTokens}），改用非思考模式重试", maxTokens);
                var retry = await _ai.CompleteJsonAsync(systemPrompt, userPrompt, Math.Max(maxTokens, 6000), 0.82, timeoutSeconds: reportTimeoutSec, disableThinking: true);
                // 两次调用都真实消耗了额度：合并 token、费用与延迟后再记账。
                retry.PromptTokens += r.PromptTokens;
                retry.CompletionTokens += r.CompletionTokens;
                retry.Cost += r.Cost;
                retry.LatencyMs += r.LatencyMs;
                if (!retry.Success && retry.FinishReason == "length")
                    retry.Error = "首次输出被截断；非思考重试仍被截断：" + retry.Error;
                else if (!retry.Success && !string.IsNullOrWhiteSpace(r.Error))
                    retry.Error = "首次输出被截断；非思考重试失败：" + retry.Error;
                r = retry;
            }
            var applied = false;
            string? error = r.Error;

            if (r.Success)
            {
                try
                {
                    using var doc = JsonDocument.Parse(r.Content);
                    var root = doc.RootElement;
                    if (root.ValueKind == JsonValueKind.Object)
                    {
                        var headline = CleanQuestionText(GetJsonString(root, "headline")).TrimEnd('。');
                        if (headline.Length >= 6 && headline.Length <= 40)
                        {
                            report.Headline = headline;
                            applied = true;
                        }
                        var summary = GetJsonString(root, "summary").Trim();
                        if (summary.Length >= 35 && summary.Length <= 360)
                        {
                            report.Summary = summary;
                            applied = true;
                        }
                        var portrait = GetJsonString(root, "portrait").Trim();
                        if (portrait.Length >= 70 && portrait.Length <= 700)
                        {
                            report.Portrait = portrait;
                            applied = true;
                        }
                        if (root.TryGetProperty("chapters", out var chEl) && chEl.ValueKind == JsonValueKind.Array)
                        {
                            var aiChapters = new List<MbtiChapter>();
                            var idx = 0;
                            foreach (var c in chEl.EnumerateArray())
                            {
                                if (c.ValueKind != JsonValueKind.Object) continue;
                                var title = GetJsonString(c, "title").Trim();
                                var content = GetJsonString(c, "content").Trim();
                                var icon = GetJsonString(c, "icon").Trim();
                                if (title.Length < 2 || title.Length > 20 || content.Length < 55 || content.Length > 420) continue;
                                if (string.IsNullOrWhiteSpace(icon) || icon.Length > 8) icon = report.Chapters.Count > idx ? report.Chapters[idx].Icon : "✦";
                                aiChapters.Add(new MbtiChapter { Icon = icon, Title = title, Content = content });
                                idx++;
                                if (aiChapters.Count >= 4) break;
                            }
                            if (aiChapters.Count > 0)
                            {
                                for (var i = aiChapters.Count; i < 4 && i < report.Chapters.Count; i++)
                                    aiChapters.Add(report.Chapters[i]);
                                report.Chapters = aiChapters;
                                applied = true;
                            }
                        }
                        var systemsEl = GetJsonObject(root, "systemInsights");
                        if (systemsEl.HasValue && report.Systems != null)
                        {
                            var s = systemsEl.Value;
                            void Apply(string key, Action<string> setter)
                            {
                                var val = GetJsonString(s, key).Trim();
                                if (val.Length >= 25 && val.Length <= 400)
                                {
                                    setter(val);
                                    applied = true;
                                }
                            }
                            if (report.Systems.BigFive != null) Apply("bigFive", v => report.Systems.BigFive.Summary = v);
                            if (report.Systems.Disc != null) Apply("disc", v => report.Systems.Disc.Summary = v);
                            if (report.Systems.Enneagram != null) Apply("enneagram", v => report.Systems.Enneagram.Summary = v);
                            if (report.Systems.Holland != null) Apply("holland", v => report.Systems.Holland.Summary = v);
                            if (report.Systems.Attachment != null) Apply("attachment", v => report.Systems.Attachment.Summary = v);
                        }
                    }
                }
                catch (Exception ex)
                {
                    error = "AI 解读返回内容无法解析：" + Truncate(ex.Message, 200);
                }
            }

            if (r.Success && !applied)
                error = "AI 解读字段未通过校验，已回退本地深度解读";

            await RecordAiLogAsync(session, "report", r, r.Success && applied, r.Success && applied ? null : error);

            if (applied)
            {
                report.Engine = "deepseek";
                report.EngineLabel = "DeepSeek 深度共创";
            }
            return applied;
        }

        private static string Truncate(string? s, int max)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Length <= max ? s : s[..max] + "…";
        }
    }
}
