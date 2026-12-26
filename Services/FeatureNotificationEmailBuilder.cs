using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services
{
    /// <summary>
    /// 把管理员寄出的通知排成一封星图来信：保留随笔式标题、正文与随信附件清单，
    /// 并引导收件人回到站内查看通知、下载附件与前往对应功能。
    /// 外壳统一使用 BrandedEmailBuilder，所有用户可控文本都会先编码。
    /// </summary>
    public static class FeatureNotificationEmailBuilder
    {
        public const string PublicBaseUrl = BrandedEmailBuilder.PublicBaseUrl;

        public static string BuildSubject(string? title)
        {
            var clean = Regex.Replace((title ?? "").Trim(), @"\s+", " ");
            if (clean.Length == 0) clean = "通知";
            if (clean.Length > 120) clean = clean.Substring(0, 120) + "…";
            return $"📬 {clean} - Chris hopper 个人网站";
        }

        private static string ToneFor(string? key) => (key ?? "").Trim().ToLowerInvariant() switch
        {
            "tarot" => "violet",
            "daily" => "mint",
            "game" => "cyan",
            "message" => "cyan",
            "train" => "cyan",
            "boardgame" => "amber",
            "blog" => "amber",
            "festival" => "amber",
            "nocturne" => "gold",
            _ => "gold"
        };

        public static string BuildHtml(
            string username,
            FeatureNotificationTemplate template,
            string title,
            string message,
            string? actionUrl,
            IReadOnlyList<NotificationAttachment>? attachments)
        {
            if (template == null) throw new ArgumentNullException(nameof(template));

            var tone = ToneFor(template.Key);
            var accent = BrandedEmailBuilder.AccentLight(tone);
            var safeName = string.IsNullOrWhiteSpace(username) ? "朋友" : username.Trim();
            var eyebrowText = string.IsNullOrWhiteSpace(template.Eyebrow) ? template.Name : template.Eyebrow;
            var kicker = string.IsNullOrWhiteSpace(template.Kicker) ? "通知" : template.Kicker;
            var actionLabel = string.IsNullOrWhiteSpace(template.ActionLabel) ? "前往查看" : template.ActionLabel;
            var notificationsUrl = PublicBaseUrl + "/Home/Notifications";
            var safeAction = FeatureNotificationService.SafeInternalUrl(actionUrl);
            var featureUrl = safeAction == null ? null : PublicBaseUrl + safeAction;
            var isFestival = string.Equals(template.Key, "festival", StringComparison.OrdinalIgnoreCase);
            var greetingPrefix = isFestival ? "见字如面，" : "你好，";
            var glyph = string.IsNullOrWhiteSpace(template.Glyph) ? "" : template.Glyph.Trim() + " · ";
            var eyebrow = $"{glyph}{eyebrowText}";

            var amount = attachments?.Count ?? 0;
            var attachmentsHtml = "";
            if (attachments != null && amount > 0)
            {
                var rows = string.Join("", attachments.Select(att =>
                    "<tr><td style='padding:9px 0;border-bottom:1px solid #2e3151;font-size:14px;line-height:1.7;word-break:break-all;'>" +
                    $"<span style='color:{accent};font-size:13px;'>&#128206;</span>&nbsp; <span style='color:{BrandedEmailBuilder.Ink};'>{BrandedEmailBuilder.EncodeMultiline(att.FileName)}</span>" +
                    $" <span style='color:{BrandedEmailBuilder.Muted};font-size:12px;white-space:nowrap;'>&nbsp;· {BrandedEmailBuilder.Encode(NotificationAttachment.FormatSize(att.Size))}</span>" +
                    "</td></tr>"));
                attachmentsHtml = BrandedEmailBuilder.InfoBox(
                    $"<div style='font-family:{BrandedEmailBuilder.Mono};font-size:11px;line-height:1.8;letter-spacing:.1em;color:{accent};font-weight:700;margin-bottom:5px;'>ATTACHMENTS · 随信附件 · {amount} 个</div>" +
                    $"<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;border-collapse:collapse;'>{rows}</table>" +
                    $"<p style='margin:11px 0 0;font-size:12px;color:{BrandedEmailBuilder.Muted};line-height:1.8;'>附件已随通知保存在站内，登录后可在「我的通知」中直接点击下载。</p>",
                    tone);
            }

            var bodyHtml =
                BrandedEmailBuilder.P($"{BrandedEmailBuilder.Encode(greetingPrefix + safeName)}：") +
                BrandedEmailBuilder.Text(message) +
                attachmentsHtml;

            var actions = new List<EmailAction> { new EmailAction("查看这封通知", notificationsUrl) };
            if (featureUrl != null) actions.Add(new EmailAction(actionLabel, featureUrl, EmailActionKind.Ghost));

            return BrandedEmailBuilder.Build(
                subject: title,
                title: string.IsNullOrWhiteSpace(title) ? "来自 Chris hopper 的一封来信" : title,
                bodyHtml: bodyHtml,
                eyebrow: $"LETTER FOR YOU · {eyebrow}",
                preheader: title,
                actions: actions,
                accent: tone,
                finePrint: "这封来信同时保存在站内「我的通知」，登录后可以回看消息与下载附件。",
                footerNote: $"{template.Name} · {kicker}。你收到这封邮件，是因为管理员在 Chris hopper 个人网站给你寄了一封通知。");
        }
    }
}
