using MyPersonalWebsite.Models;
using System.Text;

namespace MyPersonalWebsite.Services
{
    public class StreakEmailService : BackgroundService
    {
        private readonly IServiceProvider _serviceProvider;
        private readonly ILogger<StreakEmailService> _logger;

        // ⭐ 趣味文案池
        private readonly List<string> _subjectLines = new()
        {
            "🌅 早安！今天的知识小炸弹已就绪！",
            "⏰ 滴！您的每日脑力充电提醒！",
            "🧠 大脑说：该活动活动了！",
            "📚 今日份的知识盲盒等你来拆！",
            "🚀 连续打卡第{N}天！快来续费你的学霸光环！",
            "💪 你的知识肌肉该锻炼了！",
            "🎯 今天的答案在向你招手！",
            "🌈 坚持的第{N}天，你超棒的！",
            "⚡ 一道题，唤醒一天的脑细胞！",
            "🎮 每日一问已刷新，快来领取你的积分！",
            "🧩 今天的题目比昨天难一点点哦~",
            "🏆 坚持到现在，你已经赢过很多人了！",
        };

        private readonly List<string> _bodyTemplates = new()
        {
            "今天天气不错，适合涨点知识~ 🌞\n\n{question}",
            "一杯咖啡的时间，就能变得更聪明 ☕\n\n{question}",
            "你坚持的第{N}天，已经超过{percent}%的人！\n\n{question}",
            "知识就像肌肉，每天练一点才会变强 💪\n\n{question}",
            "今天的题目有点意思，来试试？\n\n{question}",
            "如果你今天答对，连对记录会变成{N}天哦！\n\n{question}",
            "每一次答题，都是在为未来的自己投资 🚀\n\n{question}",
            "你已经坚持{N}天了，今天也要继续哦！\n\n{question}",
            "听说坚持21天会形成习惯，你已经{N}天啦！\n\n{question}",
            "放松一下，来道题玩玩~ 😄\n\n{question}",
        };

        public StreakEmailService(IServiceProvider serviceProvider, ILogger<StreakEmailService> logger)
        {
            _serviceProvider = serviceProvider;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation("📧 连对邮件提醒服务已启动");

            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    var now = DateTime.Now;
                    var targetTime = now.Date.AddDays(1).AddHours(10);
                    var delay = targetTime - now;

                    _logger.LogInformation($"⏳ 下次连对邮件发送时间: {targetTime:yyyy-MM-dd HH:mm}");

                    await Task.Delay(delay, stoppingToken);

                    if (!stoppingToken.IsCancellationRequested)
                    {
                        await SendStreakEmailsAsync();
                    }
                }
                catch (TaskCanceledException)
                {
                    break;
                }
                catch (Exception ex)
                {
                    _logger.LogError($"❌ 连对邮件发送失败: {ex.Message}");
                    await Task.Delay(TimeSpan.FromMinutes(5), stoppingToken);
                }
            }

