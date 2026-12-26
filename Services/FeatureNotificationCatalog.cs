using System;
using System.Collections.Generic;
using System.Linq;

namespace MyPersonalWebsite.Services
{
    /// <summary>
    /// 一个功能专属的通知模板。每个 Key 对应一套独立的视觉主题（见 wwwroot/css/feature-notify.css）。
    /// </summary>
    public class FeatureNotificationTemplate
    {
        public string Key { get; set; } = "";
        public string Name { get; set; } = "";
        public string Kicker { get; set; } = "";
        public string Eyebrow { get; set; } = "";
        public string Tagline { get; set; } = "";
        public string Glyph { get; set; } = "";
        public string Title { get; set; } = "";
        public string Message { get; set; } = "";
        public string ActionLabel { get; set; } = "";
        public string ActionUrl { get; set; } = "";
        public string Type { get; set; } = "info";
        /// <summary>无链接静读信笺底部那行小字的文案；普通模板不会用到。</summary>
        public string QuietLabel { get; set; } = "只此一笺 · 无需前往";
        public string ThemeClass => "fn-theme--" + Key;
        /// <summary>为 false 时这是一封纯阅读公告：不渲染行动按钮，点击也不会跳转。</summary>
        public bool HasAction => !string.IsNullOrWhiteSpace(ActionUrl);
    }

    /// <summary>
    /// 管理员“新功能通知”用的功能模板目录。这里只放站内相对路径，发送时由服务端再次校验。
    /// </summary>
    public static class FeatureNotificationCatalog
    {
        public const string FestivalDefaultTitle = "愿你四时安好，岁岁常欢";
        public const string FestivalDefaultMessage = "日子走到这里，值得停一停，把最暖的祝福送给你。\n愿你三餐有味，四季有光；所念皆如愿，所行皆坦途。\n无论此刻身在何处，都有人与你共灯火、共团圆。";

        public static readonly IReadOnlyList<FeatureNotificationTemplate> All = new List<FeatureNotificationTemplate>
        {
            new()
            {
                Key = "mbti", Name = "人格星图", Kicker = "星图更新", Glyph = "✦",
                Eyebrow = "EIDOLON · 人格星图",
                Tagline = "A NEW CHAPTER IN YOUR CONSTELLATION",
                Title = "你的星图，又亮了一点",
                Message = "更丰富的注意力校验与更顺滑的 AI 出题节奏，已经落入星图。\n回来看看，这一次的星光有没有照见新的你。",
                ActionLabel = "回到我的星图", ActionUrl = "/Mbti", Type = "info"
            },
            new()
            {
                Key = "tarot", Name = "塔罗牌", Kicker = "牌阵更新", Glyph = "☾",
                Eyebrow = "ARCANA · 塔罗牌阵",
                Tagline = "THE MOON HAS SHUFFLED THE DECK",
                Title = "月亮洗好了今晚的牌",
                Message = "新的牌阵与更细的追问已经上线。\n带着你的问题来，让月光替你把答案慢慢翻开。",
                ActionLabel = "抽取今日一签", ActionUrl = "/Tarot", Type = "info"
            },
            new()
            {
                Key = "daily", Name = "每日一题", Kicker = "字谜更新", Glyph = "字",
                Eyebrow = "DAILY VERSE · 每日一题",
                Tagline = "ONE CHARACTER, ONE MOMENT OF QUIET",
                Title = "今日一题，已为你留好",
                Message = "题库里又多添了几页人间烟火。\n每天花一分钟，猜一个字，也猜一猜古人的心思。",
                ActionLabel = "去答今日一题", ActionUrl = "/DailyQuestion", Type = "success"
            },
            new()
            {
                Key = "game", Name = "游戏厅", Kicker = "新关卡", Glyph = "▶",
                Eyebrow = "ARCADE · 游戏厅",
                Tagline = "NEW STAGE LOADED — PRESS START",
                Title = "新关卡已加载，请投币",
                Message = "节奏、反应与一点点运气——游戏厅换了新的光。\n叫上朋友，来刷新你的最高分。",
                ActionLabel = "进入游戏厅", ActionUrl = "/Game", Type = "info"
            },
            new()
            {
                Key = "boardgame", Name = "对弈棋局", Kicker = "棋局更新", Glyph = "♟",
                Eyebrow = "TABLE TOP · 对弈",
                Tagline = "THE BOARD IS SET. YOUR MOVE.",
                Title = "棋盘已摆好，等你落子",
                Message = "新棋局、新对手、新的翻盘机会。\n夜深了也别急着走，再来一盘。",
                ActionLabel = "去对弈一局", ActionUrl = "/BoardGame", Type = "info"
            },
            new()
            {
                Key = "train", Name = "训练场", Kicker = "训练更新", Glyph = "⚡",
                Eyebrow = "TRAIN LAB · 训练场",
                Tagline = "SHARPER MIND, ONE SET AT A TIME",
                Title = "新的训练计划，已加载",
                Message = "反应、记忆、专注力——训练项目又添了新的挑战。\n今天也花十分钟，把自己练得更锋利一点。",
                ActionLabel = "开始训练", ActionUrl = "/Train", Type = "info"
            },
            new()
            {
                Key = "blog", Name = "博客", Kicker = "新文章", Glyph = "✎",
                Eyebrow = "JOURNAL · 博客",
                Tagline = "A NEW PAGE UNDER THE LAMPLIGHT",
                Title = "灯下添了新文章",
                Message = "新的思考已经落笔。\n泡一杯茶，慢慢读完，愿其中有某一句话刚好写给你。",
                ActionLabel = "去读新文章", ActionUrl = "/Blog", Type = "success"
            },
            new()
            {
                Key = "message", Name = "留言板", Kicker = "留言板更新", Glyph = "✉",
                Eyebrow = "GUESTBOOK · 留言",
                Tagline = "A SMALL LIGHT LEFT ON THE GUESTBOOK",
                Title = "留言板亮起了一盏小灯",
                Message = "留言板换了新的样子，也留着你的旧脚印。\n路过的话，留下只言片语吧——我会认真读。",
                ActionLabel = "去留言板看看", ActionUrl = "/Message/Index", Type = "info"
            },
            new()
            {
                Key = "nocturne", Name = "曜夜公告", Kicker = "无链接 · 私笺", Glyph = "✧",
                Eyebrow = "NOCTURNE · 曜夜私笺",
                Tagline = "A QUIET LETTER, WITH NOWHERE TO GO",
                Title = "今夜，有一封没有落点的信",
                Message = "不是每一次更新，都通向某个入口。\n有些话只想认真告诉你：谢谢你一直在这里。\n愿这封短短的信，为你的今夜留一点微光。",
                ActionLabel = "", ActionUrl = "", Type = "info"
            },
            new()
            {
                Key = "festival", Name = "节日祝福", Kicker = "岁时 · 贺笺", Glyph = "禧",
                Eyebrow = "FESTIVE LETTER · 岁时贺笺",
                Tagline = "A LITTLE FESTIVAL LIGHT, SENT YOUR WAY",
                Title = FestivalDefaultTitle,
                Message = FestivalDefaultMessage,
                ActionLabel = "", ActionUrl = "", Type = "success",
                QuietLabel = "岁岁常欢 · 见字如面"
            }
        };

