using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    /// <summary>
    /// AI 智能体版开始前的「前情探索」。只用于让题目与解读贴合被测试者当前的生活处境，
    /// 不参与任何计分，也不会出现在公开光谱中。所有分组都有「暂不愿透露」选项。
    /// </summary>
    public class MbtiUserContext
    {
        public string? LifeStage { get; set; }
        public string? WorkExperience { get; set; }
        public string? Relationship { get; set; }
        public string? Focus { get; set; }
        public string? Note { get; set; }
        /// <summary>是否已勾选「以上填写来自真实情况」。这是诚实作答的明示确认，不参与计分。</summary>
        public bool TruthConfirmed { get; set; }

        public sealed class Option
        {
            public string Code { get; init; } = "";
            public string Label { get; init; } = "";
            public string Hint { get; init; } = "";
        }

        public const string Undisclosed = "undisclosed";

        public static readonly Option[] LifeStages =
        {
            new() { Code = "student", Label = "在校学生", Hint = "高中 / 大学 / 研究生等" },
            new() { Code = "early", Label = "初入职场", Hint = "工作或实习 0–3 年" },
            new() { Code = "experienced", Label = "职场多年", Hint = "工作 3 年以上" },
            new() { Code = "independent", Label = "自由职业 / 创业 / 间隔期", Hint = "正在探索自己的节奏" },
            new() { Code = "other", Label = "其他", Hint = "以上都不太贴切" },
            new() { Code = Undisclosed, Label = "暂不愿透露", Hint = "我会用更中性的日常情境" }
        };

        public static readonly Option[] WorkExperiences =
        {
            new() { Code = "none", Label = "暂无职场经历", Hint = "还没有正式工作的体验" },
            new() { Code = "intern", Label = "有实习 / 兼职经历", Hint = "接触过一些真实工作场景" },
            new() { Code = "full", Label = "有全职工作经历", Hint = "熟悉职场协作与任务 " },
            new() { Code = Undisclosed, Label = "暂不愿透露", Hint = "我会避开职场情境" }
        };

        public static readonly Option[] Relationships =
        {
            new() { Code = "single", Label = "单身", Hint = "目前没有伴侣" },
            new() { Code = "dating", Label = "恋爱中 / 有伴侣", Hint = "正在一段亲密关系里" },
            new() { Code = "married", Label = "已婚", Hint = "已进入婚姻关系" },
            new() { Code = "other", Label = "其他 / 不便归类", Hint = "按自己的情况来" },
            new() { Code = Undisclosed, Label = "暂不愿透露", Hint = "我会避开伴侣与婚恋情境" }
        };

        public static readonly Option[] Foci =
        {
            new() { Code = "study", Label = "学业与成长", Hint = "课程、考试、社团与未来方向" },
            new() { Code = "career", Label = "工作与职业", Hint = "求职、协作、目标与下一步" },
            new() { Code = "relationship", Label = "亲密关系", Hint = "与伴侣、家人或重要之人的连接" },
            new() { Code = "self", Label = "自我探索", Hint = "我是谁、想要什么、如何自处" },
            new() { Code = "life", Label = "日常生活与家庭", Hint = "生活节奏、家人与此刻的日常" },
            new() { Code = Undisclosed, Label = "暂不愿透露", Hint = "请用更普遍的日常场景" }
        };

        private static string? NormalizeCode(Option[] options, string? raw)
        {
            var code = (raw ?? "").Trim().ToLowerInvariant();
            return options.Any(o => o.Code == code) ? code : null;
        }

        private static string FindLabel(Option[] options, string? code)
        {
            return options.FirstOrDefault(o => o.Code == (code ?? "").Trim().ToLowerInvariant())?.Label ?? "暂不愿透露";
        }

        /// <summary>标准化并清洗可选的补充说明；返回新对象，绝不信任客户端传入的空白/超长文本。</summary>
        public static MbtiUserContext? FromInput(MbtiUserContext? input)
        {
            if (input == null) return null;
            var note = (input.Note ?? "").Trim();
            if (note.Length > 400) note = note[..400];
            // 去掉换行和控制字符，防止在提示词里插入伪指令块。
            note = new string(note.Where(c => !char.IsControl(c)).ToArray());
            if (note.Length > 160) note = note[..160];
            return new MbtiUserContext
            {
                LifeStage = NormalizeCode(LifeStages, input.LifeStage),
                WorkExperience = NormalizeCode(WorkExperiences, input.WorkExperience),
                Relationship = NormalizeCode(Relationships, input.Relationship),
                Focus = NormalizeCode(Foci, input.Focus),
                Note = string.IsNullOrWhiteSpace(note) ? null : note,
                TruthConfirmed = input.TruthConfirmed
            };
        }

        /// <summary>校验必选的分组。所有分组都可以用「暂不愿透露」如实作答。</summary>
        public bool Validate(out string? error)
        {
            if (string.IsNullOrWhiteSpace(LifeStage)) { error = "请选择你当前的身份与阶段"; return false; }
            if (string.IsNullOrWhiteSpace(WorkExperience)) { error = "请选择你目前的工作 / 实习经历"; return false; }
            if (string.IsNullOrWhiteSpace(Relationship)) { error = "请选择你目前的感情与婚恋状况"; return false; }
            if (string.IsNullOrWhiteSpace(Focus)) { error = "请选择你此刻最关注的生活场域"; return false; }
            if ((Note ?? "").Length > 160) { error = "补充说明最多 160 字"; return false; }
            if (!TruthConfirmed) { error = "请勾选确认：以上填写来自你的真实情况"; return false; }
            error = null;
            return true;
        }

        public static MbtiUserContext? FromJson(string? json) => MbtiJson.Deserialize<MbtiUserContext>(json);
        public static MbtiUserContext? FromSession(MbtiSession? session) => FromJson(session?.UserContextJson);
        public string ToJson() => MbtiJson.Serialize(this);

        public bool IsStudent => string.Equals(LifeStage, "student", StringComparison.Ordinal);
        public bool IsDatingOrMarried => Relationship is "dating" or "married";

        /// <summary>当前处境是否不适合出现职场/同事/上下级/客户等情境。</summary>
        public bool AvoidWorkScenes =>
            IsStudent || WorkExperience is not ("intern" or "full");

        /// <summary>当前处境是否不适合出现伴侣/婚姻/约会等情境。</summary>
        public bool AvoidRomanceScenes => !IsDatingOrMarried;

        public string LifeStageLabel => FindLabel(LifeStages, LifeStage);
        public string WorkExperienceLabel => FindLabel(WorkExperiences, WorkExperience);
        public string RelationshipLabel => FindLabel(Relationships, Relationship);
        public string FocusLabel => FindLabel(Foci, Focus);

        public string ToSummary()
        {
            return $"{LifeStageLabel} · {WorkExperienceLabel} · {RelationshipLabel} · 关注{FocusLabel}";
        }

        /// <summary>用户数据导出中的前情副本（人类可读标签 + 原始补充）。</summary>
        public object ToExportObject()
        {
            return new
            {
                lifeStage = LifeStageLabel,
                workExperience = WorkExperienceLabel,
                relationship = RelationshipLabel,
                focus = FocusLabel,
                note = Note,
                truthConfirmed = TruthConfirmed,
                summary = ToSummary()
            };
        }

        /// <summary>给管理端 / 报告展示的完整文本（不用于公开）。</summary>
        public string ToAdminText()
        {
            var main = $"身份：{LifeStageLabel}；工作/实习：{WorkExperienceLabel}；感情：{RelationshipLabel}；当前关注：{FocusLabel}";
            if (!string.IsNullOrWhiteSpace(Note)) main += $"；补充：{Note}";
            main += "；已确认如实填写";
            return main;
        }

        private string AvoidanceText()
        {
            var parts = new List<string>();
            if (AvoidWorkScenes) parts.Add("职场/同事/上下级/客户/公司类情境");
            if (AvoidRomanceScenes) parts.Add("伴侣/婚姻/约会/婚育类情境");
            return parts.Count == 0 ? "无特别限制（请贴合其实际身份与经历）" : string.Join("、", parts);
        }

        /// <summary>拼入出题 / 追问 / 报告提示词的前情块。明确要求模型不要复述背景。</summary>
        public string ToPromptBlock(bool includeNote = true)
        {
            var sb = new System.Text.StringBuilder();
            sb.AppendLine("【被测试者当前前情（仅用于适配题目与解读的生活情境，绝不参与计分，也不要直接复述或暴露这些背景）】");
            sb.AppendLine($"- 身份与阶段：{LifeStageLabel}");
            sb.AppendLine($"- 工作 / 实习经历：{WorkExperienceLabel}");
            sb.AppendLine($"- 感情与婚恋状况：{RelationshipLabel}");
            sb.AppendLine($"- 此刻最关注：{FocusLabel}");
            if (includeNote && !string.IsNullOrWhiteSpace(Note))
                sb.AppendLine($"- ta 主动补充的说明（只作为理解其处境的背景，不要照抄原句）：{Note}");
            sb.AppendLine($"- 本题需要避开的情境：{AvoidanceText()}");
            if (AvoidWorkScenes)
            {
                sb.AppendLine("  · 因为 ta 是学生或暂无职场经历：不要出现同事、上司、老板、领导、下属、客户、公司、办公室、开会、绩效、求职、跳槽等职场设定；");
                sb.AppendLine("    请把协作、任务与成长场景写成校园、课堂、社团、小组作业、同学、老师、朋友或家庭日常。可以考察同样的性格倾向，但情境必须在 ta 真正熟悉的生活里。");
            }
            else
            {
                sb.AppendLine("  · ta 有职场/实习经历：可以使用符合其经历的工作、协作、任务情境，也可以使用校园与日常情境；不要默认其一定身处管理岗或已婚。");
            }
            if (AvoidRomanceScenes)
            {
                sb.AppendLine("  · 因为 ta 目前没有伴侣或未透露：不要出现伴侣、恋人、配偶、丈夫/妻子、婚姻、约会、分手、怀孕、育儿等情境；");
                sb.AppendLine("    依恋或人际倾向请用亲近的朋友、家人、信任的人、室友等同样能考察「靠近—疏离」的场景来写。");
            }
            else
            {
                sb.AppendLine("  · ta 有伴侣：可以使用日常的亲密关系情境，但保持尊重、日常、非戏剧化，不预设性别或婚育安排。");
            }
            sb.AppendLine("  · 绝不出现「作为学生/根据你的情况」这类点破背景的表述；题目必须读起来像一道自然、普适的日常陈述。");
            return sb.ToString();
        }

        // 强职场词（仅用于拦截 AI 生成题目；校园里也会出现的「团队/任务/方案/项目」不在此列）。
        private static readonly string[] WorkBlockedWords =
        {
            "同事", "上司", "老板", "领导", "下属", "客户", "职场", "办公室", "公司", "岗位", "职位",
            "简历", "面试", "入职", "加班", "绩效", "业绩", "KPI", "升职", "加薪", "跳槽", "辞职", "裁员",
            "出差", "应酬", "开会", "会议室", "汇报", "年终奖", "部门会议", "工位", "上班"
        };

        // 强婚恋词（仅用于拦截 AI 生成题目；「亲近的人」「朋友」是安全的）。
        private static readonly string[] RomanceBlockedWords =
        {
            "伴侣", "恋人", "爱人", "配偶", "丈夫", "妻子", "男朋友", "女朋友", "男友", "女友",
            "婚姻", "结婚", "已婚", "离婚", "婚育", "育儿", "怀孕", "约会", "恋爱", "分手",
            "前男友", "前女友", "另一半"
        };

        /// <summary>AI 生成题目是否适配用户前情（本地题库则由下面的改写函数适配）。</summary>
        public static bool QuestionFitsContext(string? text, MbtiUserContext? ctx)
        {
            if (string.IsNullOrWhiteSpace(text) || ctx == null) return true;
            if (ctx.AvoidWorkScenes && WorkBlockedWords.Any(w => text.Contains(w, StringComparison.Ordinal))) return false;
            if (ctx.AvoidRomanceScenes && RomanceBlockedWords.Any(w => text.Contains(w, StringComparison.Ordinal))) return false;
            return true;
        }

        private static readonly (string From, string To)[] WorkReplacements =
        {
            ("新同事", "新同学"), ("同事", "同学"), ("团队", "小组"), ("部门", "班级"), ("公司", "学校"),
            ("领导", "老师"), ("上司", "老师"), ("老板", "老师"), ("客户", "同学"), ("职场", "校园"),
            ("办公室", "教室"), ("开会讨论", "小组讨论"), ("会议讨论", "小组讨论"), ("开会", "小组讨论"), ("会议", "小组讨论"), ("下班前", "放学前"),
            ("下班", "放学"), ("加班", "熬夜"), ("出差", "外出学习"), ("岗位", "角色"), ("职位", "角色"),
            ("简历", "自我介绍"), ("面试", "当面交流"), ("业绩", "成绩"), ("绩效", "成绩"),
            ("升职", "获得成长"), ("加薪", "获得认可"), ("跳槽", "换环境"), ("辞职", "离开"),
            ("裁员", "人员调整"), ("应酬", "聚会"), ("新项目", "新活动"), ("项目", "活动"),
            ("工作任务", "学习任务"), ("临时任务", "临时安排"), ("新任务", "新的学习任务"),
            ("分配任务", "分配学习任务"), ("任务", "作业"), ("方案", "作业"), ("汇报", "分享"),
            ("工作", "学习"), ("分配学习作业", "分配作业")
        };

        private static readonly (string From, string To)[] RomanceReplacements =
        {
            ("男朋友", "亲近的人"), ("女朋友", "亲近的人"), ("前男友", "亲近的人"), ("前女友", "亲近的人"),
            ("男友", "亲近的人"), ("女友", "亲近的人"), ("另一半", "亲近的人"), ("伴侣", "亲近的人"),
            ("恋人", "亲近的人"), ("爱人", "亲近的人"), ("配偶", "亲近的人"), ("丈夫", "亲近的人"),
            ("妻子", "亲近的人"), ("婚姻", "长久关系"), ("结婚", "共同生活"), ("已婚", "有伴侣"),
            ("离婚", "分开"), ("婚育", "家庭"), ("育儿", "照顾家人"), ("怀孕", "身体变化"),
            ("约会", "见面"), ("恋爱", "相处"), ("分手", "闹别扭")
        };

        /// <summary>
        /// 本地题库（AI 兜底 / 标准版）的轻量情境改写：保持测量方向与语义不变，只把不合适的情境换成更贴近的前景。
        /// 例：学生把「同事」读成「同学」、「新项目」读成「新活动」；无伴侣者把「伴侣」读成「亲近的人」。
        /// </summary>
        public static string AdaptBankText(string? text, MbtiUserContext? ctx)
        {
            if (string.IsNullOrWhiteSpace(text) || ctx == null) return text ?? "";
            var t = text;
            if (ctx.AvoidRomanceScenes)
                foreach (var (from, to) in RomanceReplacements) t = t.Replace(from, to, StringComparison.Ordinal);
            if (ctx.AvoidWorkScenes)
                foreach (var (from, to) in WorkReplacements) t = t.Replace(from, to, StringComparison.Ordinal);
            return t;
        }

        /// <summary>报告事实块：只放最小必要信息，供 AI 解读贴合前情。</summary>
        public object ToReportFacts()
        {
            return new
            {
                lifeStage = LifeStageLabel,
                workExperience = WorkExperienceLabel,
                relationship = RelationshipLabel,
                focus = FocusLabel,
                note = Note,
                truthConfirmed = TruthConfirmed,
                avoidWorkScenes = AvoidWorkScenes,
                avoidRomanceScenes = AvoidRomanceScenes
            };
        }
    }
}
