using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace MyPersonalWebsite.Services
{
    public enum EmailActionKind
    {
        Primary,
        Ghost,
        Danger
    }

    public sealed record EmailAction(
        string Label,
        string Url,
        EmailActionKind Kind = EmailActionKind.Primary);

    /// <summary>
    /// 真实外发邮件的统一版式。邮件客户端对 CSS 的支持参差不齐，因此这里只用
    /// table + 内联样式 + Web-safe 字体，不依赖外部图片、脚本或在线样式表。
    /// 配色与站内的星图主题一致：深墨蓝底、暖金主按钮、纸白衬线标题。
    /// </summary>
    public static class BrandedEmailBuilder
    {
        public const string PublicBaseUrl = "https://chris-hopper.org";
        public const string Marker = "constellation-email-v3";

        private const string Page = "#070812";
        private const string Card = "#0d1020";
        private const string CardBorder = "#2a2c45";
        private const string Panel = "#13162a";
        private const string PanelBorder = "#2e3151";
        public const string Ink = "#f5f1e8";
        private const string Body = "#dddce8";
        public const string Muted = "#999bb3";
        private const string Dim = "#6e718b";
        private const string Gold = "#f1d39a";
        private const string GoldDeep = "#d5ae6d";
        private const string DarkInk = "#1a1628";
        // 这些值会写进单引号包裹的内联 style 属性里，字体名必须用双引号，不能用单引号。
        public const string Serif = "Georgia,\"Noto Serif SC\",\"Songti SC\",\"SimSun\",serif";
        private const string Sans = "-apple-system,BlinkMacSystemFont,\"Segoe UI\",\"PingFang SC\",\"Microsoft YaHei\",Arial,sans-serif";
        public const string Mono = "\"SFMono-Regular\",Consolas,\"Liberation Mono\",Menlo,monospace";

        public static string Encode(string? value) => WebUtility.HtmlEncode(value ?? "");

        public static string EncodeMultiline(string? value)
        {
            var normalized = (value ?? "").Replace("\r\n", "\n").Replace('\r', '\n').Trim();
            return Encode(normalized).Replace("\n", "<br />");
        }

        private static (string Light, string Soft, string Border) Palette(string? accent)
        {
            return (accent ?? "").Trim().ToLowerInvariant() switch
            {
                "violet" => ("#c5b8ff", "#17152e", "#3a325f"),
                "cyan" => ("#89e1ed", "#0f202b", "#234753"),
                "mint" => ("#8fe2b8", "#0f2420", "#244c41"),
                "rose" => ("#f4a8b8", "#2a151e", "#582b3a"),
                "amber" => ("#ffd08a", "#2a1f12", "#5b4223"),
                _ => (Gold, "#211d1a", "#554633")
            };
        }

        /// <summary>返回指定强调色对应的浅色文字色值，供上层模板绘制附件等动态内容。</summary>
        public static string AccentLight(string? accent) => Palette(accent).Light;

        /// <summary>新邮件格式的完整外壳。</summary>
        public static string Build(
            string subject,
            string title,
            string bodyHtml,
            string eyebrow = "CHRIS HOPPER · 来信",
            string? preheader = null,
            string? lead = null,
            IReadOnlyList<EmailAction>? actions = null,
            string accent = "gold",
            string? finePrint = null,
            string? footerNote = null)
        {
            var (accentLight, accentSoft, accentBorder) = Palette(accent);
            var safeTitle = EncodeMultiline(title);
            var safeSubject = Encode(string.IsNullOrWhiteSpace(preheader) ? subject : preheader);
            var safeEyebrow = Encode(eyebrow);
            var leadHtml = string.IsNullOrWhiteSpace(lead)
                ? ""
                : $"<p style='margin:14px 0 0;font-family:{Sans};font-size:15px;line-height:1.9;color:{Muted};'>{EncodeMultiline(lead)}</p>";
            var actionsHtml = BuildActions(actions);
            var fineHtml = string.IsNullOrWhiteSpace(finePrint)
                ? ""
                : $"<p style='margin:12px 0 0;text-align:center;font-family:{Sans};font-size:12px;line-height:1.8;color:{Dim};'>{EncodeMultiline(finePrint)}</p>";
            var noteHtml = string.IsNullOrWhiteSpace(footerNote)
                ? "这是系统自动发送的邮件，请勿直接回复。"
                : EncodeMultiline(footerNote) + "<br />此邮件由系统自动发送，请勿直接回复。";

            return $@"<!DOCTYPE html>
<html lang='zh-CN' xmlns='http://www.w3.org/1999/xhtml'>
<head>
  <meta charset='utf-8' />
  <meta http-equiv='Content-Type' content='text/html; charset=UTF-8' />
  <meta name='format-detection' content='telephone=no,address=no,email=no' />
  <meta name='viewport' content='width=device-width,initial-scale=1' />
  <meta name='x-apple-disable-message-reformatting' />
  <meta name='color-scheme' content='dark only' />
  <meta name='supported-color-schemes' content='dark' />
  <meta name='x-chris-email' content='{Marker}' />
  <title>{safeTitle}</title>
</head>
<body bgcolor='{Page}' style='margin:0;padding:0;width:100%;background-color:{Page};color:{Ink};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;'>
  <!-- Hidden preview summary. Keep zero-width filler characters out of the HTML too. -->
  <div data-email-preheader='true' style='display:none;max-height:0;max-width:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:{Page};opacity:0;'>{safeSubject}</div>
  <table role='presentation' width='100%' bgcolor='{Page}' cellpadding='0' cellspacing='0' border='0' style='width:100%;background-color:{Page};'>
    <tr>
      <td align='center' style='padding:30px 12px 38px;font-family:{Sans};'>
        <table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;max-width:640px;margin:0 auto;'>
          <tr>
            <td style='padding:0 4px 15px;font-family:{Sans};color:{Muted};font-size:11px;line-height:1.7;letter-spacing:.16em;font-weight:700;'>
              <span style='color:{Gold};font-size:15px;letter-spacing:0;'>&#10022;</span>&nbsp; CHRIS HOPPER
              <span style='color:{Dim};'>&nbsp;·&nbsp; DIGITAL CONSTELLATION</span>
            </td>
          </tr>
          <tr>
            <td bgcolor='{Card}' style='background-color:{Card};border:1px solid {CardBorder};border-radius:24px;padding:0;'>
              <table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;'>
                <tr>
                  <td height='3' bgcolor='{accentLight}' style='height:3px;line-height:3px;font-size:1px;border-radius:24px 24px 0 0;background-color:{Gold};background-image:linear-gradient(90deg,#f1d39a 0%,#d5ae6d 32%,#b4a5ff 70%,#7ad9e3 100%);'>&nbsp;</td>
                </tr>
              </table>
              <div style='padding:33px 32px 30px;'>
                <table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;'>
                  <tr>
                    <td style='font-family:{Mono};font-size:11px;line-height:1.7;letter-spacing:.15em;color:{accentLight};font-weight:700;'>
                      <span style='color:{accentLight};'>&#10022;</span>&nbsp; {safeEyebrow}
                    </td>
                  </tr>
                </table>
                <h1 style='margin:13px 0 0;font-family:{Serif};font-size:31px;line-height:1.42;font-weight:500;letter-spacing:.01em;color:{Ink};'>{safeTitle}</h1>
                {leadHtml}
                <div style='height:1px;line-height:1px;font-size:1px;background-color:{PanelBorder};margin:24px 0 23px;'>&nbsp;</div>
                <div style='font-family:{Sans};font-size:16px;line-height:1.85;color:{Body};'>
                  {bodyHtml}
                </div>
                {actionsHtml}
                {fineHtml}
                <div style='margin:31px 0 0;padding:19px 0 0;border-top:1px solid {CardBorder};font-family:{Sans};font-size:12px;line-height:1.85;color:{Dim};'>
                  {noteHtml}
                </div>
              </div>
            </td>
          </tr>
          <tr>
            <td align='center' style='padding:18px 10px 0;font-family:{Sans};font-size:11px;line-height:1.9;color:{Dim};'>
              <a href='{PublicBaseUrl}' style='color:{GoldDeep};text-decoration:none;letter-spacing:.08em;'>chris-hopper.org</a>
              &nbsp;·&nbsp; BUILD · PLAY · REFLECT<br />
              <span style='color:#565a75;'>Chris hopper 个人网站 · 星图来信</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>";
        }

        private static string BuildActions(IReadOnlyList<EmailAction>? actions)
        {
            if (actions == null || actions.Count == 0) return "";
            var items = new StringBuilder();
            foreach (var action in actions)
            {
                if (string.IsNullOrWhiteSpace(action.Label) || string.IsNullOrWhiteSpace(action.Url)) continue;
                var url = Encode(action.Url);
                string style;
                if (action.Kind == EmailActionKind.Primary)
                {
                    style = $"background-color:{Gold};background-image:linear-gradient(120deg,#f5dca8 0%,#e8c483 55%,#d5ae6d 100%);color:{DarkInk};border:1px solid {Gold};font-weight:700;";
                }
                else if (action.Kind == EmailActionKind.Danger)
                {
                    style = $"background-color:#25141d;color:#f4a8b8;border:1px solid #6b3345;font-weight:600;";
                }
                else
                {
                    style = $"background-color:#171a30;color:{Gold};border:1px solid #454968;font-weight:600;";
                }
                items.Append($"<div style='display:inline-block;margin:0 4px 10px;'><a href='{url}' target='_blank' style='display:inline-block;font-family:{Sans};font-size:14px;line-height:1.4;text-decoration:none;border-radius:999px;padding:13px 25px;{style}'>{Encode(action.Label)}</a></div>");
            }
            if (items.Length == 0) return "";
            return $"<div style='margin:28px 0 0;text-align:center;'>{items}</div>";
        }

        // ---------- 内容组件：所有动态文本都先经过 Encode ----------

        public static string P(string html, string margin = "0 0 15px")
            => $"<p style='margin:{margin};font-size:16px;line-height:1.85;color:{Body};'>{html}</p>";

        public static string Text(string? text, string margin = "0 0 15px")
            => P(EncodeMultiline(text), margin);

        public static string Strong(string? text) => $"<strong style='color:{Ink};font-weight:600;'>{Encode(text)}</strong>";

        public static string Link(string? text, string? url)
            => $"<a href='{Encode(url)}' style='color:{Gold};text-decoration:underline;'>{Encode(text)}</a>";

        public static string InfoBox(string innerHtml, string tone = "neutral")
        {
            var (border, background) = tone switch
            {
                "gold" => ("#554633", "#1e1a1a"),
                "violet" => ("#3b3463", "#17152b"),
                "mint" => ("#244c41", "#0f2420"),
                "rose" => ("#5b2d3c", "#24141d"),
                "cyan" => ("#244752", "#0f202a"),
                _ => (PanelBorder, Panel)
            };
            return $"<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;margin:4px 0 19px;background-color:{background};border:1px solid {border};border-radius:15px;'><tr><td style='padding:16px 18px;font-size:15px;line-height:1.8;color:{Body};'>{innerHtml}</td></tr></table>";
        }

        public static string DetailRow(string label, string? value, bool encode = true)
            => DetailRowHtml(label, encode ? EncodeMultiline(value) : (value ?? ""));

        public static string DetailRowHtml(string label, string valueHtml)
            => $"<tr><td valign='top' style='padding:6px 12px 6px 0;width:106px;font-size:12px;line-height:1.75;color:{Muted};white-space:nowrap;'>{Encode(label)}</td><td valign='top' style='padding:6px 0;font-size:14px;line-height:1.75;color:{Ink};word-break:break-word;'>{valueHtml}</td></tr>";

        public static string DetailTable(string rowsHtml)
            => $"<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;border-collapse:collapse;'>{rowsHtml}</table>";

        public static string Quote(string? text, string? caption = null)
        {
            var cap = string.IsNullOrWhiteSpace(caption) ? "" : $"<div style='margin-top:9px;font-size:11px;letter-spacing:.12em;color:{Dim};'>{Encode(caption)}</div>";
            return $"<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;margin:4px 0 18px;'><tr><td style='padding:2px 0 2px 16px;border-left:3px solid {GoldDeep};color:{Ink};font-family:{Serif};font-size:19px;line-height:1.8;'>{EncodeMultiline(text)}{cap}</td></tr></table>";
        }

        public static string CodeBlock(string? code, string caption = "验证码 · 10 分钟内有效")
        {
            var safeCode = Encode(code);
            return $"<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;margin:6px 0 17px;background-color:#171526;border:1px solid #574938;border-radius:16px;'><tr><td align='center' style='padding:20px 12px 16px;'><div style='font-family:{Mono};font-size:34px;line-height:1.3;font-weight:700;letter-spacing:9px;color:{Gold};'>{safeCode}</div><div style='margin-top:7px;font-family:{Sans};font-size:11px;line-height:1.7;letter-spacing:.08em;color:{Muted};'>{Encode(caption)}</div></td></tr></table>";
        }

        public static string ValuePill(string? text, string tone = "gold")
        {
            var color = tone switch { "mint" => "#8fe2b8", "rose" => "#f4a8b8", "violet" => "#c5b8ff", _ => Gold };
            return $"<span style='display:inline-block;padding:3px 10px;border:1px solid {PanelBorder};border-radius:999px;font-size:12px;line-height:1.7;color:{color};'>{Encode(text)}</span>";
        }

        public static string Highlight(string? value, string color = Gold)
            => $"<span style='color:{color};font-weight:600;'>{Encode(value)}</span>";

        public static string FormatChinaTime(DateTime utcTime)
        {
            try
            {
                var china = TimeZoneInfo.ConvertTimeFromUtc(utcTime, TimeZoneInfo.FindSystemTimeZoneById("Asia/Shanghai"));
                return china.ToString("yyyy-MM-dd HH:mm");
            }
            catch
            {
                return utcTime.ToString("yyyy-MM-dd HH:mm");
            }
        }

        public static string FormatLocalTime(DateTime localTime) => localTime.ToString("yyyy-MM-dd HH:mm");

        public static bool IsBranded(string? html)
            => !string.IsNullOrWhiteSpace(html) && html.Contains($"name='x-chris-email' content='{Marker}'", StringComparison.OrdinalIgnoreCase);

        /// <summary>
        /// 最后的保险层：任何遗漏的调用方传入旧 HTML 时仍套上星图版式，避免发出裸样式。
        /// 标记过的完整模板原样返回，不重复包裹。
        /// </summary>
        public static string EnsureBranded(string subject, string htmlContent)
        {
            if (IsBranded(htmlContent)) return htmlContent;
            var cleanSubject = Regex.Replace(subject ?? "", @"^[^\p{L}\p{N}]+", "").Replace("Chris hopper 个人网站", "").Replace("个人网站", "").Trim(' ', '-', '·', '—');
            if (string.IsNullOrWhiteSpace(cleanSubject)) cleanSubject = "来自 Chris hopper 的消息";
            return Build(
                subject ?? "Chris hopper 个人网站",
                cleanSubject,
                $"<div style='font-size:15px;line-height:1.85;color:{Body};'>{htmlContent}</div>",
                eyebrow: "CHRIS HOPPER · 星图来信",
                preheader: cleanSubject,
                accent: "gold");
        }

        /// <summary>
        /// 外发邮件同时附带纯文本版本，供不渲染 HTML 的客户端、通知摘要与读屏工具阅读。
        /// 隐藏的预览摘要不能出现在这里；零宽填充符、CGJ 等也只能留在 HTML 中。
        /// </summary>
        public static string ToPlainText(string html)
        {
            if (string.IsNullOrWhiteSpace(html)) return "";

            // 先去掉不进入正文的整块内容：文档头、注释、样式脚本，以及带标记的隐藏预览摘要。
            var s = Regex.Replace(html, @"<!--.*?-->", " ", RegexOptions.Singleline);
            s = Regex.Replace(s, @"<(head|style|script|title|xml)\b[^>]*>.*?</\1\s*>", " ", RegexOptions.IgnoreCase | RegexOptions.Singleline);
            s = Regex.Replace(s, @"<div\b[^>]*\bdata-email-preheader\s*=\s*['""]?true['""]?[^>]*>.*?</div\s*>", " ", RegexOptions.IgnoreCase | RegexOptions.Singleline);

            // 链接若只剩按钮文字，纯文本收件人无法访问；把目标地址一并保留下来。
            s = Regex.Replace(s, @"<a\b[^>]*?\bhref\s*=\s*(?<q>['""])(?<url>.*?)\k<q>[^>]*>(?<label>.*?)</a\s*>", m =>
            {
                var label = Regex.Replace(m.Groups["label"].Value, @"<[^>]+>", " ");
                label = Regex.Replace(WebUtility.HtmlDecode(label), @"\s+", " ").Trim();
                var url = WebUtility.HtmlDecode(m.Groups["url"].Value).Trim();
                if (url.Length == 0) return label;
                if (label.Length == 0) return url;
                if (string.Equals(label, url, StringComparison.OrdinalIgnoreCase)) return label;
                return $"{label} ({url})";
            }, RegexOptions.IgnoreCase | RegexOptions.Singleline);

            // 用私有占位符记录真正需要换行的位置，避免 HTML 源码里的缩进和换行被当成正文。
            const string lineBreak = "\uE000";
            s = Regex.Replace(s, @"<\s*(?:br|hr)\b[^>]*>", lineBreak, RegexOptions.IgnoreCase);
            s = Regex.Replace(s, @"<\s*/\s*(?:p|div|h[1-6]|tr|li|table|blockquote|section|article|header|footer|ul|ol)\s*>", lineBreak, RegexOptions.IgnoreCase);
            s = Regex.Replace(s, @"<[^>]+>", " ", RegexOptions.Singleline);
            s = WebUtility.HtmlDecode(s).Replace('\u00A0', ' ');

            // ToPlainText 只输出可读文本。保留 U+200D（emoji 组合仍需要它），
            // 但移除预览填充常用的 CGJ / 零宽字符 / BOM 等不可见格式字符。
            s = Regex.Replace(s, @"[\u00AD\u034F\u061C\u180E\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]", "");
            s = Regex.Replace(s, @"\s+", " ");
            s = Regex.Replace(s, " *" + lineBreak + " *", lineBreak);
            s = Regex.Replace(s, lineBreak + "{2,}", "\n");
            s = s.Replace(lineBreak, "\n");
            return s.Trim();
        }
    }
}