            _logger.LogInformation("📧 连对邮件提醒服务已停止");
        }

        private async Task SendStreakEmailsAsync()
        {
            try
            {
                using var scope = _serviceProvider.CreateScope();
                var dataSync = scope.ServiceProvider.GetRequiredService<DataSyncService>();
                var emailService = scope.ServiceProvider.GetRequiredService<BrevoEmailService>();
                var dailyService = scope.ServiceProvider.GetRequiredService<DailyQuestionService>();

                var users = await dataSync.GetAllUsersAsync();
                var subscribedUsers = users.Where(u => u.IsStreakEmailEnabled && !u.IsDeleted).ToList();

                if (!subscribedUsers.Any())
                {
                    _logger.LogInformation("📧 没有开启连对邮件提醒的用户");
                    return;
                }

                _logger.LogInformation($"📧 准备向 {subscribedUsers.Count} 位用户发送连对邮件");

                var todayQuestion = await dailyService.GetTodayQuestionAsync();
                if (todayQuestion == null)
                {
                    _logger.LogWarning("⚠️ 今日题目不存在，跳过发送");
                    return;
                }

                var random = new Random();
                int sentCount = 0;

                foreach (var user in subscribedUsers)
                {
                    try
                    {
                        var stats = await dailyService.GetUserStatsAsync(user.Id);
                        var streakDays = stats?.StreakDays ?? 0;

                        if (streakDays == 0)
                        {
                            await SendReturnEmailAsync(user, todayQuestion, emailService, dataSync, random);
                            sentCount++;
                            continue;
                        }

                        var hasAnswered = await dailyService.HasAnsweredTodayAsync(user.Id);
                        if (hasAnswered)
                        {
                            continue;
                        }

                        var loginToken = await dataSync.CreateLoginTokenAsync(user.Id);

                        var subject = _subjectLines[random.Next(_subjectLines.Count)]
                            .Replace("{N}", streakDays.ToString());

                        var body = _bodyTemplates[random.Next(_bodyTemplates.Count)]
                            .Replace("{N}", streakDays.ToString())
                            .Replace("{percent}", (Math.Min(streakDays * 2, 95)).ToString())
                            .Replace("{question}", todayQuestion.Question);

                        var html = BuildEmailHtml(user.Username, body, todayQuestion, loginToken, streakDays);

                        await emailService.SendEmailAsync(user.Email, subject, html);

                        user.LastStreakEmailDay = streakDays;
                        await dataSync.UpdateUserAsync(user);

                        sentCount++;
                        _logger.LogInformation($"📧 已发送连对邮件给 {user.Username} (连续{streakDays}天)");

                        await Task.Delay(100);
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError($"❌ 发送邮件给 {user.Username} 失败: {ex.Message}");
                    }
                }

                _logger.LogInformation($"📧 连对邮件发送完成！共发送 {sentCount} 封");
            }
            catch (Exception ex)
            {
                _logger.LogError($"❌ 连对邮件发送任务失败: {ex.Message}");
                throw;
            }
        }

        private async Task SendReturnEmailAsync(User user, DailyQuestion question, BrevoEmailService emailService, DataSyncService dataSync, Random random)
        {
            var returnSubjects = new[]
            {
                "👋 好久不见！今天的题在等你哦~",
                "💭 你不在的日子，题目都寂寞了...",
                "🎯 回来看看？今天这道题挺有意思的！",
            };

            var returnBodies = new[]
            {
                "你有多久没答题啦？今天这道题可简单了~ 快来试试！\n\n{question}",
                "别让连对记录归零呀！今天开始也不晚 💪\n\n{question}",
                "知识不等人，今天的题目已经准备好了！\n\n{question}",
            };

            var subject = returnSubjects[random.Next(returnSubjects.Length)];
            var body = returnBodies[random.Next(returnBodies.Length)]
                .Replace("{question}", question.Question);

            var loginToken = await dataSync.CreateLoginTokenAsync(user.Id);
            var html = BuildEmailHtml(user.Username, body, question, loginToken, 0);

            await emailService.SendEmailAsync(user.Email, subject, html);
            _logger.LogInformation($"📧 已发送回归邮件给 {user.Username}");
        }

        private string BuildEmailHtml(string username, string body, DailyQuestion question, string loginToken, int streakDays)
        {
            var baseUrl = BrandedEmailBuilder.PublicBaseUrl;
            var progressBar = GenerateProgressBar(streakDays);
            // 文案池中的 {question} 也拼进了 body；题目会在下方单独成卡，
            // 这里去掉尾部重复的题干，避免同一封邮件里出现两遍。
            var intro = body ?? "";
            var trailingQuestion = "\n\n" + (question.Question ?? "");
            if (intro.EndsWith(trailingQuestion, StringComparison.Ordinal))
                intro = intro[..^trailingQuestion.Length];

            var questionHtml =
                $"<div style='font-family:{BrandedEmailBuilder.Mono};font-size:11px;line-height:1.7;letter-spacing:.14em;color:#c5b8ff;'>TODAY'S QUESTION · 今日一题</div>" +
                $"<div style='margin-top:8px;font-family:{BrandedEmailBuilder.Serif};font-size:21px;line-height:1.75;color:{BrandedEmailBuilder.Ink};'>{BrandedEmailBuilder.EncodeMultiline(question.Question)}</div>" +
                (string.IsNullOrWhiteSpace(question.Hint)
                    ? ""
                    : $"<div style='margin-top:10px;font-size:13px;line-height:1.8;color:{BrandedEmailBuilder.Muted};'>提示 · {BrandedEmailBuilder.EncodeMultiline(question.Hint)}</div>");

            var title = streakDays > 0
                ? $"第 {streakDays} 天，\n继续把好奇心点亮。"
                : "好久不见，\n今天从一道题重新出发。";
            var eyebrow = streakDays > 0
                ? $"DAILY QUESTION · 连对 {streakDays} 天"
                : "DAILY QUESTION · 重新出发";
            var greeting = streakDays > 0
                ? "每天愿意停下来想一个问题，本身就是一件很了不起的事。今天的小题已经准备好了，来试试看："
                : "不用补上错过的日子，也不用重新立什么宏大的目标。今天只回答一个问题，就已经是一个新的开始：";
            var bodyHtml =
                BrandedEmailBuilder.P($"{BrandedEmailBuilder.Encode(username)}，你好：") +
                BrandedEmailBuilder.Text(greeting) +
                progressBar +
                BrandedEmailBuilder.P(BrandedEmailBuilder.EncodeMultiline(intro), "0 0 19px") +
                BrandedEmailBuilder.InfoBox(questionHtml, "violet");

            var actions = new[]
            {
                new EmailAction("去答今日这道题", $"{baseUrl}/Auth/AutoLogin?token={loginToken}&returnUrl=/DailyQuestion"),
                new EmailAction("管理邮件提醒", $"{baseUrl}/Home/Profile#email-settings", EmailActionKind.Ghost)
            };
            return BrandedEmailBuilder.Build(
                subject: "每日一问",
                title: title,
                bodyHtml: bodyHtml,
                eyebrow: eyebrow,
                preheader: streakDays > 0 ? $"连对第 {streakDays} 天，今日一题已送达。" : "今天从一道题重新出发，今日一题已送达。",
                actions: actions,
                accent: "violet",
                finePrint: "点击答题会自动登录，无需输入密码；不想再收到提醒，也可以随时关闭。",
                footerNote: "你收到这封邮件，是因为你开启了 Chris hopper 个人网站「每日一问」的连对提醒。");
        }

        private string GenerateProgressBar(int streakDays)
        {
            var target = streakDays >= 100 ? 100 : streakDays >= 60 ? 60 : streakDays >= 30 ? 30 : streakDays >= 14 ? 14 : streakDays >= 7 ? 7 : streakDays >= 3 ? 3 : 1;
            var percent = Math.Min((double)streakDays / target * 100, 100);
            var width = Math.Max(0, Math.Min(100, (int)Math.Round(percent)));

            var milestones = new Dictionary<int, string>
            {
                { 3, "初露锋芒" },
                { 7, "小有成就" },
                { 14, "渐入佳境" },
                { 30, "月满学霸" },
                { 60, "知识行者" },
                { 100, "百天传说" }
            };

            var title = "继续坚持";
            var nextMilestone = "下一个目标：";
            foreach (var m in milestones.OrderBy(m => m.Key))
            {
                if (streakDays < m.Key)
                {
                    nextMilestone += $"{m.Key} 天 · {m.Value}";
                    break;
                }
                else
                {
                    title = m.Value;
                }
            }

            if (streakDays >= 100) nextMilestone = "百天传说已达成 · 继续按自己的节奏走";
            var currentLabel = streakDays > 0 ? $"连对 {streakDays} 天" : "从今天开始";
            var bar =
                $"<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;border-collapse:collapse;background-color:#25253e;border-radius:999px;'><tr>" +
                $"<td width='{width}%' height='6' style='height:6px;font-size:0;line-height:0;background-color:#d7b576;border-radius:999px;'>&nbsp;</td>" +
                $"<td width='{100 - width}%' height='6' style='height:6px;font-size:0;line-height:0;'>&nbsp;</td>" +
                "</tr></table>";
            return
                $"<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;margin:0 0 20px;background-color:#13162a;border:1px solid #2e3151;border-radius:15px;'><tr><td style='padding:15px 18px 14px;'>" +
                $"<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;'><tr><td style='font-size:12px;line-height:1.7;color:#f1d39a;font-weight:600;'>{BrandedEmailBuilder.Encode(currentLabel)}</td><td align='right' style='font-size:11px;line-height:1.7;color:{BrandedEmailBuilder.Muted};'>{BrandedEmailBuilder.Encode(title)}</td></tr></table>" +
                $"<div style='height:4px;line-height:4px;font-size:0;'>&nbsp;</div>{bar}" +
                $"<div style='margin-top:7px;text-align:right;font-size:11px;line-height:1.7;color:{BrandedEmailBuilder.Muted};'>{BrandedEmailBuilder.Encode(nextMilestone)}</div>" +
                "</td></tr></table>";
        }
    }
}
