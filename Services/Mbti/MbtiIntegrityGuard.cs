using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    /// <summary>
    /// AI 行为风控结果。仅用于非管理员会话；管理员账号不受此规则约束。
    /// 规则版本：eidolon-integrity-v1。
    /// </summary>
    public sealed class MbtiIntegrityResult
    {
        public bool ShouldTerminate { get; set; }
        public List<string> Codes { get; set; } = new();
        public string Title { get; set; } = string.Empty;
        public string Reason { get; set; } = string.Empty;
        public MbtiIntegrityEvidence Evidence { get; set; } = new();
    }

    public sealed class MbtiIntegrityEvidence
    {
        public string RuleVersion { get; set; } = "eidolon-integrity-v1";
        public List<string> Triggered { get; set; } = new();
        public int MbtiAnswers { get; set; }
        public int ScorableAnswers { get; set; }
        public double AverageResponseMs { get; set; }
        public double FastShare { get; set; }
        public bool Rapid { get; set; }
        public bool RawContrast { get; set; }
        public int ExtremeFlips { get; set; }
        public double ExtremeFlipRate { get; set; }
        public int StrongSwings { get; set; }
        public double FirstHalfMean { get; set; }
        public double SecondHalfMean { get; set; }
        public double HalfDiff { get; set; }
        public bool HalfReversal { get; set; }
        public int ReversalAxes { get; set; }
        public int SameItemOverlap { get; set; }
        public int SameItemFlips { get; set; }
        public Dictionary<string, double> CurrentAxisMeans { get; set; } = new();
        public string? BaselinePublicId { get; set; }
        public string? BaselineType { get; set; }
        public int? BaselineValidity { get; set; }
        public string? BaselineCompletedAt { get; set; }
    }

    /// <summary>
    /// 心象 EIDOLON · AI 行为风控（本地确定性规则引擎）。
    ///
    /// 触发条件（必须同时满足“短时/快速作答”与“显著异常证据”）：
    /// 1) 本次作答内部极端反差：8 个以上 MBTI 核心题；平均作答 <=1.6s 或 >=55% 题目 <1.2s；
    ///    原始选项同时出现低端(<=2)与高端(>=4)；
    ///    且方向校正后相邻两极(±2)连续翻转 >=3 次并占相邻对 >=1/3，或前半/后半均值强反转。
    /// 2) 跨场次异常：存在最近一次有效完成（可信度 >=70）的基线；本次快速作答中至少 2 个维度
    ///    的方向与基线类型显著相反（>=0.75），并伴随本次极端翻转/半场反转/同一题目的强反转。
    ///
    /// 仅为统计意义上的“作答行为异常”，不是对用户诚信或人格的诊断；管理员账号永不触发。
    /// 阈值不对外公开，玩家提示只说明规则类别与后果。
    /// </summary>
    public static class MbtiIntegrityGuard
    {
        public const string CodeRapidContradiction = "rapid_contradiction";
        public const string CodeCrossSessionAnomaly = "cross_session_anomaly";
        public const int MinMbtiAnswers = 8;
        public const double RapidAvgMs = 1600;
        public const double RapidFastShare = 0.55;

        public static MbtiIntegrityResult Evaluate(
            MbtiSession session,
            List<MbtiAnswer> currentAnswers,
            MbtiSession? baselineSession,
            List<MbtiAnswer>? baselineAnswers)
        {
            var result = new MbtiIntegrityResult();
            if (session.IsAdminBypass) return result;

            var ordered = currentAnswers.OrderBy(a => a.Sequence).ToList();
            var mbti = ordered
                .Where(a => !a.IsAttention && !a.IsFollowUp && a.System == "MBTI" && !string.IsNullOrEmpty(a.Axis) && a.Direction != 0)
                .ToList();
            var scorable = ordered.Where(a => !a.IsAttention && !a.IsFollowUp).ToList();
            if (mbti.Count < MinMbtiAnswers || scorable.Count < MinMbtiAnswers) return result;

            var ev = result.Evidence;
            ev.MbtiAnswers = mbti.Count;
            ev.ScorableAnswers = scorable.Count;

            var rts = scorable.Select(a => Math.Max(0, a.ResponseMs)).ToList();
            ev.AverageResponseMs = Math.Round(rts.Average(), 1);
            var fastCount = rts.Count(ms => ms < 1200);
            ev.FastShare = Math.Round((double)fastCount / rts.Count, 3);
            ev.Rapid = ev.AverageResponseMs <= RapidAvgMs || ev.FastShare >= RapidFastShare;

            var raw = mbti.Select(a => a.Value).ToList();
            ev.RawContrast = raw.Any(v => v <= 2) && raw.Any(v => v >= 4);

            var ds = mbti.Select(a => (a.Value - 3) * a.Direction).ToList();
            var n = ds.Count;
            var extremeFlips = 0;
            var strongSwings = 0;
            for (var i = 1; i < n; i++)
            {
                var prev = ds[i - 1];
                var cur = ds[i];
                if (prev * cur < 0)
                {
                    if (Math.Abs(prev) == 2 && Math.Abs(cur) == 2) extremeFlips++;
                    if (Math.Abs(prev) + Math.Abs(cur) >= 3) strongSwings++;
                }
            }
            ev.ExtremeFlips = extremeFlips;
            ev.ExtremeFlipRate = Math.Round((double)extremeFlips / Math.Max(1, n - 1), 3);
            ev.StrongSwings = strongSwings;

            var half = n / 2;
            var firstHalf = ds.Take(half).ToList();
            var secondHalf = ds.Skip(n - half).ToList();
            ev.FirstHalfMean = Math.Round(firstHalf.Average(), 3);
            ev.SecondHalfMean = Math.Round(secondHalf.Average(), 3);
            ev.HalfDiff = Math.Round(Math.Abs(ev.FirstHalfMean - ev.SecondHalfMean), 3);
            ev.HalfReversal = firstHalf.Count >= 4 && secondHalf.Count >= 4
                              && ev.FirstHalfMean * ev.SecondHalfMean < 0
                              && Math.Abs(ev.FirstHalfMean) >= 1.0
                              && Math.Abs(ev.SecondHalfMean) >= 1.0
                              && ev.HalfDiff >= 2.2;

            // ---- 1) 本次极速极端反差 ----
            var rapidRule = ev.Rapid
                            && ev.RawContrast
                            && ((extremeFlips >= 3 && extremeFlips * 3 >= n - 1) || ev.HalfReversal);

            // ---- 2) 对比此前一次有效完成 ----
            var currentMeans = new Dictionary<string, double>();
            foreach (var axis in new[] { "EI", "SN", "TF", "JP" })
            {
                var vals = ds.Where((d, idx) => mbti[idx].Axis == axis).ToList();
                if (vals.Count > 0) currentMeans[axis] = Math.Round(vals.Average(), 3);
                ev.CurrentAxisMeans[axis] = vals.Count > 0 ? Math.Round(vals.Average(), 3) : 0;
            }

            var reversalAxes = 0;
            var sameItemFlips = 0;
            var sameItemOverlap = 0;
            if (baselineSession != null && baselineAnswers != null && baselineAnswers.Count > 0)
            {
                ev.BaselinePublicId = baselineSession.PublicId;
                ev.BaselineType = baselineSession.MbtiType;
                ev.BaselineValidity = baselineSession.ValidityScore;
                ev.BaselineCompletedAt = MbtiClock.ToIsoChina(baselineSession.CompletedAtUtc);

                var baselineType = (baselineSession.MbtiType ?? "").Trim().ToUpperInvariant();
                var leftPoles = new[] { 'E', 'S', 'T', 'J' };
                var axes = new[] { "EI", "SN", "TF", "JP" };
                if (baselineType.Length == 4)
                {
                    for (var i = 0; i < axes.Length; i++)
                    {
                        var mean = currentMeans.GetValueOrDefault(axes[i], 0);
                        var count = mbti.Count(a => a.Axis == axes[i]);
                        if (count < 2) continue;
                        var baselineSign = baselineType[i] == leftPoles[i] ? 1 : -1;
                        if (mean * baselineSign < 0 && Math.Abs(mean) >= 0.75) reversalAxes++;
                    }
                }

                var baseMbti = baselineAnswers
                    .Where(a => !a.IsAttention && !a.IsFollowUp && a.System == "MBTI" && !string.IsNullOrWhiteSpace(a.BankItemId))
                    .GroupBy(a => a.BankItemId!)
                    .ToDictionary(g => g.Key, g => g.First());
                foreach (var a in mbti.Where(a => !string.IsNullOrWhiteSpace(a.BankItemId)))
                {
                    if (!baseMbti.TryGetValue(a.BankItemId!, out var b)) continue;
                    sameItemOverlap++;
                    var curD = (a.Value - 3) * a.Direction;
                    var prevD = (b.Value - 3) * b.Direction;
                    if (curD * prevD < 0 && Math.Abs(curD - prevD) >= 2.5) sameItemFlips++;
                }
            }
            ev.ReversalAxes = reversalAxes;
            ev.SameItemOverlap = sameItemOverlap;
            ev.SameItemFlips = sameItemFlips;

            var erratic = extremeFlips >= 2 || ev.HalfReversal || sameItemFlips >= 2;
            var crossRule = ev.Rapid && baselineSession != null && reversalAxes >= 2 && erratic;

            // ---- 3) 汇总结果 ----
            if (rapidRule) result.Codes.Add(CodeRapidContradiction);
            if (crossRule) result.Codes.Add(CodeCrossSessionAnomaly);
            result.ShouldTerminate = result.Codes.Count > 0;
            ev.Triggered = result.Codes.ToList();
            if (!result.ShouldTerminate) return result;

            if (rapidRule && crossRule)
            {
                result.Title = "短时反差 · 跨场次异常";
                result.Reason = "AI 行为风控在本次作答的短时序列中检测到连续、强烈的极端反差：多个相邻选择在方向校正后落在完全相反的两极，或在很短时间内由一端整体倒向另一端；同时，与上一次有效测评相比，本次作答在极短时间内出现多处方向反转，且伴随明显的反常摆动。";
            }
            else if (rapidRule)
            {
                result.Title = "极端选项反差 · 本次作答";
                result.Reason = "AI 行为风控在本次作答的短时序列中检测到连续、强烈的极端反差：多个相邻选择在方向校正后落在完全相反的两极，或在很短时间内由一端整体倒向另一端，且作答速度明显异常。";
            }
            else
            {
                result.Title = "跨场次作答异常 · 对比历史";
                result.Reason = "AI 行为风控将本次作答与此前一次有效测评对比，发现你在极短时间内出现多处偏好方向反转，并伴随本次作答内部的明显反常摆动（包括与历史题目选择相反或同题强反转）。";
            }
            return result;
        }
    }
}