        public static FeatureNotificationTemplate? Find(string? key)
        {
            if (string.IsNullOrWhiteSpace(key)) return null;
            return All.FirstOrDefault(t => string.Equals(t.Key, key.Trim(), StringComparison.OrdinalIgnoreCase));
        }
    }

    /// <summary>管理员选择「节日祝福」信笺后，可一键套用的应景祝福文案。</summary>
    public sealed class FestivalGreetingPreset
    {
        public string Key { get; set; } = "";
        public string Name { get; set; } = "";
        public string Title { get; set; } = "";
        public string Message { get; set; } = "";
    }

    public static class FestivalGreetingCatalog
    {
        public static readonly IReadOnlyList<FestivalGreetingPreset> All = new List<FestivalGreetingPreset>
        {
            new()
            {
                Key = "general", Name = "通用",
                Title = FeatureNotificationCatalog.FestivalDefaultTitle,
                Message = FeatureNotificationCatalog.FestivalDefaultMessage
            },
            new()
            {
                Key = "spring", Name = "春节",
                Title = "新春嘉平，长乐未央",
                Message = "岁序更新，春风送暖。愿你新岁胜旧年，所愿皆所得，所行化坦途。\n愿你与家人常伴，灯火可亲，多喜乐，长安宁。"
            },
            new()
            {
                Key = "lantern", Name = "元宵",
                Title = "月圆人圆，灯火可亲",
                Message = "一碗汤圆甜了舌尖，一盏花灯亮了长夜。\n愿今夜月圆人团圆，往后的日子也常有好光景，所念之人皆在身旁。"
            },
            new()
            {
                Key = "dragonboat", Name = "端午",
                Title = "端午安康，顺遂无忧",
                Message = "艾叶香，粽米甜，仲夏的风把祝福送到你身边。\n愿你安康常伴，诸事顺遂，日日有好胃口，年年有好事发生。"
            },
            new()
            {
                Key = "midautumn", Name = "中秋",
                Title = "月光所至，万事胜意",
                Message = "今夜月明人尽望，愿把这一轮清辉寄给你。\n愿你与惦念的人共享一轮月，所念皆圆满，所盼皆如愿。"
            },
            new()
            {
                Key = "national", Name = "国庆",
                Title = "山河锦绣，盛世华章",
                Message = "红旗漫卷，秋风送爽，九州同庆这一抹中国红。\n愿山河无恙，人间皆安；也愿你的假日松弛喜乐，万事顺意。"
            },
            new()
            {
                Key = "newyear", Name = "元旦",
                Title = "新岁启封，万事可期",
                Message = "旧岁至此而除，新年的第一束光已经抵达。\n愿你新的一年有新的故事，日子滚烫，眼里有光，心中有爱。"
            },
            new()
            {
                Key = "christmas", Name = "圣诞",
                Title = "圣诞快乐，愿温暖如约而至",
                Message = "愿这个冬夜有灯光、有热饮、有惦记你的人在身边。\n把平安与欢喜送给你：圣诞快乐，愿所有美好如约而至。"
            }
        };
    }
}
