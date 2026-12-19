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
        public string ThemeClass => "fn-theme--" + Key;
    }

    /// <summary>
    /// 管理员“新功能通知”用的功能模板目录。这里只放站内相对路径，发送时由服务端再次校验。
    /// </summary>
    public static class FeatureNotificationCatalog
    {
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
            }
        };

        public static FeatureNotificationTemplate? Find(string? key)
        {
            if (string.IsNullOrWhiteSpace(key)) return null;
            return All.FirstOrDefault(t => string.Equals(t.Key, key.Trim(), StringComparison.OrdinalIgnoreCase));
        }
    }
}
