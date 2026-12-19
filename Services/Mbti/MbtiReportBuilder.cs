using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    /// <summary>
    /// 本地心象推演引擎：把结构化分数编织成完整、可独立交付的深度报告。
    /// 即使未配置大模型密钥，标准版/完整版/AI 智能体版也能生成高质量解读；
    /// 配置密钥时由 MbtiService 在此基础上叠加实时大模型润色。
    /// </summary>
    public class MbtiReportBuilder
    {
        private readonly MbtiQuestionBank _bank;

        public MbtiReportBuilder(MbtiQuestionBank bank)
        {
            _bank = bank;
        }

        public MbtiReport Build(
            MbtiSession session,
            MbtiScoreOutcome outcome,
            List<MbtiAnswer> answers,
            List<MbtiFollowUpNote> followUpNotes,
            MbtiTypeProfile profile,
            bool includeSystems)
        {
            var type = outcome.MbtiType;
            var modeAi = session.Mode == MbtiCatalog.ModeAi;
            var validity = outcome.Validity;
            validity.AdjustedDimensions = followUpNotes.Select(n => n.Axis).ToList();

            var report = new MbtiReport
            {
                Version = "1.0",
                PublicId = session.PublicId,
                Username = session.Username,
                Mode = session.Mode,
                ModeLabel = MbtiCatalog.ModeLabel(session.Mode),
                GeneratedAt = MbtiClock.ToChina(DateTime.UtcNow).ToString("yyyy年M月d日 HH:mm"),
                Engine = session.Engine,
                EngineLabel = session.Engine == "deepseek"
                    ? "DeepSeek 深度共创"
                    : (modeAi ? "心象推演引擎 · 本地智能体" : "心象推演引擎"),
                Headline = modeAi
                    ? $"穿过六重镜像，你是「{profile.Title}」"
                    : $"在星图中央，你是「{profile.Title}」",
                Validity = validity,
                FollowUpNotes = followUpNotes,
                Tags = BuildTags(profile, session.Mode),
                Disclaimer = "本报告仅供自我探索与沟通参考，不构成心理/医疗诊断，也不应作为招聘、录取、信贷、保险等高风险决策的依据。AI 生成内容可能存在偏差，请结合真实生活体验审慎阅读。"
            };

            var dims = BuildDimensions(outcome, answers, followUpNotes, validity);
            report.Mbti = new MbtiTypeReport
            {
                Type = type,
                TypeName = MbtiCatalog.TypeNames.GetValueOrDefault(type, "探索者"),
                Title = profile.Title,
                Subtitle = modeAi ? $"{type} · 全维探索者" : $"{type} · 星图旅人",
                Rarity = profile.Rarity,
                RarityLabel = string.IsNullOrWhiteSpace(profile.RarityLabel) ? $"{profile.Rarity} · 独特星核" : profile.RarityLabel,
                Tagline = profile.Tagline,
                Essence = profile.Essence,
                Quote = profile.Quote,
                Keywords = profile.Keywords,
                Strengths = profile.Strengths,
                Blindspots = profile.Blindspots,
                Growth = profile.Growth,
                WorkStyle = profile.WorkStyle,
                Relationships = profile.Relationships,
                Dimensions = dims,
                FunctionStack = BuildFunctionStack(type)
            };

            report.Summary = BuildSummary(profile, dims, modeAi);
            report.Portrait = BuildPortrait(profile, dims, outcome, modeAi);
            report.Chapters = profile.Chapters?.Select(c => new MbtiChapter { Icon = c.Icon, Title = c.Title, Content = c.Content }).ToList()
                              ?? new List<MbtiChapter>();

            if (includeSystems)
                report.Systems = BuildSystems(outcome, type);

            return report;
        }

        private static List<string> BuildTags(MbtiTypeProfile profile, string mode)
        {
            var tags = new List<string>();
            if (profile.Keywords != null) tags.AddRange(profile.Keywords.Take(3));
            tags.Add(MbtiCatalog.ModeShort(mode));
            if (mode == MbtiCatalog.ModeAi) tags.Add("全维星图");
            return tags.Distinct().ToList();
        }

        private static List<MbtiFunctionItem> BuildFunctionStack(string type)
        {
            var codes = MbtiCatalog.FunctionStacks.GetValueOrDefault(type, new[] { "Ni", "Te", "Fi", "Se" });
            var roles = new[] { "主导功能", "辅助功能", "第三功能", "劣势功能" };
            var list = new List<MbtiFunctionItem>();
            for (var i = 0; i < codes.Length; i++)
            {
                var f = MbtiCatalog.Functions.GetValueOrDefault(codes[i], (Name: "功能", Role: "", Desc: ""));
                list.Add(new MbtiFunctionItem
                {
                    Code = codes[i],
                    Name = f.Name,
                    Role = roles[Math.Min(i, roles.Length - 1)],
                    Description = f.Desc
                });
            }
            return list;
        }

        private static int FacetPercent(List<MbtiAnswer> answers, string axis, string facet, double conf)
        {
            double raw = 0, den = 0;
            foreach (var a in answers.Where(a => a.System == "MBTI" && a.Axis == axis && !a.IsAttention && !a.IsFollowUp && a.Facet == facet))
            {
                var w = (double)a.Weight;
                raw += (a.Value - 3) * a.Direction * w;
                den += 2 * w;
            }
            if (den <= 0) return 50;
            return (int)Math.Round(Math.Clamp(50 + 50 * raw / den * conf, 0, 100), MidpointRounding.AwayFromZero);
        }

        private static List<MbtiDimensionReport> BuildDimensions(
            MbtiScoreOutcome outcome,
            List<MbtiAnswer> answers,
            List<MbtiFollowUpNote> followUpNotes,
            MbtiValidityReport validity)
        {
            var followed = followUpNotes.Select(n => n.Axis).ToHashSet();
            var result = new List<MbtiDimensionReport>();

            foreach (var meta in MbtiCatalog.Axes)
            {
                var left = outcome.AxisLeftPercent.GetValueOrDefault(meta.Axis, 50);
                var right = 100 - left;
                var prefFirst = left >= 50;
                var pref = prefFirst ? meta.LeftPole : meta.RightPole;
                var prefName = prefFirst ? meta.LeftName : meta.RightName;
                var clarity = Math.Abs(left - 50) * 2;
                var wasFollowed = followed.Contains(meta.Axis);
                var borderline = wasFollowed || clarity <= 10;

                string clarityText;
                if (clarity >= 66) clarityText = "这一偏好相对清晰，通常会在多数场景中稳定出现。";
                else if (clarity >= 40) clarityText = "这一偏好较为明确，但在高压或陌生情境下，你也会调用另一面的能力。";
                else if (clarity >= 20) clarityText = "你在这两端之间保持弹性，更像是在不同情境中主动切换，而不是被单一标签定义。";
                else clarityText = "两端在你身上几乎等量共存，这是一种可贵的流动性，也意味着它更容易随环境而变。";

                var summary = $"你在「{meta.Label}」上更偏向 {prefName}（{pref}，{Math.Max(left, right)}%）。" +
                              (prefFirst ? meta.LeftSummary : meta.RightSummary) + clarityText;
                if (wasFollowed)
                    summary += " AI 已通过追加情境题对这一边界进行确认。";

                var facetGroups = answers
                    .Where(a => a.System == "MBTI" && a.Axis == meta.Axis && !a.IsFollowUp && !a.IsAttention && !string.IsNullOrWhiteSpace(a.Facet))
                    .GroupBy(a => a.Facet!)
                    .ToList();
                var facets = new List<MbtiFacetScore>();
                foreach (var g in facetGroups)
                {
                    var fLeft = FacetPercent(answers, meta.Axis, g.Key, validity.ConfidenceFactor);
                    facets.Add(new MbtiFacetScore
                    {
                        Name = g.Key,
                        LeftPercent = fLeft,
                        RightPercent = 100 - fLeft,
                        Preference = fLeft >= 50 ? meta.LeftName : meta.RightName,
                        ItemCount = g.Count()
                    });
                }

                result.Add(new MbtiDimensionReport
                {
                    Axis = meta.Axis,
                    Label = meta.Label,
                    Left = meta.Left,
                    Right = meta.Right,
                    LeftPercent = left,
                    RightPercent = right,
                    Preference = pref,
                    PreferenceLabel = $"{prefName} {pref}",
                    Clarity = clarity,
                    IsBorderline = borderline,
                    FollowUpAsked = wasFollowed,
                    Summary = summary,
                    FacetNote = meta.FacetNames,
                    Facets = facets
                });
            }
            return result;
        }

        private static string BuildSummary(MbtiTypeProfile profile, List<MbtiDimensionReport> dims, bool modeAi)
        {
            var strongest = dims.OrderByDescending(d => d.Clarity).First();
            var mostBalanced = dims.OrderBy(d => d.Clarity).First();
            var core = $"{profile.Tagline} {profile.Essence}";
            var pattern = $"四维坐标显示，你最鲜明的倾向落在「{strongest.Label}」的 {strongest.PreferenceLabel} 一侧" +
                          (strongest.Clarity >= 40 ? "，它像一束稳定的主光，塑造了你理解世界与做决定的方式。" : "。") +
                          $"而「{mostBalanced.Label}」则更接近两端之间，让你在不同场景里拥有切换的余地。";
            var extra = modeAi
                ? "这一次，AI 智能体还把作答延展到大五、DISC、霍兰德与依恋风格，让「你是怎样的人」不再只是一组字母，而是一张多维星图。"
                : "你的每一次选择都不是标准答案，而是此刻真实的偏好；把它当作认识自己的入口，而不是限制自己的边框。";
            return core + pattern + extra;
        }

        private static string BuildPortrait(MbtiTypeProfile profile, List<MbtiDimensionReport> dims, MbtiScoreOutcome outcome, bool modeAi)
        {
            var strength1 = profile.Strengths.FirstOrDefault() ?? "在你在意的事情上保持深度投入";
            var strength2 = profile.Strengths.Skip(1).FirstOrDefault() ?? "把复杂的问题梳理成可行动的路径";
            var blind1 = profile.Blindspots.FirstOrDefault() ?? "在照顾他人之前，先记得照顾自己的感受";
            var growth1 = profile.Growth.FirstOrDefault() ?? "把想清楚的事落成一个足够小的下一步";
            var text = $"如果把你此刻的状态画成一幅星图，{profile.Essence} 你最自然的发力点，在于{strength1}，也在于{strength2}。" +
                       $"这让你在需要{DescribePreference(dims)}的场合里，很容易成为那个被信任的人。";
            if (modeAi)
                text += "多体系结果进一步显示，你的行为风格、兴趣驱动与关系模式并不是各自孤立的，它们与四维偏好互相呼应。";
            text += $"当然，光芒也有它的背面：{blind1}。成长不必推倒重来，{growth1}——试试看，从一个微小的动作开始。";
            return text;
        }

        private static string DescribePreference(List<MbtiDimensionReport> dims)
        {
            var parts = new List<string>();
            foreach (var d in dims.OrderByDescending(x => x.Clarity).Take(2))
            {
                parts.Add(d.Axis switch
                {
                    "EI" => d.Preference == "E" ? "连接与表达" : "专注与深度思考",
                    "SN" => d.Preference == "S" ? "把细节落到现实" : "看见可能性与远景",
                    "TF" => d.Preference == "T" ? "厘清逻辑与标准" : "照顾人的感受与价值",
                    "JP" => d.Preference == "J" ? "建立秩序与推进计划" : "灵活应变与探索选项",
                    _ => "稳定发挥"
                });
            }
            return string.Join("、", parts);
        }

        // ============================================================
        // 多体系交叉推演
        // ============================================================

        private static MbtiSystemsReport BuildSystems(MbtiScoreOutcome outcome, string mbtiType)
        {
            return new MbtiSystemsReport
            {
                BigFive = BuildBigFive(outcome),
                Disc = BuildDisc(outcome),
                Enneagram = BuildEnneagram(mbtiType),
                Holland = BuildHolland(outcome),
                Attachment = BuildAttachment(outcome)
            };
        }

        private static int AxisVal(MbtiScoreOutcome o, string axis) => o.AxisLeftPercent.GetValueOrDefault(axis, 50);
        private static int CrossVal(MbtiScoreOutcome o, string key) => o.CrossPercent.GetValueOrDefault(key, 50);

        private static MbtiBigFiveReport BuildBigFive(MbtiScoreOutcome o)
        {
            var e = AxisVal(o, "EI");
            var openness = 100 - AxisVal(o, "SN");
            var agree = 100 - AxisVal(o, "TF");
            var consc = AxisVal(o, "JP");
            var n = CrossVal(o, "BIG_N");
            var traits = new List<MbtiTraitScore>
            {
                new() { Key = "O", Label = "开放性", Value = openness, Blurb = openness >= 55 ? "好奇心与想象力旺盛，乐于靠近新观点、新审美与不确定的可能。" : "更信任具体经验与熟悉路径，擅长把抽象想法落成可执行的细节。" },
                new() { Key = "C", Label = "尽责性", Value = consc, Blurb = consc >= 55 ? "自律、有计划，重视承诺与完成度；压力大时也要小心对自己过于严格。" : "灵活随性，能拥抱变化；在需要长期结构时，可借助外部节奏来托住自己。" },
                new() { Key = "E", Label = "外向性", Value = e, Blurb = e >= 55 ? "从互动中充电，主动表达、乐于进入人群；热闹之后记得给自己留恢复空间。" : "在安静中恢复，偏好深度交流；你的能量来自内在世界，而不是持续的热闹。" },
                new() { Key = "A", Label = "宜人性", Value = agree, Blurb = agree >= 55 ? "共情与合作倾向强，愿意照顾他人的感受；把边界说清楚，善良才能长久。" : "更看重客观与直接，敢于提出异议；柔软的表达会让你的真话更容易被听见。" },
                new() { Key = "N", Label = "情绪敏感性", Value = n, Blurb = n >= 55 ? "感受细腻、对压力较敏感，能捕捉细微的情绪与风险；稳定的小习惯会帮你安放波动。" : "情绪相对稳定、恢复力好，压力下仍能保持冷静；也别忘了允许自己偶尔脆弱。" }
            };
            var highest = traits.OrderByDescending(t => t.Value).First();
            var lowest = traits.OrderBy(t => t.Value).First();
            var summary = $"你的大五轮廓以「{highest.Label}」最为突出（{highest.Value}%），而「{lowest.Label}」相对内敛（{lowest.Value}%）。" +
                          $"这意味着你更习惯以{highest.Key switch { "O" => "探索与想象", "C" => "秩序与完成", "E" => "互动与表达", "A" => "共情与合作", _ => "敏锐的感受力" }}的方式与世界相处，" +
                          $"在{lowest.Key switch { "O" => "熟悉而具体的日常", "C" => "灵活多变的节奏", "E" => "安静而深度的空间", "A" => "直接而坦诚的沟通", _ => "平稳可预期的环境" }}里会更有余裕。";
            return new MbtiBigFiveReport
            {
                Traits = traits,
                Summary = summary,
                Note = "大五结果由本次 MBTI 四维与情绪反应性题项交叉映射而成，用于提供额外视角，并非 NEO-PI-R 等标准大五量表。分数为相对倾向（0–100），不是能力高低。"
            };
        }

        private static MbtiDiscReport BuildDisc(MbtiScoreOutcome o)
        {
            var order = new[] { "D", "I", "S", "C" };
            var scores = order.Select(k => new MbtiTraitScore
            {
                Key = k,
                Label = MbtiCatalog.DiscNames[k],
                Value = CrossVal(o, "DISC_" + k),
                Blurb = MbtiCatalog.DiscDesc[k]
            }).ToList();
            var sorted = scores.OrderByDescending(s => s.Value).ThenBy(s => Array.IndexOf(order, s.Key)).ToList();
            var primary = sorted[0].Key;
            var secondary = sorted[1].Key;
            var contributions = new Dictionary<string, string>
            {
                ["D"] = "你擅长在模糊中拍板、在压力下推进，是天然的破局者。",
                ["I"] = "你擅长点燃气氛、把人和想法连接起来，让事情有人情味地发生。",
                ["S"] = "你擅长托住节奏、让团队有安全感，是关系里的稳定锚点。",
                ["C"] = "你擅长把混乱变成清晰的标准与流程，让品质有据可依。"
            };
            var watchouts = new Dictionary<string, string>
            {
                ["D"] = "快节奏里容易显得强势，给他人留出表达空间，会让推进更顺。",
                ["I"] = "热情与点子很多，记得把承诺落到具体的行动与细节。",
                ["S"] = "稳定可靠，但面对必要变化时，别把“再等等”当作默认选项。",
                ["C"] = "标准清晰，也要允许“足够好”先落地，再在反馈中迭代。"
            };
            var summary = $"你的 DISC 行为风格以 {sorted[0].Label} 为主导，{sorted[1].Label} 为辅助，形成「{primary}{secondary}」组合。" +
                          contributions[primary] + " " + contributions[secondary] + " 需要留意的是：" + watchouts[primary];
            return new MbtiDiscReport
            {
                Styles = scores,
                Primary = primary,
                Secondary = secondary,
                Code = primary + secondary,
                Summary = summary,
                Note = "DISC 反映你在工作、协作与压力情境中的可观察行为风格，不是对人格好坏或能力的评判；环境与角色会显著影响表现。"
            };
        }

        private static MbtiEnneagramReport BuildEnneagram(string mbtiType)
        {
            var mapped = MbtiCatalog.EnneagramMap.GetValueOrDefault(mbtiType, new[] { "9w1:72", "6w5:66", "4w5:60" });
            var top = new List<MbtiEnneagramItem>();
            foreach (var raw in mapped.Take(3))
            {
                var parts = raw.Split(':');
                var codeWing = parts[0];
                var code = codeWing.Length > 0 ? codeWing[..1] : "9";
                var wing = codeWing.Length > 1 ? codeWing[1..] : "w1";
                var score = parts.Length > 1 && int.TryParse(parts[1], out var s) ? s : 65;
                top.Add(new MbtiEnneagramItem
                {
                    Code = code,
                    Wing = wing,
                    Name = MbtiCatalog.EnneagramNames.GetValueOrDefault(code, "探索者"),
                    Score = score,
                    Summary = MbtiCatalog.EnneagramEssence.GetValueOrDefault(code, "")
                });
            }
            var first = top[0];
            var second = top[1];
            var summary = $"你的核心动机更接近 {first.Code} 号「{first.Name}」（{first.Code}{first.Wing}）：{first.Summary}。" +
                          $"{second.Code} 号「{second.Name}」作为次要倾向，为你的性格添上另一层底色：{second.Summary}。";
            return new MbtiEnneagramReport
            {
                Top = top,
                Summary = summary,
                Note = "九型人格倾向由本次作答的动机模式与 MBTI 结果综合推演，属于启发式参考，并非标准九型人格量表（如 RHETI）的结果，请勿据此给自己或他人贴标签。"
            };
        }

        private static MbtiHollandReport BuildHolland(MbtiScoreOutcome o)
        {
            var order = new[] { "R", "I", "A", "S", "E", "C" };
            var scores = order.Select(k => new MbtiTraitScore
            {
                Key = k,
                Label = MbtiCatalog.HollandNames[k],
                Value = CrossVal(o, "RIASEC_" + k),
                Blurb = MbtiCatalog.HollandDesc[k]
            }).ToList();
            var sorted = scores.OrderByDescending(s => s.Value).ThenBy(s => Array.IndexOf(order, s.Key)).ToList();
            var code = string.Concat(sorted.Take(3).Select(s => s.Key));
            var topNames = string.Join("、", sorted.Take(3).Select(s => s.Label));
            var summary = $"你的霍兰德兴趣代码为 {code}：{topNames}。" +
                          $"{sorted[0].Label}是你最自然的兴趣落点——{sorted[0].Blurb}；{sorted[1].Label}则提供了第二重动力——{sorted[1].Blurb}。" +
                          "在既能用到这两种兴趣、又允许你保留自主空间的环境里，你更容易进入心流。";
            return new MbtiHollandReport
            {
                Types = scores,
                Code = code,
                Summary = summary,
                Note = "霍兰德兴趣结果来自本次少量兴趣题项的快速采样，适合用来启发职业与学习方向的探索，不替代完整的 SDS 职业兴趣量表或专业生涯咨询。"
            };
        }

        private static MbtiAttachmentReport BuildAttachment(MbtiScoreOutcome o)
        {
            var anxiety = CrossVal(o, "ATTACH_ANX");
            var avoidance = CrossVal(o, "ATTACH_AVOID");
            var style = MbtiCatalog.GetAttachmentStyle(anxiety, avoidance);
            var tip = style.Code switch
            {
                "secure" => "保持这份弹性：继续用清晰表达与稳定回应滋养关系，同时尊重彼此的独处需要。",
                "anxious" => "试着在焦虑升起时先命名感受，再提出具体请求；把“你是不是不爱我”换成“我现在有点不安，能抱抱我吗”。",
                "avoidant" => "从低风险的小暴露开始：分享一件今天的烦心事，或告诉对方你需要多久独处再回来。",
                _ => "在安全、可预测的关系里做小步练习：表达一个需要，也给对方一次回应你的机会。"
            };
            return new MbtiAttachmentReport
            {
                Style = style.Name,
                Anxiety = anxiety,
                Avoidance = avoidance,
                Summary = $"你的依恋倾向更接近「{style.Name}」。{style.Blurb} 在亲密与独立之间找到属于你的节奏，比给自己贴一个固定标签更重要。{tip}",
                Note = "依恋风格会随关系对象、人生阶段与安全感而流动。本次仅依据少量题项推演焦虑与回避两个维度，不是专业临床评估。"
            };
        }

        // ============================================================
        // 局部 AI 润色支持（供 MbtiService 调用）
        // ============================================================

        public static readonly string[] NarrativeSystemKeys = { "bigFive", "disc", "enneagram", "holland", "attachment" };
    }
}
