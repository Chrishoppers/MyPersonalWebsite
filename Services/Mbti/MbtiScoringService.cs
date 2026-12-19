using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    public class MbtiScoreOutcome
    {
        public Dictionary<string, int> AxisLeftPercent { get; set; } = new();
        public Dictionary<string, int> CrossPercent { get; set; } = new();
        public string MbtiType { get; set; } = "INFJ";
        public MbtiValidityReport Validity { get; set; } = new();
        public int ScorableCount { get; set; }
        public int AttentionCount { get; set; }
        public int AttentionPassed { get; set; }
        public List<string> BorderlineAxes { get; set; } = new();
        public Dictionary<string, double> AxisRawRatio { get; set; } = new();
    }

    /// <summary>
    /// 计分与作答质量（真实度）引擎。
    /// 质量权重完全在服务端依据服务端计时、注意力题与作答规律计算，客户端只上报辅助用时。
    /// 注意：这里的“可信度”是统计意义上的作答质量，不是对用户诚信的法律判断。
    /// </summary>
    public class MbtiScoringService
    {
        public const int VeryFastThresholdMs = 600;
        public const int FastThresholdMs = 1200;
        public const int LongPauseThresholdMs = 180000;

        public MbtiScoreOutcome AnalyzeAndScore(List<MbtiAnswer> answers)
        {
            answers = answers.OrderBy(a => a.Sequence).ToList();
            var outcome = new MbtiScoreOutcome();
            if (answers.Count == 0)
            {
                outcome.Validity = BuildEmptyValidity();
                return outcome;
            }

            // ---------- 1) 重置每道题的质量标记，避免重复分析累积 ----------
            foreach (var a in answers)
            {
                a.Weight = 1.0m;
                a.Flagged = false;
                a.FlagReason = null;
            }

            var scorable = answers.Where(a => !a.IsAttention).ToList();
            var attention = answers.Where(a => a.IsAttention).ToList();
            var notes = new List<string>();
            var tooFastCount = 0;
            var fastCount = 0;
            var longPauseCount = 0;

            // ---------- 2) 单题作答时间 ----------
            foreach (var a in scorable)
            {
                var ms = Math.Max(0, a.ResponseMs);
                if (ms < VeryFastThresholdMs)
                {
                    a.Weight = 0.25m;
                    a.Flagged = true;
                    AppendFlag(a, "too_fast");
                    tooFastCount++;
                }
                else if (ms < FastThresholdMs)
                {
                    a.Weight = 0.65m;
                    a.Flagged = true;
                    AppendFlag(a, "fast");
                    fastCount++;
                }
                else if (ms > LongPauseThresholdMs)
                {
                    a.Weight = 0.8m;
                    a.Flagged = true;
                    AppendFlag(a, "long_pause");
                    longPauseCount++;
                }
            }

            // ---------- 3) 注意力校验 ----------
            var attentionPassed = 0;
            foreach (var a in attention)
            {
                var passed = a.ExpectedValue.HasValue && a.Value == a.ExpectedValue.Value;
                if (passed) attentionPassed++;
                else
                {
                    a.Flagged = true;
                    AppendFlag(a, "attention_missed");
                }
                a.Weight = 1.0m;
            }

            // ---------- 4) 连续相同选项 / 直线作答 ----------
            var longestRun = 0;
            var straightlineTriggered = false;
            if (scorable.Count >= 8)
            {
                var run = 1;
                for (var i = 1; i < scorable.Count; i++)
                {
                    if (scorable[i].Value == scorable[i - 1].Value) run++;
                    else run = 1;
                    if (run > longestRun) longestRun = run;
                }
                var dominantCount = scorable.GroupBy(a => a.Value).Max(g => g.Count());
                var runTrigger = Math.Max(8, (int)Math.Ceiling(scorable.Count * 0.25));
                var shareTrigger = Math.Ceiling(scorable.Count * 0.72);
                if (longestRun >= runTrigger || dominantCount >= shareTrigger)
                {
                    straightlineTriggered = true;
                    var flagRunThreshold = Math.Max(5, (int)Math.Ceiling(scorable.Count * 0.12));
                    run = 1;
                    for (var i = 1; i <= scorable.Count; i++)
                    {
                        var same = i < scorable.Count && scorable[i].Value == scorable[i - 1].Value;
                        if (same)
                        {
                            run++;
                        }
                        else
                        {
                            if (run >= flagRunThreshold)
                            {
                                for (var j = i - run; j < i; j++)
                                {
                                    scorable[j].Weight *= 0.55m;
                                    scorable[j].Flagged = true;
                                    AppendFlag(scorable[j], "straightline");
                                }
                            }
                            run = 1;
                        }
                    }
                }
            }

            // ---------- 5) 整体作答变异度（是否几乎全选中立） ----------
            var lowVariance = false;
            double stdDev = 0;
            if (scorable.Count >= 8)
            {
                var centered = scorable.Select(a => (double)(a.Value - 3)).ToList();
                var mean = centered.Average();
                stdDev = Math.Sqrt(centered.Sum(x => (x - mean) * (x - mean)) / centered.Count);
                if (stdDev < 0.45) lowVariance = true;
            }

            // ---------- 6) 汇总可信度 ----------
            var score = 100.0;
            if (attention.Count > 0)
            {
                score -= (attention.Count - attentionPassed) * 18.0;
            }
            if (scorable.Count > 0)
            {
                var tooFastRatio = (double)tooFastCount / scorable.Count;
                var fastRatio = (double)fastCount / scorable.Count;
                score -= Math.Min(35.0, tooFastRatio * 40.0);
                score -= Math.Min(12.0, fastRatio * 15.0);
            }
            if (straightlineTriggered)
            {
                score -= 18.0;
                if (longestRun >= Math.Max(12, (int)Math.Ceiling(scorable.Count * 0.45))) score -= 8.0;
            }
            if (lowVariance) score -= 15.0;

            var avgMs = scorable.Count > 0 ? scorable.Average(a => (double)Math.Max(0, a.ResponseMs)) : 0;
            if (scorable.Count >= 6 && avgMs < 1400) score -= 10.0;

            // 极速完成或全部效度题失败时的上限约束
            if (scorable.Count > 0 && (double)tooFastCount / scorable.Count >= 0.5) score = Math.Min(score, 45.0);
            if (attention.Count > 0 && attentionPassed == 0) score = Math.Min(score, 35.0);

            score = Math.Clamp(score, 15.0, 100.0);
            var validityScore = (int)Math.Round(score, MidpointRounding.AwayFromZero);
            var confidenceFactor = Math.Clamp(0.5 + 0.5 * (validityScore / 100.0), 0.5, 1.0);

            // ---------- 7) 用户可读说明 ----------
            if (attention.Count > 0)
            {
                if (attentionPassed == attention.Count)
                    notes.Add($"注意力校验全部通过（{attentionPassed}/{attention.Count}）。");
                else
                    notes.Add($"注意力校验通过 {attentionPassed}/{attention.Count} 题；未通过的校验题不计入人格分数，但会降低整体可信度。");
            }
            if (tooFastCount > 0)
                notes.Add($"有 {tooFastCount} 题作答时间明显偏短，这些回答的计分权重已下调，避免仓促选择过度影响结果。");
            if (fastCount > 0)
                notes.Add($"有 {fastCount} 题节奏较快，这些回答的权重已适度降低。");
            if (longPauseCount > 0)
                notes.Add($"有 {longPauseCount} 题停留时间较长，可能受到环境或思考中断影响，权重已轻微下调。");
            if (straightlineTriggered)
                notes.Add($"检测到较长连续相同选项（最长连续 {longestRun} 题），相关题目的权重已下调，结果请结合自身感受审慎参考。");
            if (lowVariance)
                notes.Add("作答整体集中在中立区间，偏好信号较弱；建议在更放松、专注的状态下再次探索。");
            if (scorable.Count >= 6 && avgMs < 1400)
                notes.Add("整体作答速度较快，报告更适合作为初步参考，而不是稳定结论。");
            if (notes.Count == 0)
                notes.Add("作答节奏自然，注意力与作答模式表现良好。");

            string label;
            string level;
            if (validityScore >= 85) { label = "高可信"; level = "high"; }
            else if (validityScore >= 70) { label = "中可信"; level = "medium"; }
            else { label = "低可信 · 仅供参考"; level = "low"; }

            outcome.Validity = new MbtiValidityReport
            {
                Score = validityScore,
                Label = label,
                Level = level,
                Notes = notes,
                AttentionPassed = attentionPassed,
                AttentionTotal = attention.Count,
                FastAnswerCount = fastCount,
                VeryFastAnswerCount = tooFastCount,
                LongestSameRun = longestRun,
                AverageResponseMs = Math.Round(avgMs, 0),
                ConfidenceFactor = Math.Round(confidenceFactor, 3)
            };
            outcome.AttentionCount = attention.Count;
            outcome.AttentionPassed = attentionPassed;
            outcome.ScorableCount = scorable.Count;

            // ---------- 8) MBTI 四轴计分 ----------
            foreach (var meta in MbtiCatalog.Axes)
            {
                double raw = 0, denom = 0;
                var axisItems = scorable.Where(a => a.System == "MBTI" && a.Axis == meta.Axis).ToList();
                foreach (var a in axisItems)
                {
                    var itemWeight = a.IsFollowUp ? 1.7 : 1.0;
                    raw += (a.Value - 3) * a.Direction * itemWeight * (double)a.Weight;
                    denom += 2 * itemWeight * (double)a.Weight;
                }
                var ratio = denom > 0 ? raw / denom : 0;
                var pct = 50 + 50 * ratio * confidenceFactor;
                pct = Math.Clamp(pct, 0, 100);
                var left = (int)Math.Round(pct, MidpointRounding.AwayFromZero);
                outcome.AxisLeftPercent[meta.Axis] = left;
                outcome.AxisRawRatio[meta.Axis] = Math.Round(ratio, 4);
                if (Math.Abs(left - 50) <= MbtiCatalog.BorderlineMargin)
                    outcome.BorderlineAxes.Add(meta.Axis);
            }

            // 若有并行数据缺失的轴，按 50% 处理（正常流程不会发生）
            foreach (var meta in MbtiCatalog.Axes)
            {
                if (!outcome.AxisLeftPercent.ContainsKey(meta.Axis)) outcome.AxisLeftPercent[meta.Axis] = 50;
            }

            var letters = new List<string>();
            foreach (var meta in MbtiCatalog.Axes)
            {
                var left = outcome.AxisLeftPercent[meta.Axis];
                letters.Add(left >= 50 ? meta.LeftPole : meta.RightPole);
            }
            outcome.MbtiType = string.Concat(letters);

            // ---------- 9) 交叉体系（AI 模式题项） ----------
            foreach (var scale in CrossScales)
            {
                var system = ScaleSystem(scale);
                double raw = 0, denom = 0;
                foreach (var a in scorable.Where(x => x.System == system))
                {
                    double coef = 0;
                    if (a.Axis == scale) coef = 1.0;
                    else if (system == "DISC" && DiscOpposite(a.Axis) == scale) coef = -0.35;
                    if (coef == 0) continue;
                    raw += (a.Value - 3) * a.Direction * coef * (double)a.Weight;
                    denom += 2 * Math.Abs(coef) * (double)a.Weight;
                }
                var ratio = denom > 0 ? raw / denom : 0;
                var pct = denom > 0 ? 50 + 50 * ratio * confidenceFactor : 50;
                pct = Math.Clamp(pct, 0, 100);
                outcome.CrossPercent[scale] = (int)Math.Round(pct, MidpointRounding.AwayFromZero);
            }

            return outcome;
        }

        public static readonly string[] CrossScales =
        {
            "BIG_N", "DISC_D", "DISC_I", "DISC_S", "DISC_C",
            "RIASEC_R", "RIASEC_I", "RIASEC_A", "RIASEC_S", "RIASEC_E", "RIASEC_C",
            "ATTACH_ANX", "ATTACH_AVOID"
        };

        private static string ScaleSystem(string scale)
        {
            if (scale == "BIG_N") return "BIG_N";
            if (scale.StartsWith("DISC_")) return "DISC";
            if (scale.StartsWith("RIASEC_")) return "RIASEC";
            if (scale.StartsWith("ATTACH_")) return "ATTACH";
            return scale;
        }

        private static string? DiscOpposite(string? axis) => axis switch
        {
            "DISC_D" => "DISC_S",
            "DISC_S" => "DISC_D",
            "DISC_I" => "DISC_C",
            "DISC_C" => "DISC_I",
            _ => null
        };

        private static void AppendFlag(MbtiAnswer answer, string flag)
        {
            if (string.IsNullOrEmpty(answer.FlagReason)) answer.FlagReason = flag;
            else if (!answer.FlagReason.Split(',').Contains(flag)) answer.FlagReason += "," + flag;
        }

        private static MbtiValidityReport BuildEmptyValidity() => new()
        {
            Score = 0,
            Label = "尚无有效作答",
            Level = "low",
            Notes = new List<string>(),
            ConfidenceFactor = 0.5
        };
    }
}
