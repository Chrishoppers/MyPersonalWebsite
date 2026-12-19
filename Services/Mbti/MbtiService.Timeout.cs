using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    public partial class MbtiService
    {
        /// <summary>单次测评的时限：开始后超过 1 小时仍未完成，自动撤回并释放占用的次数与星钥。</summary>
        public const int SessionTimeLimitMinutes = 60;
        public static readonly TimeSpan SessionTimeLimit = TimeSpan.FromMinutes(SessionTimeLimitMinutes);

        public const string TimeoutWithdrawnNotice = "本次测评已超过 1 小时未完成，系统已自动撤回；占用的每周次数与 AI 星钥已释放，可重新开始。";
        public const string AdminWithdrawnNotice = "本次测评已被撤回，无法继续作答。";
        public const string UserDeletedNotice = "你已删除这场测评的数据，原记录不可恢复。本周已用次数不会重置；管理员仍会为安全审计保留记录。";

        public static bool IsSessionExpired(MbtiSession session, DateTime nowUtc)
            => !session.IsVoided
               && session.Status == "in_progress"
               && session.UserDeletedAtUtc == null
               && nowUtc - session.StartedAtUtc >= SessionTimeLimit;

        /// <summary>
        /// 自动撤回一场已超时且仍在进行中的测评：标记撤回、记录时间与来源，并返还本场 AI 测评占用且仍在有效期内的星钥。
        /// 基础版占用的周次数由 IsVoided 在配额计算中自动释放。
        /// </summary>
        private async Task<bool> WithdrawExpiredSessionCoreAsync(MbtiSession session, DateTime nowUtc)
        {
            if (!IsSessionExpired(session, nowUtc)) return false;

            session.IsVoided = true;
            session.VoidSource = "timeout";
            session.VoidedAtUtc = nowUtc;

            var usedBases = await _db.MbtiSessions
                .Where(b => b.UserId == session.UserId
                            && b.Mode != MbtiCatalog.ModeAi
                            && b.Status == "completed"
                            && !b.IsVoided
                            && b.UserDeletedAtUtc == null
                            && b.AiUnlockExpiresAt != null
                            && b.AiUnlockExpiresAt > nowUtc
                            && b.AiUnlockUsedByPublicId == session.PublicId)
                .ToListAsync();
            foreach (var b in usedBases)
            {
                b.AiUnlockUsedByPublicId = null;
                b.AiUnlockUsedAtUtc = null;
            }

            await _db.SaveChangesAsync();
            _logger.LogInformation(
                "人格测评超时自动撤回：{PublicId}（user={UserId}，mode={Mode}，answers={Answered}），已释放占用次数{Star}",
                session.PublicId, session.UserId, session.Mode, session.CoreAnswered + session.FollowUpAnswered,
                usedBases.Count > 0 ? "并返还 AI 星钥" : "");
            return true;
        }

        /// <summary>
        /// 供 state / answer / finish 等入口在取得会话后调用：进行中的会话若已撤回（自动超时或管理员手动），返回撤回响应；
        /// 若刚好到达 1 小时，则立即自动撤回并返回。
        /// </summary>
        private async Task<object?> BuildWithdrawalResponseIfNeededAsync(MbtiSession session, DateTime nowUtc)
        {
            if (session.Status != "in_progress") return null;
            if (!session.IsVoided && !IsSessionExpired(session, nowUtc)) return null;
            if (!session.IsVoided)
                await WithdrawExpiredSessionCoreAsync(session, nowUtc);
            return await BuildWithdrawnResponseAsync(session);
        }

        private Task<object> BuildWithdrawnResponseAsync(MbtiSession session)
        {
            var isTimeout = string.Equals(session.VoidSource, "timeout", StringComparison.OrdinalIgnoreCase);
            var message = isTimeout ? TimeoutWithdrawnNotice : AdminWithdrawnNotice;
            object result = new
            {
                success = true,
                withdrawn = true,
                autoWithdrawn = isTimeout,
                done = false,
                publicId = session.PublicId,
                voidedAt = MbtiClock.ToIsoChina(session.VoidedAtUtc),
                message,
                redirectUrl = isTimeout ? "/Mbti?withdrawn=timeout" : "/Mbti?withdrawn=admin"
            };
            return Task.FromResult(result);
        }

        /// <summary>
        /// 撤回所有已超过 1 小时仍未完成的进行中测评。后台定时任务每次调用；登录入口、总览与管理员读取也会调用，
        /// 保证即使用户不触发后台扫描，也能在打开页面或提交答案时立即看到撤回结果。
        /// </summary>
        public async Task<int> WithdrawExpiredSessionsAsync(int? userId = null)
        {
            var now = MbtiClock.UtcNow;
            var cutoff = now - SessionTimeLimit;
            var query = _db.MbtiSessions.AsNoTracking()
                .Where(s => s.Status == "in_progress" && !s.IsVoided && s.UserDeletedAtUtc == null && s.StartedAtUtc <= cutoff);
            if (userId.HasValue)
                query = query.Where(s => s.UserId == userId.Value);
            var publicIds = await query.Select(s => s.PublicId).ToListAsync();
            if (publicIds.Count == 0) return 0;

            var withdrawn = 0;
            foreach (var publicId in publicIds)
            {
                var gate = GateForSession(publicId);
                await gate.WaitAsync();
                try
                {
                    var session = await _db.MbtiSessions.FirstOrDefaultAsync(s => s.PublicId == publicId);
                    if (session == null || !IsSessionExpired(session, MbtiClock.UtcNow)) continue;
                    if (await WithdrawExpiredSessionCoreAsync(session, MbtiClock.UtcNow)) withdrawn++;
                }
                finally
                {
                    gate.Release();
                }
            }
            return withdrawn;
        }
    }
}
