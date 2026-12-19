using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    public partial class MbtiService
    {
        // ============================================================
        // AI 行为风控 · 异常终止（仅非管理员）
        // ============================================================

        /// <summary>
        /// 在每次提交答案后调用。仅非管理员会话参与评估；管理员账号不受此规则约束。
        /// 会读取最近一次有效完成（可信度 >=70）的基线用于跨场次对比。
        /// </summary>
        private async Task<MbtiIntegrityResult?> EvaluateIntegrityAsync(
            MbtiSession session,
            List<MbtiAnswer> answers,
            DateTime nowUtc)
        {
            if (session.IsAdminBypass) return null;
            if (answers.Count(a => !a.IsAttention && !a.IsFollowUp && a.System == "MBTI") < MbtiIntegrityGuard.MinMbtiAnswers) return null;

            var baseline = await _db.MbtiSessions.AsNoTracking()
            .Where(s => s.UserId == session.UserId && s.Id != session.Id
                && s.Status == "completed" && !s.IsVoided && s.UserDeletedAtUtc == null
                            && s.ValidityScore >= 70 && s.MbtiType != null && s.MbtiType != "")
                .OrderByDescending(s => s.CompletedAtUtc)
                .FirstOrDefaultAsync();
            List<MbtiAnswer>? baselineAnswers = null;
            if (baseline != null && baseline.MbtiType != null && baseline.MbtiType.Trim().Length == 4)
            {
                baselineAnswers = await _db.MbtiAnswers.AsNoTracking()
                    .Where(a => a.SessionId == baseline.Id)
                    .OrderBy(a => a.Sequence)
                    .ToListAsync();
            }
            else
            {
                baseline = null;
            }

            var verdict = MbtiIntegrityGuard.Evaluate(session, answers, baseline, baselineAnswers);
            return verdict.ShouldTerminate ? verdict : null;
        }

        /// <summary>
        /// 立即终止测评并记录判定结果。扣除规则：
        /// - 基础版：开始时已占用本周次数，终止后不返还；
        /// - AI 版：星钥已在开始时消耗；同时将本场计入本周基础次数（CountsTowardQuota=true），
        ///   即“扣除次数”。管理员会话永远不会进入此方法。
        /// 不生成报告、头衔或新的 AI 星钥；已作答内容保留用于管理员审计与用户导出。
        /// </summary>
        private async Task<object> TerminateForIntegrityAsync(
            MbtiSession session,
            List<MbtiAnswer> answers,
            MbtiIntegrityResult verdict,
            DateTime nowUtc)
        {
            session.Status = "terminated";
            session.Stage = "terminated";
            session.CurrentQuestionJson = null;
            session.PendingFollowUpsJson = "[]";
            session.CoreAnswered = answers.Count(a => !a.IsFollowUp);
            session.FollowUpAnswered = answers.Count(a => a.IsFollowUp);
            session.LastActivityAtUtc = nowUtc;
            session.TerminatedAtUtc = nowUtc;
            session.TerminationCode = string.Join(",", verdict.Codes);
            session.TerminationTitle = verdict.Title;
            session.TerminationReason = verdict.Reason;
            session.TerminationEvidenceJson = MbtiJson.Serialize(verdict.Evidence);
            if (!session.IsAdminBypass)
            {
                // 基础版原本即为 true；AI 版在此处补扣 1 次本周基础次数。
                session.CountsTowardQuota = true;
            }
            await _db.SaveChangesAsync();
            _logger.LogWarning(
                "AI 风控终止测评 {PublicId}：codes={Codes}，user={UserId}，mode={Mode}，answers={Answers}，avgMs={AvgMs}，extremeFlips={Flips}，reversalAxes={Axes}，sameItemFlips={Same}",
                session.PublicId, session.TerminationCode, session.UserId, session.Mode, answers.Count,
                verdict.Evidence.AverageResponseMs, verdict.Evidence.ExtremeFlips, verdict.Evidence.ReversalAxes, verdict.Evidence.SameItemFlips);
            return await BuildTerminatedResponseAsync(session, nowUtc);
        }

        private object BuildTerminationInfo(MbtiSession session)
        {
            var codes = (session.TerminationCode ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            return new
            {
                code = session.TerminationCode,
                codes,
                title = session.TerminationTitle ?? "作答行为异常",
                reason = session.TerminationReason ?? "AI 行为风控检测到异常作答模式，本次测评已终止。",
                occurredAt = MbtiClock.ToIsoChina(session.TerminatedAtUtc),
                answered = session.CoreAnswered + session.FollowUpAnswered,
                planned = Math.Max(1, session.CoreTarget + session.FollowUpTarget),
                mode = session.Mode,
                modeLabel = MbtiCatalog.ModeLabel(session.Mode),
                baseCountDeducted = session.CountsTowardQuota && !session.IsVoided,
                starKeyConsumed = session.Mode == MbtiCatalog.ModeAi,
                adminExempt = true
            };
        }

        private async Task<object> BuildTerminatedResponseAsync(MbtiSession session, DateTime nowUtc)
        {
            var settings = await GetSettingsAsync();
            var quota = await ComputeQuotaAsync(session.UserId, session.IsAdminBypass, settings, nowUtc);
            return new
            {
                success = true,
                terminated = true,
                done = false,
                publicId = session.PublicId,
                terminatedUrl = $"/Mbti/Terminated/{session.PublicId}",
                message = "AI 行为风控检测到异常作答，本次测评已终止；本次次数已扣除，不生成报告。",
                termination = BuildTerminationInfo(session),
                quota = new
                {
                    limit = quota.Limit,
                    used = quota.Used,
                    remaining = quota.Remaining,
                    unlimited = quota.Unlimited,
                    nextResetAt = MbtiClock.ToIsoChina(quota.WeekEndUtc)
                }
            };
        }

        /// <summary>终止说明页数据（仅本人或管理员可查看，不含管理员才可见的量化证据）。</summary>
        public async Task<MbtiTerminationViewData> GetTerminationViewDataAsync(string publicId, int? viewerId, bool isAdmin)
        {
            var data = new MbtiTerminationViewData();
            var session = await _db.MbtiSessions.AsNoTracking().FirstOrDefaultAsync(s => s.PublicId == publicId);
            if (session == null) return data;
            data.Found = true;
            data.IsOwner = viewerId.HasValue && session.UserId == viewerId.Value;
            data.IsAdminViewer = isAdmin && !data.IsOwner;
            data.CanView = isAdmin || (data.IsOwner && session.UserDeletedAtUtc == null);
            data.Session = session;
            if (!data.CanView) return data;

            var now = MbtiClock.UtcNow;
            var settings = await GetSettingsAsync();
            var quota = await ComputeQuotaAsync(session.UserId, false, settings, now);
            data.QuotaLimit = quota.Limit;
            data.QuotaUsed = quota.Used;
            data.QuotaRemaining = quota.Remaining;
            data.QuotaUnlimited = session.IsAdminBypass;
            data.NextResetAt = MbtiClock.ToIsoChina(quota.WeekEndUtc);
            data.NextResetAtLabel = MbtiClock.FormatChina(quota.WeekEndUtc, "yyyy年M月d日 HH:mm");
            data.TerminatedAtLabel = MbtiClock.FormatChina(session.TerminatedAtUtc, "yyyy年M月d日 HH:mm");
            data.Answered = session.CoreAnswered + session.FollowUpAnswered;
            data.Planned = Math.Max(1, session.CoreTarget + session.FollowUpTarget);
            data.AdminExempt = true;
            data.ContactEmail = "chris_hopper@qq.com";
            return data;
        }
    }
}
