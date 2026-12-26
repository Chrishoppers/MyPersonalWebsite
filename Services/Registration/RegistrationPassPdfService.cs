using System.Globalization;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Services.BoardGame;
using QuestPDF.Drawing;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace MyPersonalWebsite.Services
{
    /// <summary>
    /// 管理员下载用的两页 PDF：
    /// 第 1 页为当前通行证的完整详情与双码，第 2 页为受邀用户扫码注册指南。
    /// </summary>
    public class RegistrationPassPdfService
    {
        private const string Navy = "#15162F";
        private const string NavySoft = "#232443";
        private const string Ink = "#202137";
        private const string Muted = "#746F68";
        private const string Line = "#DDD5C8";
        private const string Paper = "#F7F2E8";
        private const string White = "#FFFFFF";
        private const string Gold = "#E4C27B";
        private const string GoldInk = "#8A601C";
        private const string Cream = "#FCF6E8";
        private const string GuideResource = "images/registration/invitation-guide-page2.png";

        private static readonly object FontLock = new();
        private static bool _fontsRegistered;
        private static readonly CultureInfo LocalCulture = CultureInfo.GetCultureInfo("zh-CN");

        private readonly QrCodeService _qrCodeService;
        private readonly Code128BarcodeService _barcodeService;
        private readonly byte[] _guidePage;

        public RegistrationPassPdfService(
            IWebHostEnvironment environment,
            QrCodeService qrCodeService,
            Code128BarcodeService barcodeService)
        {
            _qrCodeService = qrCodeService;
            _barcodeService = barcodeService;

            var webRoot = string.IsNullOrWhiteSpace(environment.WebRootPath)
                ? Path.Combine(environment.ContentRootPath, "wwwroot")
                : environment.WebRootPath;
            EnsureQuestPdf(environment.ContentRootPath, webRoot);
            _guidePage = File.ReadAllBytes(Path.Combine(webRoot, GuideResource.Replace('/', Path.DirectorySeparatorChar)));
        }

        public byte[] Generate(RegistrationPass pass, string registerUrl)
        {
            var nowUtc = DateTime.UtcNow;
            var isUsed = pass.UsedAtUtc.HasValue;
            var isRevoked = !isUsed && pass.RevokedAtUtc.HasValue;
            var isExpired = !isUsed && !isRevoked && pass.ExpiresAtUtc <= nowUtc;
            var isActive = !isUsed && !isRevoked && !isExpired;

            byte[] qrBytes = Array.Empty<byte>();
            byte[] barcodeBytes = Array.Empty<byte>();
            if (isActive)
            {
                var qrDataUrl = _qrCodeService.GeneratePngBase64(registerUrl, 12);
                var comma = qrDataUrl.IndexOf(',');
                if (comma >= 0)
                    qrBytes = Convert.FromBase64String(qrDataUrl[(comma + 1)..]);

                // 与详情页/下载入口使用同一个第二重验证载荷，而不是把注册链接编码成第二条码。
                var barcodePayload = RegistrationPassCodePayload.Barcode(pass.Token);
                barcodeBytes = _barcodeService.GeneratePng(barcodePayload, 2, 170, 16);
            }

            var document = Document.Create(container =>
            {
                container.Page(page =>
                {
                    page.Size(PageSizes.A4.Landscape());
                    page.Margin(0);
                    page.PageColor(Paper);
                    page.DefaultTextStyle(style => style
                        .FontFamily("Noto Sans CJK SC")
                        .FontSize(9)
                        .FontColor(Ink));

                    // 固定为单页高度再排版，避免 Column 的自动分页把详情拆到第二张纸。
                    page.Content().Height(PageSizes.A4.Landscape().Height)
                        .PaddingHorizontal(22).PaddingTop(17).PaddingBottom(11).Column(root =>
                    {
                        root.Item().Height(82).Background(Navy).CornerRadius(11).PaddingHorizontal(22).PaddingVertical(12).Row(row =>
                        {
                            row.RelativeItem().Column(col =>
                            {
                                col.Item().Text("CHRIS HOPPER  ·  专属注册通行证")
                                    .FontSize(7).Bold().FontColor(Gold);
                                col.Item().PaddingTop(1).Text("扫码注册通行证")
                                    .FontSize(23).Bold().FontColor(White);
                                col.Item().PaddingTop(1).Text("PASS DETAILS  ·  第 1 页为通行证详情，第 2 页为受邀人员操作指南")
                                    .FontSize(7.7f).FontColor("#D6D3E7");
                            });
                            row.AutoItem().AlignRight().Column(col =>
                            {
                                col.Item().AlignRight().Text($"PASS #{pass.Id:00}  ·  01 / 02")
                                    .FontSize(9).Bold().FontColor(Gold);
                                col.Item().AlignRight().PaddingTop(4).Text($"{pass.CreatedAtUtc.ToLocalTime():yyyy-MM-dd}  ·  {pass.CreatedBy}")
                                    .FontSize(7.4f).FontColor("#C9C7DC");
                            });
                        });

                        root.Item().PaddingTop(11).Row(main =>
                        {
                            main.ConstantItem(309).Column(left => ComposeDetails(left, pass, nowUtc, isUsed, isRevoked, isExpired, isActive));
                            main.ConstantItem(15);
                            main.RelativeItem().Column(right => ComposeVerification(right, pass, registerUrl, qrBytes, barcodeBytes, isUsed, isRevoked, isExpired, isActive));
                        });

                        root.Item().LineHorizontal(0.7f).LineColor(Line);
                        root.Item().PaddingTop(6).Row(footer =>
                        {
                            footer.RelativeItem().Text("CHRIS HOPPER  ·  扫码注册通行证").FontSize(6.9f).FontColor("#77716A");
                            footer.AutoItem().Text("第 2 页 · 受邀人员操作指南  →").FontSize(7).Bold().FontColor(GoldInk);
                            footer.ConstantItem(12);
                            footer.AutoItem().Text("管理员端  ·  01 / 02").FontSize(6.9f).FontColor("#77716A");
                        });
                    });
                });

                // 第二页直接使用已校对的指南整页（与下载的独立教程第 2 页一致）。
                container.Page(page =>
                {
                    page.Size(PageSizes.A4.Landscape());
                    page.Margin(0);
                    page.PageColor(White);
                    page.Content().Image(_guidePage).FitArea();
                });
            });

            return document.GeneratePdf();
        }

        private static void ComposeDetails(
            ColumnDescriptor col,
            RegistrationPass pass,
            DateTime nowUtc,
            bool isUsed,
            bool isRevoked,
            bool isExpired,
            bool isActive)
        {
            var status = Status(isUsed, isRevoked, isExpired);
            var displayName = !string.IsNullOrWhiteSpace(pass.RealName)
                ? pass.RealName!.Trim()
                : isUsed && !string.IsNullOrWhiteSpace(pass.Username)
                    ? pass.Username
                    : "受邀新成员";
            var username = isUsed && !string.IsNullOrWhiteSpace(pass.Username)
                ? pass.Username
                : "待用户设置";
            var tag = string.IsNullOrWhiteSpace(pass.Tag) ? "未填写" : "#" + pass.Tag!.Trim();
            var note = string.IsNullOrWhiteSpace(pass.AdminNote) ? "—" : pass.AdminNote!.Trim();
            // 管理员留言最多 300 字；长留言逐级收小字号，保证详细信息完整留在第 1 页而不被裁切。
            var noteFontSize = note.Length > 210 ? 6.8f : note.Length > 120 ? 7.6f : 8.8f;
            var noteLineHeight = note.Length > 120 ? 1.18f : 1.25f;
            var created = Local(pass.CreatedAtUtc);
            var expires = Local(pass.ExpiresAtUtc);
            var remaining = Math.Max(0, (int)Math.Ceiling((pass.ExpiresAtUtc - nowUtc).TotalDays));
            var createdBy = string.IsNullOrWhiteSpace(pass.CreatedBy) ? "admin" : pass.CreatedBy;

            col.Item().PaddingHorizontal(4).Text("INVITATION PROFILE  ·  受邀人及邀请资料")
                .FontSize(7).Bold().FontColor(GoldInk);

            col.Item().PaddingTop(4).Background(White).Border(0.8f).BorderColor(Line).CornerRadius(13)
                .PaddingHorizontal(17).PaddingTop(14).PaddingBottom(12).Column(card =>
            {
                card.Item().Row(head =>
                {
                    head.RelativeItem().Text(displayName).FontSize(21).Bold().FontColor(Ink);
                    head.AutoItem().AlignMiddle().PaddingLeft(8).Background(status.Bg).CornerRadius(12)
                        .PaddingHorizontal(10).PaddingVertical(4).Text(status.Label).FontSize(7.6f).Bold().FontColor(status.Fg);
                });

                card.Item().PaddingTop(2).Text(Subtitle(isUsed, isRevoked, isExpired, isActive))
                    .FontSize(8.1f).FontColor(Muted);

                card.Item().PaddingTop(11).Row(r =>
                {
                    r.RelativeItem().Column(c => PdfField(c, "注册邮箱 / EMAIL", pass.Email, 9.1f));
                    r.ConstantItem(12);
                    r.ConstantItem(89).Column(c => PdfField(c, "用户标签 / TAG", tag, 9.1f));
                });
                card.Item().PaddingTop(8).Row(r =>
                {
                    r.RelativeItem().Column(c => PdfField(c, "登录用户名 / USERNAME", username, 9.1f));
                    r.ConstantItem(12);
                    r.RelativeItem().Column(c => PdfField(c, "真实姓名 / NAME", string.IsNullOrWhiteSpace(pass.RealName) ? "未填写" : pass.RealName!.Trim(), 9.1f));
                });
                card.Item().PaddingTop(8).Row(r =>
                {
                    r.RelativeItem().Column(c => PdfField(c, "创建人 / CREATED BY", createdBy, 9.1f));
                    r.ConstantItem(12);
                    r.RelativeItem().Column(c => PdfField(c, "创建时间 / CREATED", created, 9.1f));
                });
                card.Item().PaddingTop(8).Row(r =>
                {
                    r.RelativeItem().Column(c => PdfField(c, "有效期至 / VALID UNTIL", expires, 9.1f));
                    r.ConstantItem(12);
                    r.RelativeItem().Column(c => PdfField(c, "当前状态 / STATUS", isActive ? $"可使用 · 还剩 {remaining} 天" : status.Label, 9.1f));
                });

                card.Item().PaddingTop(9).Background(Cream).Border(0.7f).BorderColor("#E7D5AB").CornerRadius(8)
                    .PaddingHorizontal(11).PaddingVertical(8).Column(noteCol =>
                {
                    noteCol.Item().Text("管理员留言  ·  注册页向用户展示").FontSize(6.9f).Bold().FontColor(GoldInk);
                    noteCol.Item().PaddingTop(2).Text(note).FontSize(noteFontSize).FontColor(Ink).LineHeight(noteLineHeight);
                });
            });

            col.Item().PaddingTop(8).PaddingHorizontal(4).Text(isActive
                    ? "一次性使用  ·  仅限受邀人本人  ·  请勿公开转发"
                    : "本页为通行证详情留档  ·  当前状态不可用于注册")
                .FontSize(7.1f).FontColor("#7D756A");
        }

        private static void PdfField(ColumnDescriptor column, string label, string value, float valueSize)
        {
            column.Item().Text(label).FontSize(6.6f).Bold().FontColor("#8A8175");
            column.Item().PaddingTop(1).Text(value).FontSize(valueSize).Bold().FontColor(Ink).LineHeight(1.18f);
        }

        private static void ComposeVerification(
            ColumnDescriptor col,
            RegistrationPass pass,
            string registerUrl,
            byte[] qrBytes,
            byte[] barcodeBytes,
            bool isUsed,
            bool isRevoked,
            bool isExpired,
            bool isActive)
        {
            var status = Status(isUsed, isRevoked, isExpired);
            col.Item().Background(Navy).CornerRadius(13).PaddingHorizontal(18).PaddingTop(14).PaddingBottom(15).Column(panel =>
            {
                panel.Item().Text("SCAN TWICE  ·  双重验证入口").FontSize(7).Bold().FontColor(Gold);
                panel.Item().PaddingTop(2).Text(isActive ? "先扫码验证，再解锁注册" : "通行证状态与操作说明")
                    .FontSize(16.2f).Bold().FontColor(White);
                panel.Item().PaddingTop(2).Text(isActive
                        ? "请受邀人按顺序验证同一张通行证上的两张码。两码都通过后，才能设置自己的用户名、密码并上传头像。"
                        : "以下记录供管理员留档。失效通行证不能再次打开注册表单。")
                    .FontSize(8.2f).FontColor("#D1CEE2").LineHeight(1.35f);

                if (isActive)
                {
                    panel.Item().PaddingTop(10).Row(codes =>
                    {
                        codes.ConstantItem(128).Column(qr =>
                        {
                            qr.Item().Text("① 二维码").FontSize(8.4f).Bold().FontColor(White);
                            qr.Item().PaddingTop(1).Text("STEP 1 · 打开专属注册页").FontSize(6.9f).FontColor("#B7B4CE");
                            qr.Item().PaddingTop(5).Background(White).CornerRadius(6).Padding(5)
                                .Width(116).Height(116).Image(qrBytes).FitArea();
                        });
                        codes.ConstantItem(14);
                        codes.RelativeItem().Column(bar =>
                        {
                            bar.Item().Text("② Code 128 条形码").FontSize(8.4f).Bold().FontColor(White);
                            bar.Item().PaddingTop(1).Text("STEP 2 · 页内第二重验证").FontSize(6.9f).FontColor("#B7B4CE");
                            bar.Item().PaddingTop(5).Background(White).CornerRadius(6).PaddingHorizontal(8).PaddingVertical(12)
                                .Height(84).Image(barcodeBytes).FitArea();
                            bar.Item().PaddingTop(5).Text("两张码指向同一张通行证，缺一不可；请勿把二维码当作第二重验证。")
                                .FontSize(6.9f).FontColor("#B7B4CE").LineHeight(1.28f);
                        });
                    });

                    panel.Item().PaddingTop(9).Background(NavySoft).Border(0.7f).BorderColor("#414264").CornerRadius(8)
                        .PaddingHorizontal(11).PaddingVertical(8).Column(link =>
                    {
                        link.Item().Text("注册短链  ·  REGISTRATION LINK").FontSize(6.7f).Bold().FontColor(Gold);
                        link.Item().PaddingTop(2).Text(registerUrl).FontSize(8.1f).FontColor("#F4F2FF");
                    });

                    panel.Item().PaddingTop(9).Background("#F2E4C3").CornerRadius(8).PaddingHorizontal(11).PaddingVertical(8).Column(steps =>
                    {
                        steps.Item().Text(t =>
                        {
                            t.Span("验证顺序  ").FontSize(8).Bold().FontColor("#64481A");
                            t.Span("① 二维码").FontSize(8.4f).Bold().FontColor("#201D35");
                            t.Span("  →  ").FontSize(8.4f).Bold().FontColor(GoldInk);
                            t.Span("② Code 128 条形码").FontSize(8.4f).Bold().FontColor("#201D35");
                        });
                        steps.Item().PaddingTop(2).Text("完成后解锁表单：由用户自行填写用户名（2–30 位）、设置并确认密码、上传头像；提交即自动通过全部审核并登录。")
                            .FontSize(7.45f).FontColor("#4D3A1B").LineHeight(1.3f);
                    });

                    panel.Item().PaddingTop(8).Text("提示：扫描界面支持摄像头扫码；没有摄像头时，也可用「上传码图验证」选择邀请中的二维码原图与条形码原图。")
                        .FontSize(7.05f).FontColor("#C7C4D9").LineHeight(1.35f);
                }
                else
                {
                    panel.Item().PaddingTop(18).Background(status.Bg).CornerRadius(10).PaddingHorizontal(18).PaddingVertical(20).Column(block =>
                    {
                        block.Item().Text(status.Label).FontSize(26).Bold().FontColor(status.Fg);
                        block.Item().PaddingTop(4).Text(status.Headline).FontSize(11).Bold().FontColor(status.Fg);
                        block.Item().PaddingTop(5).Text(status.Description).FontSize(8.6f).FontColor("#474352").LineHeight(1.4f);
                    });

                    if (isUsed)
                    {
                        panel.Item().PaddingTop(12).Background(NavySoft).CornerRadius(9).Padding(12).Column(adminInfo =>
                        {
                            adminInfo.Item().Text("账号已由用户自行完成设置").FontSize(9).Bold().FontColor(Gold);
                            adminInfo.Item().PaddingTop(3).Text("用户通过双码验证后，自行填写了用户名、密码并上传头像；邮箱验证、账号审核与头像审核均已自动通过。")
                                .FontSize(8.1f).FontColor("#D1CEE2").LineHeight(1.4f);
                            adminInfo.Item().PaddingTop(4).Text($"注册时间：{Local(pass.UsedAtUtc ?? pass.ExpiresAtUtc)}").FontSize(8.1f).FontColor(White);
                        });
                    }

                    panel.Item().PaddingTop(11).Text("如需邀请新用户，请在管理后台重新生成一张通行证，再把新的两页 PDF 发送给对方。")
                        .FontSize(8.2f).FontColor("#D1CEE2").LineHeight(1.4f);
                }
            });
        }

        private readonly record struct StatusStyle(string Label, string Bg, string Fg, string Headline, string Description);

        private static StatusStyle Status(bool isUsed, bool isRevoked, bool isExpired)
        {
            if (isUsed)
                return new StatusStyle(
                    "已使用", "#ECEAF8", "#514688",
                    "通行证已完成注册，不能重复使用",
                    "该二维码、Code 128 条形码与注册短链均已失效，仅保留作详情与注册记录留档。");
            if (isRevoked)
                return new StatusStyle(
                    "已撤销", "#FBE7E8", "#8E3444",
                    "邀请已被管理员撤销",
                    "二维码、条形码与注册短链已全部失效，不能用于打开注册表单。请重新生成一张新通行证。");
            if (isExpired)
                return new StatusStyle(
                    "已过期", "#F8EDD5", "#795614",
                    "通行证已超过有效期",
                    "二维码、条形码与注册短链已失效，无法继续注册。请联系管理员重新生成一张新通行证。");
            return new StatusStyle("可使用", "#DDF2E9", "#12634F", "", "");
        }

        private static string Subtitle(bool isUsed, bool isRevoked, bool isExpired, bool isActive)
        {
            if (isUsed) return "已由受邀人完成注册 · 邮箱验证、账号审核与头像审核已自动通过";
            if (isRevoked) return "管理员已撤销本次邀请 · 详细信息留档";
            if (isExpired) return "邀请已超过有效期 · 详细信息留档";
            return "等待受邀人双码验证 · 用户名、密码与头像由用户自行填写";
        }

        private static string Local(DateTime utc) =>
            utc.ToLocalTime().ToString("yyyy-MM-dd HH:mm", LocalCulture);

        private static void EnsureQuestPdf(string contentRoot, string webRoot)
        {
            lock (FontLock)
            {
                if (_fontsRegistered) return;
                QuestPDF.Settings.License = LicenseType.Community;
                // 应用的运行账户不一定拥有系统 TEMP；把中间文件放到站点可写的 App_Data。
                var tempPath = Path.Combine(contentRoot, "App_Data", "questpdf-temp");
                Directory.CreateDirectory(tempPath);
                QuestPDF.Settings.TemporaryStoragePath = tempPath;
                foreach (var file in new[] { "NotoSansSC-Regular.otf", "NotoSansSC-Bold.otf" })
                {
                    using var stream = File.OpenRead(Path.Combine(webRoot, "fonts", file));
                    FontManager.RegisterFontFromStream(stream);
                }
                _fontsRegistered = true;
            }
        }
    }
}
