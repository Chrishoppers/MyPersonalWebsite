using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    public static class MbtiClock
    {
        private static readonly TimeZoneInfo ChinaTz = FindChinaTz();

        private static TimeZoneInfo FindChinaTz()
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById("Asia/Shanghai"); }
            catch
            {
                try { return TimeZoneInfo.FindSystemTimeZoneById("China Standard Time"); }
                catch { return TimeZoneInfo.CreateCustomTimeZone("CST", TimeSpan.FromHours(8), "China Standard Time", "CST"); }
            }
        }

        public static DateTime UtcNow => DateTime.UtcNow;

        public static DateTime AsUtc(DateTime value)
        {
            return value.Kind switch
            {
                DateTimeKind.Utc => value,
                DateTimeKind.Local => value.ToUniversalTime(),
                _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
            };
        }

        public static DateTime ToChina(DateTime utc)
        {
            return TimeZoneInfo.ConvertTimeFromUtc(AsUtc(utc), ChinaTz);
        }

        public static string FormatChina(DateTime? utc, string format = "yyyy-MM-dd HH:mm")
        {
            if (!utc.HasValue) return "—";
            return ToChina(utc.Value).ToString(format);
        }

        public static string FormatChinaDate(DateTime? utc)
        {
            if (!utc.HasValue) return "—";
            return ToChina(utc.Value).ToString("yyyy年M月d日");
        }

        public static string ToIsoChina(DateTime? utc)
        {
            if (!utc.HasValue) return "";
            var china = new DateTimeOffset(ToChina(utc.Value), TimeSpan.FromHours(8));
            return china.ToString("yyyy-MM-ddTHH:mm:sszzz");
        }

        /// <summary>当前自然周的起点：北京时间周一 00:00 对应的 UTC 时间。</summary>
        public static DateTime WeekStartUtc(DateTime utcNow)
        {
            var chinaNow = ToChina(utcNow);
            var daysSinceMonday = ((int)chinaNow.DayOfWeek + 6) % 7; // Monday=0 ... Sunday=6
            var mondayChina = chinaNow.Date.AddDays(-daysSinceMonday);
            return TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(mondayChina, DateTimeKind.Unspecified), ChinaTz);
        }

        public static DateTime ChinaDateTimeToUtc(DateTime chinaLocal)
        {
            return TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(chinaLocal, DateTimeKind.Unspecified), ChinaTz);
        }
    }

    public sealed class MbtiAxisMeta
    {
        public string Axis { get; init; } = "";
        public string Label { get; init; } = "";
        public string Left { get; init; } = "";
        public string Right { get; init; } = "";
        public string LeftPole { get; init; } = "";
        public string RightPole { get; init; } = "";
        public string LeftName { get; init; } = "";
        public string RightName { get; init; } = "";
        public string LeftSummary { get; init; } = "";
        public string RightSummary { get; init; } = "";
        public string FacetNames { get; init; } = "";
    }

    public static class MbtiCatalog
    {
        public const string ModeStandard = "standard";
        public const string ModeFull = "full";
        public const string ModeAi = "ai";

        public const double BorderlineMargin = 8.5; // 42%–58% 视为接近两端之中
        public const int LikertMin = 1;
        public const int LikertMax = 5;

        public static readonly string[] LikertLabels =
        {
            "", "非常不同意", "比较不同意", "中立", "比较同意", "非常同意"
        };

        public static readonly string[] LikertSubLabels =
        {
            "", "完全不像我", "不太像我", "说不清 / 一半一半", "比较像我", "非常像我"
        };

        public static readonly IReadOnlyList<MbtiAxisMeta> Axes = new List<MbtiAxisMeta>
        {
            new()
            {
                Axis = "EI", Label = "能量朝向", Left = "外向 E", Right = "内向 I",
                LeftPole = "E", RightPole = "I", LeftName = "外向", RightName = "内向",
                LeftSummary = "你倾向于从人群、互动与外部刺激中汲取能量，想法常常在表达中成形。",
                RightSummary = "你倾向于在独处与内在世界中恢复能量，先在心里酝酿，再选择性地表达。",
                FacetNames = "社交能量 · 表达方式 · 独处恢复 · 关系节奏"
            },
            new()
            {
                Axis = "SN", Label = "信息感知", Left = "实感 S", Right = "直觉 N",
                LeftPole = "S", RightPole = "N", LeftName = "实感", RightName = "直觉",
                LeftSummary = "你更信任具体经验与可验证的事实，擅长把想法落成可触摸的细节。",
                RightSummary = "你更关注可能性、隐喻与事物之间的联系，习惯从局部看见更大的图景。",
                FacetNames = "信息偏好 · 想象联想 · 现实落地 · 未来视野"
            },
            new()
            {
                Axis = "TF", Label = "决策方式", Left = "思考 T", Right = "情感 F",
                LeftPole = "T", RightPole = "F", LeftName = "思考", RightName = "情感",
                LeftSummary = "你做决定时优先考虑逻辑一致性、因果与客观标准，习惯先把问题拆清楚。",
                RightSummary = "你做决定时优先考虑价值、关系与人的感受，希望结论既合理也不伤及连接。",
                FacetNames = "决策依据 · 冲突处理 · 共情表达 · 原则边界"
            },
            new()
            {
                Axis = "JP", Label = "生活态度", Left = "判断 J", Right = "知觉 P",
                LeftPole = "J", RightPole = "P", LeftName = "判断", RightName = "知觉",
                LeftSummary = "你喜欢有掌控感的生活：计划、期限与明确的决定让你安心。",
                RightSummary = "你喜欢有弹性的生活：保持选项开放、随机应变让你更自在。",
                FacetNames = "计划组织 · 确定性需求 · 应变弹性 · 秩序边界"
            }
        };

        public static readonly Dictionary<string, string> TypeNames = new()
        {
            ["INTJ"] = "建筑师", ["INTP"] = "逻辑学家", ["ENTJ"] = "指挥官", ["ENTP"] = "辩论家",
            ["INFJ"] = "提倡者", ["INFP"] = "调停者", ["ENFJ"] = "主人公", ["ENFP"] = "竞选者",
            ["ISTJ"] = "物流师", ["ISFJ"] = "守卫者", ["ESTJ"] = "总经理", ["ESFJ"] = "执政官",
            ["ISTP"] = "鉴赏家", ["ISFP"] = "探险家", ["ESTP"] = "企业家", ["ESFP"] = "表演者"
        };

        public static readonly Dictionary<string, (string Name, string Role, string Desc)> Functions = new()
        {
            ["Ni"] = ("内倾直觉", "主导 / 洞察", "在纷杂信息之下捕捉单一洞见与长远图景"),
            ["Ne"] = ("外倾直觉", "探索 / 联想", "从当下向外发散，看见尚未存在的可能性"),
            ["Si"] = ("内倾实感", "记忆 / 校准", "用过往经验与具体细节校准此刻"),
            ["Se"] = ("外倾实感", "当下 / 行动", "敏锐捕捉现场，用行动与真实世界互动"),
            ["Ti"] = ("内倾思考", "拆解 / 求真", "在内部建立自洽的逻辑框架"),
            ["Te"] = ("外倾思考", "组织 / 落地", "用效率、结构与结果推动事情发生"),
            ["Fi"] = ("内倾情感", "价值 / 真实", "以内在价值罗盘判断什么对自己真正重要"),
            ["Fe"] = ("外倾情感", "共鸣 / 连接", "感知群体气氛，让人与人之间更和谐")
        };

        public static readonly Dictionary<string, string[]> FunctionStacks = new()
        {
            ["INTJ"] = new[] { "Ni", "Te", "Fi", "Se" },
            ["INTP"] = new[] { "Ti", "Ne", "Si", "Fe" },
            ["ENTJ"] = new[] { "Te", "Ni", "Se", "Fi" },
            ["ENTP"] = new[] { "Ne", "Ti", "Fe", "Si" },
            ["INFJ"] = new[] { "Ni", "Fe", "Ti", "Se" },
            ["INFP"] = new[] { "Fi", "Ne", "Si", "Te" },
            ["ENFJ"] = new[] { "Fe", "Ni", "Se", "Ti" },
            ["ENFP"] = new[] { "Ne", "Fi", "Te", "Si" },
            ["ISTJ"] = new[] { "Si", "Te", "Fi", "Ne" },
            ["ISFJ"] = new[] { "Si", "Fe", "Ti", "Ne" },
            ["ESTJ"] = new[] { "Te", "Si", "Ne", "Fi" },
            ["ESFJ"] = new[] { "Fe", "Si", "Ne", "Ti" },
            ["ISTP"] = new[] { "Ti", "Se", "Ni", "Fe" },
            ["ISFP"] = new[] { "Fi", "Se", "Ni", "Te" },
            ["ESTP"] = new[] { "Se", "Ti", "Fe", "Ni" },
            ["ESFP"] = new[] { "Se", "Fi", "Te", "Ni" }
        };

        public static readonly string[] RarityOrder = { "SSR", "SR", "R" };

        // -------- AI 模式计划 --------
        // 返回计划条目（尚不含效度题；服务端会插入效度题）。
        public static List<MbtiPlanEntry> BuildAiContentPlan(int minutes)
        {
            var plan = new List<MbtiPlanEntry>();
            void Mbti(string axis, int dir) => plan.Add(new MbtiPlanEntry { Type = "mbti", Kind = "mbti", System = "MBTI", Axis = axis, Direction = dir });
            void Cross(string system, string target, int dir) => plan.Add(new MbtiPlanEntry { Type = "cross", Kind = "cross", System = system, Target = target, Axis = target, Direction = dir });

            if (minutes >= 15)
            {
                // 12 MBTI + 8 DISC + 6 RIASEC + 6 BIG_N + 6 ATTACH = 38
                Mbti("EI", 1); Mbti("EI", -1); Mbti("EI", 1);
                Mbti("SN", 1); Mbti("SN", -1); Mbti("SN", 1);
                Mbti("TF", 1); Mbti("TF", -1); Mbti("TF", 1);
                Mbti("JP", 1); Mbti("JP", -1); Mbti("JP", 1);
                foreach (var t in new[] { "DISC_D", "DISC_I", "DISC_S", "DISC_C" }) { Cross("DISC", t, 1); Cross("DISC", t, 1); }
                foreach (var t in new[] { "RIASEC_R", "RIASEC_I", "RIASEC_A", "RIASEC_S", "RIASEC_E", "RIASEC_C" }) Cross("RIASEC", t, 1);
                for (int i = 0; i < 6; i++) Cross("BIG_N", "BIG_N", i % 2 == 0 ? 1 : -1);
                for (int i = 0; i < 6; i++) Cross("ATTACH", i < 3 ? "ATTACH_ANX" : "ATTACH_AVOID", i % 3 == 2 ? -1 : 1);
            }
            else if (minutes >= 10)
            {
                // 10 MBTI + 4 DISC + 6 RIASEC + 4 BIG_N + 6 ATTACH = 30
                Mbti("EI", 1); Mbti("EI", -1); Mbti("EI", 1);
                Mbti("SN", 1); Mbti("SN", -1);
                Mbti("TF", 1); Mbti("TF", -1); Mbti("TF", 1);
                Mbti("JP", 1); Mbti("JP", -1);
                foreach (var t in new[] { "DISC_D", "DISC_I", "DISC_S", "DISC_C" }) Cross("DISC", t, 1);
                foreach (var t in new[] { "RIASEC_R", "RIASEC_I", "RIASEC_A", "RIASEC_S", "RIASEC_E", "RIASEC_C" }) Cross("RIASEC", t, 1);
                for (int i = 0; i < 4; i++) Cross("BIG_N", "BIG_N", i % 2 == 0 ? 1 : -1);
                foreach (var t in new[] { "ATTACH_ANX", "ATTACH_ANX", "ATTACH_ANX", "ATTACH_AVOID", "ATTACH_AVOID", "ATTACH_AVOID" })
                {
                    var countSoFar = plan.Count(x => x.Target == t);
                    Cross("ATTACH", t, countSoFar == 2 ? -1 : 1);
                }
            }
            else
            {
                // 8 MBTI + 4 DISC + 6 RIASEC + 2 BIG_N + 2 ATTACH = 22
                Mbti("EI", 1); Mbti("EI", -1);
                Mbti("SN", 1); Mbti("SN", -1);
                Mbti("TF", 1); Mbti("TF", -1);
                Mbti("JP", 1); Mbti("JP", -1);
                foreach (var t in new[] { "DISC_D", "DISC_I", "DISC_S", "DISC_C" }) Cross("DISC", t, 1);
                foreach (var t in new[] { "RIASEC_R", "RIASEC_I", "RIASEC_A", "RIASEC_S", "RIASEC_E", "RIASEC_C" }) Cross("RIASEC", t, 1);
                Cross("BIG_N", "BIG_N", 1); Cross("BIG_N", "BIG_N", -1);
                Cross("ATTACH", "ATTACH_ANX", 1); Cross("ATTACH", "ATTACH_AVOID", 1);
            }
            return plan;
        }

        public static (int coreMin, int minEarlyFinish, string label, string desc) GetAiDurationMeta(int minutes)
        {
            return minutes switch
            {
                5 => (24, 8, "5 分钟 · 光年速写", "约 24 题 · 轻量扫描四维与多体系底色"),
                10 => (32, 12, "10 分钟 · 星轨漫游", "约 32 题 · 兼顾稳定性与跨体系覆盖"),
                15 => (40, 16, "15 分钟 · 深空测绘", "约 40 题 · 更充分的边界辨识与依恋/兴趣采样"),
                _ => (32, 12, "10 分钟 · 星轨漫游", "约 32 题 · 兼顾稳定性与跨体系覆盖")
            };
        }

        public static readonly int[] AiDurations = { 5, 10, 15 };

        public static string ModeLabel(string mode) => mode switch
        {
            ModeStandard => "标准版 · 星轨速测",
            ModeFull => "完整版 · 深空全析",
            ModeAi => "AI 智能体 · 超维共创",
            _ => "人格测评"
        };

        public static string ModeShort(string mode) => mode switch
        {
            ModeStandard => "标准版",
            ModeFull => "完整版",
            ModeAi => "AI 智能体",
            _ => "测评"
        };

        public static string VisibilityLabel(string? visibility) => visibility switch
        {
            "members" => "仅登录用户可见",
            "private" => "仅自己可见",
            _ => "所有人可见"
        };

        public static readonly Dictionary<string, string> VisibilityOptions = new()
        {
            ["public"] = "所有人可见",
            ["members"] = "仅登录用户可见",
            ["private"] = "仅自己可见"
        };

        // -------- 依恋 --------
        public static (string Code, string Name, string Blurb) GetAttachmentStyle(int anxiety, int avoidance)
        {
            bool highAnx = anxiety >= 55;
            bool highAvoid = avoidance >= 55;
            if (!highAnx && !highAvoid)
                return ("secure", "安全型", "你较能在亲密与独立之间保持弹性，愿意靠近，也允许彼此拥有空间。");
            if (highAnx && !highAvoid)
                return ("anxious", "焦虑型", "你在关系中投入而敏感，渴望稳定的回应；学习自我安抚会让爱更松弛。");
            if (!highAnx && highAvoid)
                return ("avoidant", "回避型", "你重视独立与自我边界，习惯独自消化压力；练习小步表达需要，会让连接更安全。");
            return ("fearful", "矛盾型", "你既渴望深度连接，又本能地保护自己；在稳定、可预测的关系里，你会慢慢放下戒备。");
        }

        public static readonly Dictionary<string, string> HollandNames = new()
        {
            ["R"] = "现实型", ["I"] = "研究型", ["A"] = "艺术型",
            ["S"] = "社会型", ["E"] = "企业型", ["C"] = "常规型"
        };

        public static readonly Dictionary<string, string> HollandDesc = new()
        {
            ["R"] = "喜欢动手、器械、户外与看得见的成果",
            ["I"] = "喜欢分析、研究、解谜与追问原理",
            ["A"] = "喜欢创作、表达、审美与不设限的想象",
            ["S"] = "喜欢倾听、教导、照护与帮助他人成长",
            ["E"] = "喜欢影响、说服、领导与推动结果",
            ["C"] = "喜欢秩序、数据、规则与稳定可靠"
        };

        public static readonly Dictionary<string, string> DiscNames = new()
        {
            ["D"] = "掌控型 D", ["I"] = "影响型 I", ["S"] = "稳健型 S", ["C"] = "严谨型 C"
        };

        public static readonly Dictionary<string, string> DiscDesc = new()
        {
            ["D"] = "目标导向，果断直接，喜欢掌控局面与快速推进",
            ["I"] = "热情外放，善于感染与连接，从人和表达中获得能量",
            ["S"] = "耐心稳定，重视关系与节奏，是团队的定海神针",
            ["C"] = "重视准确、逻辑与品质，习惯用标准和细节说话"
        };

        public static readonly Dictionary<string, string> EnneagramNames = new()
        {
            ["1"] = "完美主义者", ["2"] = "助人者", ["3"] = "成就者", ["4"] = "浪漫主义者", ["5"] = "观察者",
            ["6"] = "忠诚者", ["7"] = "享乐主义者", ["8"] = "挑战者", ["9"] = "和平缔造者"
        };

        public static readonly Dictionary<string, string> EnneagramEssence = new()
        {
            ["1"] = "以原则与改进为锚，希望把事做对、把世界变好",
            ["2"] = "以关系与付出为锚，渴望被需要、被真心看见",
            ["3"] = "以目标与认可为锚，擅长把潜力变成可见成果",
            ["4"] = "以真实与独特为锚，渴望深度、意义与不可替代",
            ["5"] = "以理解与边界为锚，用知识与观察获得安全感",
            ["6"] = "以安全与承诺为锚，谨慎而忠诚，习惯预演风险",
            ["7"] = "以自由与新鲜为锚，用可能性与热情对抗沉重",
            ["8"] = "以力量与自主为锚，敢于保护、掌控与直面冲突",
            ["9"] = "以和谐与安宁为锚，善于包容，也容易忽略自己"
        };

        // MBTI → 九型 Top3（倾向启发式；AI 模式下 AI 可进一步润色解读）
        public static readonly Dictionary<string, string[]> EnneagramMap = new()
        {
            ["INTJ"] = new[] { "5w6:84", "1w9:72", "8w9:63" },
            ["INTP"] = new[] { "5w4:88", "9w8:68", "4w5:62" },
            ["ENTJ"] = new[] { "8w7:86", "3w4:78", "1w9:64" },
            ["ENTP"] = new[] { "7w8:86", "3w2:68", "5w4:62" },
            ["INFJ"] = new[] { "4w5:82", "1w9:74", "2w1:63" },
            ["INFP"] = new[] { "4w5:86", "9w1:74", "6w5:62" },
            ["ENFJ"] = new[] { "2w3:86", "3w2:74", "1w2:62" },
            ["ENFP"] = new[] { "7w6:86", "4w5:68", "2w3:62" },
            ["ISTJ"] = new[] { "1w9:86", "6w5:78", "5w4:60" },
            ["ISFJ"] = new[] { "6w5:82", "2w1:78", "9w1:65" },
            ["ESTJ"] = new[] { "3w2:82", "8w7:76", "1w9:72" },
            ["ESFJ"] = new[] { "2w3:86", "6w7:72", "3w2:65" },
            ["ISTP"] = new[] { "5w6:82", "8w9:74", "9w8:64" },
            ["ISFP"] = new[] { "4w5:80", "9w1:74", "6w5:62" },
            ["ESTP"] = new[] { "8w7:84", "7w8:78", "3w2:64" },
            ["ESFP"] = new[] { "7w6:84", "2w3:74", "3w2:62" }
        };

        public static string BoarderLabelForVisibility(string visibility) => VisibilityLabel(visibility);
    }
}
