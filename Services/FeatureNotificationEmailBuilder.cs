using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Text.RegularExpressions;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services
{
    /// <summary>
    /// 把管理员寄出的通知排成一封邮件：保留随笔式的标题与正文、随信附件清单，
    /// 并引导收件人回到站内查看通知与下载附件。所有用户可控文本在写入 HTML 前都会编码。
    /// </summary>
    public static class FeatureNotificationEmailBuilder
    {
        public const string PublicBaseUrl = "https://chris-hopper.org";

        public static string BuildSubject(string? title)
        {
            var clean = Regex.Replace((title ?? "").Trim(), @"\s+", " ");
            if (clean.Length == 0) clean = "通知";
            if (clean.Length > 120) clean = clean.Substring(0, 120) + "…";
            return $"📬 {clean} - Chris hopper 个人网站";
        }

        public static string BuildHtml(
            string username,
            FeatureNotificationTemplate template,
            string title,
            string message,
            string? actionUrl,
            IReadOnlyList<NotificationAttachment>? attachments)
        {
            if (template == null) throw new ArgumentNullException(nameof(template));

            var accent = AccentColor(template.Key);
            var accent2 = AccentColor2(template.Key);
            var safeName = string.IsNullOrWhiteSpace(username) ? "朋友" : username.Trim();
            var eyebrow = string.IsNullOrWhiteSpace(template.Eyebrow) ? template.Name : template.Eyebrow;
            var kicker = string.IsNullOrWhiteSpace(template.Kicker) ? "通知" : template.Kicker;
            var actionLabel = string.IsNullOrWhiteSpace(template.ActionLabel) ? "前往查看" : template.ActionLabel;
            var notificationsUrl = PublicBaseUrl + "/Home/Notifications";
            var safeAction = FeatureNotificationService.SafeInternalUrl(actionUrl);
            var featureUrl = safeAction == null ? null : PublicBaseUrl + safeAction;
            var isNocturne = string.Equals(template.Key, "nocturne", StringComparison.OrdinalIgnoreCase);
            var isFestival = string.Equals(template.Key, "festival", StringComparison.OrdinalIgnoreCase);
            var cardBg = isNocturne ? "#0d0c11" : isFestival ? "#1d090a" : "#151326";
            var cardBorder = isNocturne ? "#3a3124" : isFestival ? "#4a2c20" : "#342d4b";
            var bodyColor = isNocturne ? "#e9dfcb" : isFestival ? "#f4e3cc" : "#ddd7ea";
            var footBorder = isNocturne ? "#2e2921" : isFestival ? "#3b2620" : "#2b2740";
            var greetingPrefix = isFestival ? "见字如面，" : "你好，";
            var pageBg = isFestival ? "#100606" : "#070811";
            var mutedColor = isFestival ? "#c0a593" : "#8d86a6";

            var attachmentsHtml = "";
            if (attachments != null && attachments.Count > 0)
            {
                var rows = string.Join("", attachments.Select(att => $@"
                    <tr>
                      <td style='padding:8px 0;border-bottom:1px solid #2c2840;color:#f4f0ff;font-size:14px;line-height:1.55;word-break:break-all;'>
                        <span style='color:{accent};font-size:13px;'>&#128206;</span>&nbsp;{EncodeMultiline(att.FileName)}
                        <span style='color:#8d86a6;font-size:12px;white-space:nowrap;'>&nbsp;· {Encode(NotificationAttachment.FormatSize(att.Size))}</span>
                      </td>
                    </tr>"));
                attachmentsHtml = $@"
                    <div style='margin:26px 0 0;padding:16px 18px 12px;border:1px solid #332d48;border-radius:14px;background-color:#0f0e1d;'>
                      <div style='font-size:12px;font-weight:700;letter-spacing:.08em;color:{accent};margin-bottom:6px;'>📎 随信附件 · {attachments.Count} 个</div>
                      <table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0'>{rows}</table>
                      <p style='margin:10px 0 0;font-size:12px;color:#8d86a6;line-height:1.7;'>附件已随通知保存在站内，登录后可在「我的通知」中直接点击下载。</p>
                    </div>";
            }

            var featureLinkHtml = featureUrl != null ? $@"
              <p style='margin:18px 0 0;text-align:center;font-size:13px;line-height:1.7;'>
                <a href='{Encode(featureUrl)}' style='color:{accent2};text-decoration:underline;'>{Encode(actionLabel)} &rarr;</a>
              </p>" : "";

            return $@"
<!DOCTYPE html>
<html lang='zh-CN'>
<head>
<meta charset='utf-8' />
<meta name='viewport' content='width=device-width, initial-scale=1' />
<title>{Encode(title)}</title>
</head>
<body style='margin:0;padding:0;background-color:{pageBg};'>
  <div style='display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;color:{pageBg};'>{Encode(title)}</div>
  <div style='margin:0;padding:28px 12px;background-color:{pageBg};'>
    <div style='max-width:620px;margin:0 auto;'>
      <div style='padding:0 4px 14px;font-size:11px;letter-spacing:.16em;color:{mutedColor};font-weight:700;'>CHRIS HOPPER <span style='color:#5b5670;'>·</span> 个人网站</div>
      <div style='background-color:{cardBg};border:1px solid {cardBorder};border-radius:22px;padding:34px 32px 30px;'>
        <div style='font-size:12px;letter-spacing:.06em;color:{accent};font-weight:700;'>{Encode(template.Glyph)} {Encode(eyebrow)}</div>
        <p style='margin:18px 0 0;font-size:14px;line-height:1.8;color:{mutedColor};'>{Encode(greetingPrefix)}{Encode(safeName)}：</p>
        <h1 style='margin:10px 0 0;font-family:Georgia,serif;font-size:28px;line-height:1.4;font-weight:700;color:#fff8e8;'>{EncodeMultiline(title)}</h1>
        <div style='width:38px;height:3px;border-radius:99px;background-color:{accent};margin:20px 0;'></div>
        <div style='font-size:16px;line-height:1.95;color:{bodyColor};'>{EncodeMultiline(message)}</div>
        {attachmentsHtml}
        <div style='margin:30px 0 0;text-align:center;'>
          <a href='{Encode(notificationsUrl)}' style='display:inline-block;padding:13px 32px;border-radius:999px;background-color:{accent};color:#171225;font-size:15px;font-weight:700;text-decoration:none;'>查看这封通知</a>
        </div>
        {featureLinkHtml}
        <div style='margin:30px 0 0;padding-top:18px;border-top:1px solid {footBorder};font-size:12px;line-height:1.8;color:#7f7897;'>
          {Encode(template.Name)} · {Encode(kicker)}。你收到这封邮件，是因为管理员在 Chris hopper 个人网站给你寄了一封通知。<br />此邮件由系统自动发送，请勿直接回复。
        </div>
      </div>
      <div style='padding:16px 4px 0;text-align:center;font-size:11px;color:#57526c;line-height:1.8;'>Chris hopper 个人网站 · 通知信笺</div>
    </div>
  </div>
</body>
</html>";
        }

        private static string Encode(string? value) => WebUtility.HtmlEncode(value ?? "");

        private static string EncodeMultiline(string? value)
        {
            var normalized = (value ?? "").Replace("\r\n", "\n").Replace('\r', '\n').Trim();
            return WebUtility.HtmlEncode(normalized).Replace("\n", "<br />");
        }

        private static string AccentColor(string? key) => (key ?? "").ToLowerInvariant() switch
        {
            "tarot" => "#e9d5ff",
            "daily" => "#86efac",
            "game" => "#22d3ee",
            "boardgame" => "#fbbf24",
            "train" => "#60a5fa",
            "blog" => "#fdba74",
            "message" => "#7dd3fc",
            "nocturne" => "#e3c78f",
            "festival" => "#efc987",
            _ => "#f3d398"
        };

        private static string AccentColor2(string? key) => (key ?? "").ToLowerInvariant() switch
        {
            "tarot" => "#f5a9ff",
            "daily" => "#5eead4",
            "game" => "#f472b6",
            "boardgame" => "#34d399",
            "train" => "#a3e635",
            "blog" => "#fde68a",
            "message" => "#6ee7b7",
            "nocturne" => "#f6e7c8",
            "festival" => "#ffe6b0",
            _ => "#b59cff"
        };
    }
}
