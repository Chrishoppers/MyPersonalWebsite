using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    public partial class MbtiService
    {
        private sealed class PrefetchGoal
        {
            public int Index { get; set; }
            public MbtiPlanEntry Entry { get; set; } = new();
            public string Target { get; set; } = "EI";
            public string Facet { get; set; } = string.Empty;
        }

        private int AiPrefetchCount
        {
            get
            {
                var raw = int.TryParse(_config["Mbti:AiPrefetchCount"], out var n) ? n : 3;
                return Math.Clamp(raw, 0, 4);
            }
        }

        /// <summary>
        /// Ã¦Â¸â€¦Ã§Ââ€ Ã©Â¢â€žÃ¥Å Â Ã¨Â½Â½Ã§Â¼â€œÃ¥Â­ËœÃ¯Â¼Å¡Ã¥ÂÂªÃ¤Â¿ÂÃ§â€¢â„¢Ã¤Â»ÂÃ¥Â±Å¾Ã¤ÂºÅ½Ã¦Å“ÂªÃ¦ÂÂ¥Ã©Â¢ËœÃ¥ÂÂ·Ã£â‚¬ÂÃ¤Â»ÂÃ¦ËœÂ¯ AI Ã¥â€¡ÂºÃ©Â¢ËœÃ£â‚¬ÂÃ¤Â¸â€Ã©Â¢ËœÃ§â€ºÂ®Ã¦â€“â€¡Ã¦Å“Â¬Ã©ÂÅ¾Ã§Â©ÂºÃ§Å¡â€žÃ¦ÂÂ¡Ã§â€ºÂ®Ã£â‚¬â€š
        /// Ã¥Â·Â²Ã§Â­â€Ã¨Â¿â€¡Ã§Å¡â€žÃ©Â¢ËœÃ¥ÂÂ·Ã¯Â¼Ë†Ã¥ÂÂ«Ã¥Â½â€œÃ¥â€°ÂÃ©Â¢ËœÃ¯Â¼â€°Ã¤Â¸â‚¬Ã¥Â¾â€¹Ã¥â€°â€Ã©â„¢Â¤Ã¯Â¼Å’Ã©ÂÂ¿Ã¥â€¦ÂÃ¥ÂÂ Ã§â€Â¨Ã©Â¢â€žÃ§Â®â€”Ã¦Ë†â€“Ã¦Â³â€žÃ¦Â¼ÂÃ§Â»â„¢Ã¥ÂÅ½Ã§Â»Â­Ã¦ÂµÂÃ§Â¨â€¹Ã£â‚¬â€š
        /// </summary>
        private static List<MbtiPrefetchedQuestion> CleanPrefetchCache(MbtiSession session, List<MbtiPlanEntry> plan, MbtiUserContext? ctx = null)
        {
            var cache = MbtiJson.Deserialize<List<MbtiPrefetchedQuestion>>(session.PrefetchedQuestionsJson) ?? new List<MbtiPrefetchedQuestion>();
            return cache
                .Where(c => c.PlanIndex >= session.CoreAnswered
                            && c.PlanIndex < plan.Count
                            && plan[c.PlanIndex].Type == "ai"
                            && !string.IsNullOrWhiteSpace(c.Prompt)
                            && MbtiUserContext.QuestionFitsContext(c.Prompt, ctx))
                .GroupBy(c => c.PlanIndex)
                .Select(g => g.First())
                .OrderBy(c => c.PlanIndex)
                .ToList();
        }

        /// <summary>Ã¥Å“Â¨Ã¥Â®â€°Ã¥â€¦Â¨Ã§Å¡â€žÃ¤Â½ÂÃ§Â½Â®Ã¯Â¼Ë†Ã¥Â½â€œÃ¥â€°ÂÃ©Â¢ËœÃ¥Â·Â²Ã¤Â¿ÂÃ¥Â­ËœÃ£â‚¬Âsession gate Ã¥â€ â€¦Ã¯Â¼â€°Ã¨Â¯Â·Ã¦Â±â€šÃ¥ÂÅ½Ã¥ÂÂ°Ã©Â¢â€žÃ¥Å Â Ã¨Â½Â½Ã¯Â¼â€ºÃ¥Â¤Â±Ã¨Â´Â¥Ã¥ÂÂªÃ¤Â¼Å¡Ã¨Â¢Â«Ã¨Â®Â°Ã¥Â½â€¢Ã¦â€”Â¥Ã¥Â¿â€”Ã£â‚¬â€š</summary>
        private void QueueAiPrefetch(MbtiSession session)
        {
            if (!_ai.IsLiveEnabled || session.Mode != MbtiCatalog.ModeAi) return;
            if (session.Status != "in_progress" || session.Stage != "core") return;
            if (session.IsVoided || session.UserDeletedAtUtc != null) return;
            if (session.CoreAnswered >= session.CoreTarget) return;
            if (AiPrefetchCount <= 0) return;
            var plan = MbtiJson.Deserialize<List<MbtiPlanEntry>>(session.PlanJson) ?? new List<MbtiPlanEntry>();
            var ctx = MbtiUserContext.FromSession(session);
            if (CleanPrefetchCache(session, plan, ctx).Count >= AiPrefetchCount) return;
            _prefetch.Enqueue(session.PublicId);
        }

        /// <summary>
        /// Ã¥ÂÅ½Ã¥ÂÂ°Ã©Â¢â€žÃ¥Å Â Ã¨Â½Â½Ã¥â€¦Â¥Ã¥ÂÂ£Ã¯Â¼Ë†Ã§â€Â± <see cref="MbtiQuestionPrefetchQueue"/> Ã¥Å“Â¨Ã§â€¹Â¬Ã§Â«â€¹ scope Ã©â€¡Å’Ã¨Â°Æ’Ã§â€Â¨Ã¯Â¼â€°Ã£â‚¬â€š
        /// Ã¤Â¸â‚¬Ã¦Â¬Â¡Ã¦Å“â‚¬Ã¥Â¤Å¡Ã¥Â¹Â¶Ã¥Ââ€˜Ã§â€Å¸Ã¦Ë†Â (want - Ã¥Â·Â²Ã¦Å“â€°Ã¦Å“â€°Ã¦â€¢Ë†Ã§Â¼â€œÃ¥Â­Ëœ) Ã©Ââ€œÃ¦Å“ÂªÃ¦ÂÂ¥Ã§Å¡â€ž AI Ã¦Â Â¸Ã¥Â¿Æ’Ã©Â¢ËœÃ¯Â¼â€ºÃ¨Â°Æ’Ã§â€Â¨Ã§Â»â€œÃ¦Å¾Å“Ã¯Â¼Ë†Ã¥ÂÂ« tokenÃ£â‚¬ÂÃ¨Â´Â¹Ã§â€Â¨Ã£â‚¬ÂÃ¥Â¤Â±Ã¨Â´Â¥Ã¯Â¼â€°
        /// Ã¦â€”Â Ã¨Â®ÂºÃ¦ËœÂ¯Ã¥ÂÂ¦Ã¦Å“â‚¬Ã§Â»Ë†Ã§â€Â¨Ã¤ÂºÅ½Ã©Â¢ËœÃ§â€ºÂ®Ã¯Â¼Å’Ã©Æ’Â½Ã¥Â¦â€šÃ¥Â®Å¾Ã¨Â®Â°Ã¥â€¦Â¥Ã¨Â¯Â¥Ã¥Å“Âº session Ã§Å¡â€ž AI Ã¦â€”Â¥Ã¥Â¿â€”Ã¤Â¸Å½Ã¦Â±â€¡Ã¦â‚¬Â»Ã£â‚¬â€š
        /// Ã©Â¢â€žÃ¥Å Â Ã¨Â½Â½Ã¦Â°Â¸Ã¨Â¿Å“Ã¤Â¸ÂÃ¤Â¼Å¡Ã¦â€Â¹Ã¥ÂËœÃ§â€Â¨Ã¦Ë†Â·Ã§Å¡â€žÃ¤Â½Å“Ã§Â­â€Ã¤Â¸Å½Ã¥Ë†â€ Ã¦â€¢Â°Ã¯Â¼Å’Ã¤Â¹Å¸Ã¤Â¸ÂÃ¤Â¼Å¡Ã¥Ââ€˜Ã¥Â®Â¢Ã¦Ë†Â·Ã§Â«Â¯Ã¦Â³â€žÃ©Å“Â²Ã¤Â»Â»Ã¤Â½â€¢Ã¥â€ â€¦Ã¥Â®Â¹Ã£â‚¬â€š
        /// </summary>
        public async Task RunAiPrefetchAsync(string publicId, CancellationToken ct = default)
        {
            if (!_ai.IsLiveEnabled) return;
            var want = AiPrefetchCount;
            if (want <= 0) return;

            var snapshot = await _db.MbtiSessions.AsNoTracking().FirstOrDefaultAsync(s => s.PublicId == publicId, ct);
            if (snapshot == null) return;
            if (snapshot.Mode != MbtiCatalog.ModeAi || snapshot.Status != "in_progress" || snapshot.Stage != "core") return;
            if (snapshot.IsVoided || snapshot.UserDeletedAtUtc != null) return;
            if (snapshot.CoreAnswered >= snapshot.CoreTarget) return;

            var plan = MbtiJson.Deserialize<List<MbtiPlanEntry>>(snapshot.PlanJson) ?? new List<MbtiPlanEntry>();
            if (plan.Count == 0) return;
            var answers = await _db.MbtiAnswers.AsNoTracking()
                .Where(a => a.SessionId == snapshot.Id)
                .OrderBy(a => a.Sequence)
                .ToListAsync(ct);
            var ctx = MbtiUserContext.FromJson(snapshot.UserContextJson);
            var cache = CleanPrefetchCache(snapshot, plan, ctx);
            var have = cache.Select(c => c.PlanIndex).ToHashSet();

            var goals = new List<PrefetchGoal>();
            for (var i = snapshot.CoreAnswered + 1; i < plan.Count && cache.Count + goals.Count < want; i++)
            {
                var entry = plan[i];
                if (entry.Type != "ai" || have.Contains(i)) continue;
                var target = entry.Axis ?? entry.Target ?? "EI";
                goals.Add(new PrefetchGoal
                {
                    Index = i,
                    Entry = entry,
                    Target = target,
                    Facet = ChooseFacetHint(target, answers, entry.Facet, ctx)
                });
            }
            if (goals.Count == 0) return;

            var settings = await GetSettingsAsync();
            var avoid = cache.Select(c => c.Prompt).ToList();
            // The current question is not in `answers` yet, but it must be part of the
            // "already shown" set as well; otherwise a prefetched question can duplicate
            // the question the user is looking at right now.
            var current = MbtiJson.Deserialize<MbtiQuestionInternal>(snapshot.CurrentQuestionJson);
            if (!string.IsNullOrWhiteSpace(current?.Prompt)) avoid.Add(current.Prompt);
            var tasks = goals.Select(async g =>
            {
                try
                {
                    var attempt = await GenerateAiQuestionAttemptAsync(g.Target, g.Entry.Direction, g.Facet, answers, false, null, avoid, ctx);
                    return (Goal: g, Attempt: attempt);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "AI Ã©Â¢â€žÃ¥Å Â Ã¨Â½Â½Ã¥â€¡ÂºÃ©Â¢ËœÃ¥Â¼â€šÃ¥Â¸Â¸Ã¯Â¼Å’Ã¥Â°â€ Ã¥â€ºÅ¾Ã©â‚¬â‚¬Ã¥ÂÅ’Ã¦Â­Â¥Ã¥â€¡ÂºÃ©Â¢Ëœ {PublicId} #{Index}", publicId, g.Index);
                    return (Goal: g, Attempt: (AiQuestionAttempt?)null);
                }
            }).ToList();
            var results = await Task.WhenAll(tasks);

            var gate = GateForSession(publicId);
            await gate.WaitAsync(ct);
            try
            {
                var live = await _db.MbtiSessions.FirstOrDefaultAsync(s => s.PublicId == publicId, ct);
                if (live == null) return;

                foreach (var r in results)
                {
                    if (r.Attempt == null) continue;
                    await RecordAiLogAsync(live, "question", r.Attempt.Result, r.Attempt.Ok, r.Attempt.Ok ? null : r.Attempt.Rejection);
                }

                var livePlan = MbtiJson.Deserialize<List<MbtiPlanEntry>>(live.PlanJson) ?? new List<MbtiPlanEntry>();
                var canCache = live.Status == "in_progress" && live.Stage == "core" && !live.IsVoided
                               && live.UserDeletedAtUtc == null && live.CoreAnswered < live.CoreTarget;
                if (canCache)
                {
                    var liveCache = CleanPrefetchCache(live, livePlan, ctx);
                    var prompts = liveCache.Select(c => c.Prompt.Trim()).ToHashSet(StringComparer.Ordinal);
                    // Anything already asked or currently on screen must never be cached
                    // again as a future question, even if the model ignores the avoid list.
                    foreach (var asked in await _db.MbtiAnswers.AsNoTracking()
                                 .Where(a => a.SessionId == live.Id)
                                 .Select(a => a.Prompt)
                                 .ToListAsync(ct))
                    {
                        if (!string.IsNullOrWhiteSpace(asked)) prompts.Add(asked.Trim());
                    }
                    var liveCurrent = MbtiJson.Deserialize<MbtiQuestionInternal>(live.CurrentQuestionJson);
                    if (!string.IsNullOrWhiteSpace(liveCurrent?.Prompt)) prompts.Add(liveCurrent.Prompt.Trim());
                    foreach (var r in results)
                    {
                        if (r.Attempt == null || !r.Attempt.Ok) continue;
                        var index = r.Goal.Index;
                        if (index <= live.CoreAnswered || index >= livePlan.Count || livePlan[index].Type != "ai") continue;
                        if (liveCache.Any(c => c.PlanIndex == index)) continue;
                        if (!IsAcceptableQuestionText(r.Attempt.Text)) continue;
                        if (!MbtiUserContext.QuestionFitsContext(r.Attempt.Text, ctx)) continue;
                        if (!prompts.Add(r.Attempt.Text.Trim())) continue;
                        liveCache.Add(new MbtiPrefetchedQuestion
                        {
                            PlanIndex = index,
                            Target = r.Goal.Target,
                            Direction = r.Goal.Entry.Direction,
                            Facet = r.Goal.Facet,
                            Prompt = r.Attempt.Text,
                            CreatedAtUtc = MbtiClock.UtcNow
                        });
                    }
                    liveCache = liveCache.OrderBy(c => c.PlanIndex).ToList();
                    live.PrefetchedQuestionsJson = liveCache.Count > 0 ? MbtiJson.Serialize(liveCache) : null;
                }

                await _db.SaveChangesAsync(ct);
            }
            finally
            {
                gate.Release();
            }
        }
    }
}
