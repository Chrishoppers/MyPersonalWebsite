using System;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using System.Collections.Generic;
using MyPersonalWebsite.Models;
using static MyPersonalWebsite.Services.BrandedEmailBuilder;

namespace MyPersonalWebsite.Services
{
    /// <summary>
    /// Brevo 真实邮件发送入口。所有外发邮件都走统一的星图品牌邮件版式
    /// (BrandedEmailBuilder)，并同时发送纯文本 fallback；附件与收件人逻辑不变。
    /// </summary>
    public class BrevoEmailService
    {
        private readonly HttpClient _httpClient;
        private readonly string _apiKey;
        private readonly string _apiUrl;
        private readonly string _adminEmail = "chris_hopper@qq.com";

        /// <summary>服务端是否已配置 Brevo API Key；未配置时通知仍会保存站内信，但会明确标记邮件未发出。</summary>
        public bool IsConfigured => !string.IsNullOrWhiteSpace(_apiKey);

        public BrevoEmailService(HttpClient httpClient)
        {
            _httpClient = httpClient;
            _apiKey = Environment.GetEnvironmentVariable("BREVO_API_KEY") ?? "";
            // 默认走 Brevo 正式端点；BREVO_API_URL 仅用于本地联调/集成测试时指向 mock。
            _apiUrl = (Environment.GetEnvironmentVariable("BREVO_API_URL") ?? "https://api.brevo.com/v3/smtp/email").Trim();
            if (string.IsNullOrWhiteSpace(_apiUrl)) _apiUrl = "https://api.brevo.com/v3/smtp/email";
        }

        private static string E(string? value) => Encode(value);
        private static string ML(string? value) => EncodeMultiline(value);
        private static string P(string html, string margin = "0 0 15px") => BrandedEmailBuilder.P(html, margin);
        private static string T(string? text, string margin = "0 0 15px") => BrandedEmailBuilder.Text(text, margin);
        private static string S(string? text) => BrandedEmailBuilder.Strong(text);
        private static string H(string? text, string color = "#f1d39a") => BrandedEmailBuilder.Highlight(text, color);
        private static string Quiet(string? text) => $"<span style='color:{Muted};'>{E(text)}</span>";

        private static string SentTime(DateTime utcTime) => FormatChinaTime(utcTime);

        // ============================================================
        // ⭐ 核心发送方法 - 支持附件
        // ============================================================

        public async Task<bool> SendEmailWithAttachmentAsync(
            string to,
            string subject,
            string htmlContent,
            byte[]? attachmentData = null,
            string? attachmentName = null)
        {
            try
            {
                if (string.IsNullOrEmpty(_apiKey))
                {
                    Console.WriteLine("⚠️ Brevo API Key 未配置");
                    return false;
                }

                var brandedHtml = EnsureBranded(subject, htmlContent);
                var request = new
                {
                    sender = new { email = "chris@chris-hopper.org", name = "Chris hopper 个人网站" },
                    to = new[] { new { email = to } },
                    subject = subject,
                    htmlContent = brandedHtml,
                    textContent = ToPlainText(brandedHtml),
                    attachment = attachmentData != null && !string.IsNullOrEmpty(attachmentName)
                        ? new[]
                        {
                            new
                            {
                                content = Convert.ToBase64String(attachmentData),
                                name = attachmentName
                            }
                        }
                        : null
                };

                var options = new JsonSerializerOptions
                {
                    DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
                };

                var json = JsonSerializer.Serialize(request, options);
                var content = new StringContent(json, Encoding.UTF8, "application/json");

                _httpClient.DefaultRequestHeaders.Clear();
                _httpClient.DefaultRequestHeaders.Add("api-key", _apiKey);

                var response = await _httpClient.PostAsync(_apiUrl, content);
                var responseBody = await response.Content.ReadAsStringAsync();

                if (response.IsSuccessStatusCode)
                {
                    Console.WriteLine($"✅ 邮件发送成功: {to}");
                    return true;
                }
                else
                {
                    Console.WriteLine($"❌ 邮件发送失败 ({response.StatusCode}): {responseBody}");
                    return false;
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ 邮件发送异常: {ex.Message}");
                return false;
            }
        }

        // ============================================================
        // 无附件版本（兼容旧代码）
        // ============================================================

        public async Task<bool> SendEmailAsync(string to, string subject, string htmlContent)
        {
            return await SendEmailWithAttachmentAsync(to, subject, htmlContent, null, null);
        }

        // ============================================================
        // 1. 邮箱验证码
        // ============================================================

        public async Task<bool> SendVerificationCodeAsync(string toEmail, string code)
        {
            var body =
                P($"有人在 {S("Chris hopper 的个人网站")} 用这个邮箱注册了账号。") +
                P("如果这正是你，请把下面的验证码填回注册页面，完成这次星图登记：") +
                CodeBlock(code) +
                T("验证码 10 分钟内有效。若你刚刚没有注册，请忽略这封邮件，你的邮箱不会被绑定。");
            var html = Build(
                subject: "邮箱验证码",
                title: "嘿，是你吗？",
                bodyHtml: body,
                eyebrow: "EMAIL VERIFICATION · 邮箱验证",
                preheader: "你的邮箱验证码已抵达，10 分钟内有效。",
                accent: "gold",
                finePrint: "验证码只属于你，请不要转发给任何人。",
                footerNote: "你收到这封邮件，是因为有人使用此邮箱发起了注册验证。");
            return await SendEmailAsync(toEmail, "【Chris hopper 个人网站】邮箱验证码 ✌️", html);
        }

        // ============================================================
        // 2. 密码重置验证码
        // ============================================================

        public async Task SendPasswordResetEmailAsync(string toEmail, string code)
        {
            var body =
                P($"有人为 {S("Chris hopper 的个人网站")} 的账号申请重置密码。") +
                P("如果这正是你，请在重置页面输入下面的验证码：") +
                CodeBlock(code) +
                T("验证码 10 分钟内有效，且只能使用一次。若非你本人操作，请忽略此邮件，你的密码不会被更改。");
            var html = Build(
                subject: "密码重置验证码",
                title: "重设密码的钥匙",
                bodyHtml: body,
                eyebrow: "ACCOUNT SECURITY · 安全验证",
                preheader: "你的密码重置验证码，10 分钟内有效。",
                accent: "violet",
                finePrint: "为了账号安全，请勿把验证码转发给任何人。",
                footerNote: "你收到这封邮件，是因为有人发起了密码重置。");
            await SendEmailAsync(toEmail, "【Chris hopper 个人网站】密码重置验证码 🔑", html);
        }

        // ============================================================
        // 3. 新用户审核邮件（管理员）
        // ============================================================

        public async Task SendAdminNewUserVerificationAsync(string username, string email, int userId, string? avatarUrl, DateTime registerTime)
        {
            var approveUrl = $"{PublicBaseUrl}/Admin/ApproveUser?userId={userId}";
            var rejectUrl = $"{PublicBaseUrl}/Admin/RejectUser?userId={userId}";
            var fullAvatarUrl = string.IsNullOrEmpty(avatarUrl) ? null : (avatarUrl.StartsWith("http") ? avatarUrl : $"{PublicBaseUrl}{avatarUrl}");
            var avatarHtml = string.IsNullOrEmpty(fullAvatarUrl)
                ? Quiet("未上传头像")
                : $"<img src='{E(fullAvatarUrl)}' width='76' height='76' alt='新用户头像' style='display:block;width:76px;height:76px;border-radius:50%;object-fit:cover;border:2px solid #e0bf80;' />";
            var rows =
                DetailRow("用户名", username) +
                DetailRow("邮箱", email) +
                DetailRow("用户编号", $"#{userId}") +
                DetailRow("注册时间", SentTime(registerTime)) +
                DetailRowHtml("头像", avatarHtml);
            var body =
                P("有一位新用户完成了邮箱验证，正等待你确认是否放行进入星图。") +
                InfoBox(DetailTable(rows), "violet");
            var html = Build(
                subject: "新用户审核",
                title: "有一封新的入驻申请",
                bodyHtml: body,
                eyebrow: "ADMIN REVIEW · 管理员审核",
                preheader: $"新用户 {username} 已完成邮箱验证，等待审核。",
                actions: new[]
                {
                    new EmailAction("通过审核", approveUrl),
                    new EmailAction("拒绝申请", rejectUrl, EmailActionKind.Danger)
                },
                accent: "violet",
                finePrint: "操作后将由系统自动通知用户审核结果。",
                footerNote: "你收到这封邮件，是因为你拥有本站的管理员权限。");
            await SendEmailAsync(_adminEmail, $"📝 新用户审核 - {username}", html);
        }

        // ============================================================
        // 4. 头像审核邮件（管理员）
        // ============================================================

        public async Task SendAdminAvatarVerificationAsync(string username, string email, int userId, string avatarData, DateTime submittedAt)
        {
            var approveUrl = $"{PublicBaseUrl}/Admin/ApproveAvatar?userId={userId}";
            var rejectUrl = $"{PublicBaseUrl}/Admin/RejectAvatar?userId={userId}";
            var avatarHtml = string.IsNullOrEmpty(avatarData)
                ? Quiet("未上传头像")
                : $"<img src='{E(avatarData)}' width='96' height='96' alt='待审核头像' style='display:block;width:96px;height:96px;border-radius:50%;object-fit:cover;border:2px solid #89e1ed;' />";
            var rows =
                DetailRow("用户名", username) +
                DetailRow("邮箱", email) +
                DetailRow("用户编号", $"#{userId}") +
                DetailRow("提交时间", SentTime(submittedAt)) +
                DetailRowHtml("新头像", avatarHtml);
            var body =
                P($"用户 {S(username)} 更换了新头像，想请你看看是否合适。") +
                InfoBox(DetailTable(rows), "cyan");
            var html = Build(
                subject: "头像审核",
                title: "有新头像等待你的确认",
                bodyHtml: body,
                eyebrow: "ADMIN REVIEW · 头像审核",
                preheader: $"{username} 提交了新头像，等待审核。",
                actions: new[]
                {
                    new EmailAction("通过头像", approveUrl),
                    new EmailAction("拒绝头像", rejectUrl, EmailActionKind.Danger)
                },
                accent: "cyan",
                finePrint: "操作后将由系统自动通知用户审核结果。",
                footerNote: "你收到这封邮件，是因为你拥有本站的管理员权限。");
            await SendEmailAsync(_adminEmail, $"🖼️ 头像审核 - {username}", html);
        }

        // ============================================================
        // 5. 昵称修改审核邮件（管理员）
        // ============================================================

        public async Task SendAdminUsernameVerificationAsync(string username, string email, int userId, string oldUsername, string newUsername)
        {
            var approveUrl = $"{PublicBaseUrl}/Admin/ApproveUsername?userId={userId}";
            var rejectUrl = $"{PublicBaseUrl}/Admin/RejectUsername?userId={userId}";
            var rows =
                DetailRow("当前昵称", oldUsername) +
                DetailRowHtml("希望改为", $"<span style='color:#f1d39a;font-weight:600;'>{E(newUsername)}</span>") +
                DetailRow("账号", username) +
                DetailRow("邮箱", email) +
                DetailRow("用户编号", $"#{userId}");
            var body =
                P($"用户 {S(username)} 申请修改昵称，请确认这次新的自我介绍：") +
                InfoBox(DetailTable(rows), "violet");
            var html = Build(
                subject: "昵称修改审核",
                title: "一个想换的新名字",
                bodyHtml: body,
                eyebrow: "ADMIN REVIEW · 昵称修改",
                preheader: $"{username} 申请将昵称改为 {newUsername}。",
                actions: new[]
                {
                    new EmailAction("通过修改", approveUrl),
                    new EmailAction("拒绝修改", rejectUrl, EmailActionKind.Danger)
                },
                accent: "violet",
                finePrint: "操作后将由系统自动通知用户审核结果。",
                footerNote: "你收到这封邮件，是因为你拥有本站的管理员权限。");
            await SendEmailAsync(_adminEmail, $"✏️ 昵称修改审核 - {username}", html);
        }

        // ============================================================
        // 6. 邮箱修改审核邮件（管理员）
        // ============================================================

        public async Task SendAdminEmailVerificationAsync(string username, string email, int userId, string oldEmail, string newEmail)
        {
            var approveUrl = $"{PublicBaseUrl}/Admin/ApproveEmail?userId={userId}";
            var rejectUrl = $"{PublicBaseUrl}/Admin/RejectEmail?userId={userId}";
            var rows =
                DetailRow("当前邮箱", oldEmail) +
                DetailRowHtml("希望改为", $"<span style='color:#f1d39a;font-weight:600;word-break:break-all;'>{E(newEmail)}</span>") +
                DetailRow("用户名", username) +
                DetailRow("用户编号", $"#{userId}");
            var body =
                P($"用户 {S(username)} 申请更换账号邮箱，请确认这次变更：") +
                InfoBox(DetailTable(rows), "cyan");
            var html = Build(
                subject: "邮箱修改审核",
                title: "有一项邮箱变更待确认",
                bodyHtml: body,
                eyebrow: "ADMIN REVIEW · 邮箱修改",
                preheader: $"{username} 申请更换账号邮箱。",
                actions: new[]
                {
                    new EmailAction("通过修改", approveUrl),
                    new EmailAction("拒绝修改", rejectUrl, EmailActionKind.Danger)
                },
                accent: "cyan",
                finePrint: "请确认新邮箱属于申请人本人；操作后系统会自动通知用户。",
                footerNote: "你收到这封邮件，是因为你拥有本站的管理员权限。");
            await SendEmailAsync(_adminEmail, $"📧 邮箱修改审核 - {username}", html);
        }

        // ============================================================
        // 7. 留言审核邮件（管理员）
        // ============================================================

        public async Task SendAdminNewMessageNotificationAsync(string visitorName, string content, int messageId)
        {
            var approveUrl = $"{PublicBaseUrl}/Admin/ApproveMessage?messageId={messageId}";
            var rejectUrl = $"{PublicBaseUrl}/Admin/RejectMessage?messageId={messageId}";
            var body =
                P("留言星环收到了一颗新的小星球，内容正在等待你的审核。") +
                InfoBox(DetailTable(DetailRow("留言者", visitorName) + DetailRow("留言编号", $"#{messageId}") + DetailRow("抵达时间", SentTime(DateTime.UtcNow))), "cyan") +
                Quote(content, "待审核的留言");
            var html = Build(
                subject: "新留言待审核",
                title: "星环来了一封新留言",
                bodyHtml: body,
                eyebrow: "GUESTBOOK · 留言审核",
                preheader: $"{visitorName} 留下了一条新留言，等待审核。",
                actions: new[]
                {
                    new EmailAction("通过并展示", approveUrl),
                    new EmailAction("删除这条留言", rejectUrl, EmailActionKind.Danger)
                },
                accent: "cyan",
                finePrint: "审核通过后，这条留言会出现在留言星环。",
                footerNote: "你收到这封邮件，是因为你拥有本站的管理员权限。");
            await SendEmailAsync(_adminEmail, "💬 新留言待审核", html);
        }

        // ============================================================
        // 8. 管理员通知：新博客发布
        // ============================================================

        public async Task SendAdminNewBlogNotificationAsync(string blogTitle)
        {
            var body =
                P("一篇新的手记已经写进星图，现在可以在博客里读到了。") +
                Quote(blogTitle, "新发布的手记") +
                T($"上线时间：{SentTime(DateTime.UtcNow)}");
            var html = Build(
                subject: "新博客发布",
                title: "有一颗新的文字星球亮起",
                bodyHtml: body,
                eyebrow: "JOURNAL · 新作上线",
                preheader: $"新博客《{blogTitle}》已发布。",
                actions: new[] { new EmailAction("去读这篇手记", $"{PublicBaseUrl}/Blog") },
                accent: "amber",
                finePrint: "继续写，把一闪而过的念头留成星光。",
                footerNote: "你收到这封邮件，是因为你拥有本站的管理员权限。");
            await SendEmailAsync(_adminEmail, "📖 新博客发布", html);
        }

        // ============================================================
        // 9. 管理员回复留言通知（发送给用户）
        // ============================================================

        public async Task SendReplyNotificationAsync(string toEmail, string userName, string originalContent, string replyContent)
        {
            var body =
                P($"{E(userName)}，你好：") +
                P("你在留言星环留下的那句话，收到了管理员的回复：") +
                Quote(originalContent, "你的留言") +
                Quote(replyContent, "管理员的回复") +
                T($"回复时间：{SentTime(DateTime.UtcNow)}");
            var html = Build(
                subject: "你的留言收到了回复",
                title: "有人在留言星环回应了你",
                bodyHtml: body,
                eyebrow: "NEW REPLY · 留言回响",
                preheader: $"{userName}，你的留言收到了一条新回复。",
                actions: new[] { new EmailAction("查看留言板", $"{PublicBaseUrl}/Message/Index") },
                accent: "violet",
                finePrint: "回信不必写得完美，真诚就很好。",
                footerNote: "你收到这封邮件，是因为你曾在留言星环留下过一条被回复的留言。");
            await SendEmailAsync(toEmail, "【Chris hopper 个人网站】你的留言收到了回复 💬", html);
        }

        // ============================================================
        // 10. 管理员通知：新授权码申请
        // ============================================================

        public async Task SendAdminNewContactRequestNotificationAsync(string identity, string platform, string authCode, string howKnowMe, string relationship, string username, string userEmail)
        {
            var rows =
                DetailRow("申请人", identity) +
                DetailRow("平台", platform == "WeChat" ? "微信" : "QQ") +
                DetailRowHtml("授权码", $"<span style='font-family:{Mono};font-size:18px;font-weight:700;letter-spacing:2px;color:#f1d39a;'>{E(authCode)}</span>") +
                DetailRow("用户名", username) +
                DetailRow("邮箱", userEmail) +
                DetailRow("如何相识", howKnowMe) +
                DetailRow("与我的关系", relationship) +
                DetailRow("申请时间", SentTime(DateTime.UtcNow));
            var body =
                P("有人想通过一束新的信号和你取得联系，以下是 TA 留下的介绍：") +
                InfoBox(DetailTable(rows), "cyan");
            var html = Build(
                subject: "新授权码申请",
                title: "新的握手申请已抵达",
                bodyHtml: body,
                eyebrow: "STAR LINK · 联系申请",
                preheader: $"{identity} 申请了联系方式，授权码 {authCode}。",
                accent: "cyan",
                finePrint: "授权码已生成。请在核对申请人身份后再决定是否通过。",
                footerNote: "你收到这封邮件，是因为有人通过网站向你发起了联系申请。");
            await SendEmailAsync(_adminEmail, "🔑 新授权码申请", html);
        }

        // ============================================================
        // 11. 用户操作通知
        // ============================================================

        public async Task SendUserActionNotificationAsync(string toEmail, string username, string actionType, string reason, string note, string? loginToken = null)
        {
            var actionMap = new Dictionary<string, string>
            {
                { "approve", "审核通过" },
                { "reject", "审核拒绝" },
                { "avatar_approve", "头像审核通过" },
                { "avatar_reject", "头像审核拒绝" },
                { "username_approve", "昵称修改通过" },
                { "username_reject", "昵称修改拒绝" },
                { "email_approve", "邮箱修改通过" },
                { "email_reject", "邮箱修改拒绝" },
                { "message_approve", "留言审核通过" },
                { "message_reject", "留言审核拒绝" },
                { "ban", "封禁" },
                { "unban", "解封" },
                { "delete", "删除账号" },
                { "activate", "账号激活" },
                { "notification", "系统通知" }
            };
            var actionName = actionMap.ContainsKey(actionType) ? actionMap[actionType] : actionType;
            var isPositive = actionType is "approve" or "avatar_approve" or "username_approve" or "email_approve" or "message_approve" or "unban" or "activate";
            var isNegative = actionType is "reject" or "avatar_reject" or "username_reject" or "email_reject" or "message_reject" or "ban" or "delete";
            var accent = isPositive ? "mint" : isNegative ? "rose" : "violet";
            var actionColor = isPositive ? "#8fe2b8" : isNegative ? "#f4a8b8" : "#c5b8ff";

            var detailUrl = !string.IsNullOrEmpty(loginToken)
                ? $"{PublicBaseUrl}/Auth/AutoLogin?token={loginToken}"
                : $"{PublicBaseUrl}/Home/Notifications";

            var extraMessage = actionType switch
            {
                "approve" => "欢迎加入 Chris hopper 的个人网站，愿这里成为你常回来看看的小宇宙。",
                "reject" => "如果对审核结果有疑问，可以联系管理员了解具体原因。",
                "notification" => "这是一条系统通知，点击下方按钮即可查看完整内容。",
                "message_approve" => "你的留言已经通过审核，现在可以在留言星环看到它。",
                "message_reject" => "很遗憾，这次留言未能通过审核，可以回到留言板查看其他内容。",
                _ => ""
            };

            var rows =
                DetailRowHtml("账号动态", $"<span style='color:{actionColor};font-weight:600;'>{E(actionName)}</span>") +
                DetailRow("说明", string.IsNullOrWhiteSpace(reason) ? "—" : reason) +
                (string.IsNullOrWhiteSpace(note) ? "" : DetailRow("管理员备注", note)) +
                DetailRow("通知时间", SentTime(DateTime.UtcNow));
            var body =
                P($"{E(username)}，你好：") +
                P($"你在 {S("Chris hopper 个人网站")} 的账号有一条新的动态，请及时查看。") +
                InfoBox(DetailTable(rows), accent) +
                (string.IsNullOrWhiteSpace(extraMessage) ? "" : P(E(extraMessage)));

            var html = Build(
                subject: $"账号{actionName}通知",
                title: $"账号动态 · {actionName}",
                bodyHtml: body,
                eyebrow: "ACCOUNT NOTICE · 账号通知",
                preheader: $"你的账号有新的动态：{actionName}。",
                actions: new[] { new EmailAction("查看详情", detailUrl) },
                accent: accent,
                finePrint: !string.IsNullOrEmpty(loginToken) ? "点击按钮后将自动登录查看，无需输入密码。" : "点击按钮前往站内通知中心查看。",
                footerNote: "你收到这封邮件，是因为你的账号触发了这项站内通知。");
            await SendEmailAsync(toEmail, $"【Chris hopper 个人网站】账号{actionName}通知", html);
        }

        // ============================================================
        // 12. 资源申请 - 管理员通知
        // ============================================================

        public async Task SendResourceRequestNotificationAsync(ResourceRequest request)
        {
            var verifyStatusText = request.VerifyStatus switch
            {
                "auto_verified" => "自动验证通过",
                "manual_required" => "待人工核验",
                "rejected" => "验证未通过",
                _ => "未验证"
            };
            var platforms = string.IsNullOrEmpty(request.Platform1) ? "未选择" : request.Platform1 + (string.IsNullOrEmpty(request.Platform2) ? "" : " + " + request.Platform2);
            var rows =
                DetailRow("申请人", request.UserName) +
                DetailRow("邮箱", request.UserEmail) +
                DetailRow("人物 / CP", request.CharacterName) +
                DetailRow("平台", platforms) +
                DetailRow("资源类型", request.ResourceType) +
                DetailRow("人物设定", request.CharacterSetting) +
                DetailRow("偏好", $"小说：{request.NovelPreference} · 漫画：{request.ComicPreference} · 图片：{request.ImagePreference}") +
                (string.IsNullOrEmpty(request.VerifyPlatform) ? "" : DetailRow("验证平台", $"{request.VerifyPlatform} · {request.VerifyAccountId}")) +
                DetailRow("验证状态", verifyStatusText) +
                DetailRow("备注", string.IsNullOrEmpty(request.AdminNote) ? "无" : request.AdminNote) +
                DetailRow("申请时间", SentTime(request.CreatedAt)) +
                DetailRow("申请编号", $"#{request.Id}");
            var body =
                P("有一份新的资源申请抵达后台，等待你的处理：") +
                InfoBox(DetailTable(rows), "cyan");
            var html = Build(
                subject: "新资源申请",
                title: "有一份新的资源申请",
                bodyHtml: body,
                eyebrow: "RESOURCE REQUEST · 资源申请",
                preheader: $"{request.UserName} 提交了资源申请，人物 / CP：{request.CharacterName}。",
                actions: new[] { new EmailAction("立即处理", $"{PublicBaseUrl}/Admin/ProcessResource/{request.Id}") },
                accent: "cyan",
                finePrint: "确认信息后即可进入后台处理这项申请。",
                footerNote: "你收到这封邮件，是因为你拥有本站的管理员权限。");
            await SendEmailAsync(_adminEmail, $"📦 新资源申请 - {request.CharacterName}", html);
        }

        // ============================================================
        // 13. 资源处理结果 - 带附件发送给用户
        // ============================================================

        private static string ResourceStatusText(string? status) => status switch
        {
            "completed" => "已完成",
            "rejected" => "已拒绝",
            "refunded" => "已退款",
            _ => "处理中"
        };

        private static string ResourceStatusColor(string? status) => status switch
        {
            "completed" => "#8fe2b8",
            "rejected" => "#f4a8b8",
            "refunded" => "#f1d39a",
            _ => "#c5b8ff"
        };

        private static string ResourceResultBody(ResourceRequest request, string attachmentInfoHtml, bool includeRefundNote, string? contactLabel = null)
        {
            var body =
                P($"{E(request.UserName)}，你好：") +
                P("你提交的资源申请已经有了处理结果，具体如下：") +
                InfoBox(DetailTable(
                    (contactLabel == null ? "" : DetailRow("联系人", request.PersonName)) +
                    DetailRow("平台", request.Platform1 + (string.IsNullOrEmpty(request.Platform2) ? "" : " + " + request.Platform2)) +
                    DetailRow("资源名称", request.ResourceName) +
                    DetailRowHtml("当前状态", $"<span style='color:{ResourceStatusColor(request.Status)};font-weight:600;'>{ResourceStatusText(request.Status)}</span>")), "cyan") +
                InfoBox(DetailTable(
                    DetailRowHtml("已找到类型", $"<span style='color:#8fe2b8;'>{E(string.IsNullOrEmpty(request.FoundTypes) ? "无" : request.FoundTypes)}</span>") +
                    DetailRowHtml("未找到类型", $"<span style='color:#f4a8b8;'>{E(string.IsNullOrEmpty(request.NotFoundTypes) ? "无" : request.NotFoundTypes)}</span>") +
                    DetailRowHtml("随信附件", attachmentInfoHtml) +
                    (string.IsNullOrEmpty(request.AdminNote) ? "" : DetailRow("管理员备注", request.AdminNote))), "neutral");

            if (includeRefundNote && request.RefundOption == "1day_paid")
            {
                body += P(request.Status == "refunded"
                    ? $"本次申请已退回 {H("¥2.00", "#f1d39a")}，退款会按原支付方式返回。"
                    : request.Status == "completed"
                        ? "本次申请已在 1 天内处理完成，无需退款。"
                        : "退款相关进度会在申请状态更新后同步。");
            }
            return body;
        }

        public async Task SendResourceResultEmailAsync(ResourceRequest request, byte[]? attachmentData = null, string? attachmentName = null)
        {
            var timestamp = DateTime.Now.ToString("yyyyMMddHHmm");
            var subject = $"{request.ResourceName}资源内容-{timestamp}";
            var attachmentInfo = string.IsNullOrEmpty(attachmentName) ? Quiet("无") : E(attachmentName);
            var processedAt = SentTime(request.ProcessedAt ?? DateTime.Now);
            var body = ResourceResultBody(request, attachmentInfo, includeRefundNote: true) +
                       T($"处理时间：{processedAt}");
            var accent = request.Status switch { "completed" => "mint", "rejected" => "rose", "refunded" => "amber", _ => "violet" };
            var html = Build(
                subject: subject,
                title: "你的资源申请，有结果了",
                bodyHtml: body,
                eyebrow: "RESOURCE DELIVERY · 资源交付",
                preheader: $"{request.ResourceName} 的处理结果已送达。",
                accent: accent,
                finePrint: string.IsNullOrEmpty(attachmentName) ? null : "附件已随信附上，请及时保存到你自己的设备。",
                footerNote: "你收到这封邮件，是因为你提交了这项资源申请。");
            await SendEmailWithAttachmentAsync(request.UserEmail, subject, html, attachmentData, attachmentName);
        }

        // ============================================================
        // 14. 支付确认通知（发送给用户）
        // ============================================================

        public async Task SendPaymentConfirmedEmailAsync(ResourceRequest request)
        {
            var rows =
                DetailRow("订单号", request.OrderId) +
                DetailRowHtml("支付金额", $"<span style='color:#8fe2b8;font-weight:600;font-size:17px;'>¥{request.Amount:F2}</span>") +
                DetailRow("确认时间", SentTime(request.PaidAt ?? DateTime.Now)) +
                (string.IsNullOrEmpty(request.PaidNote) ? "" : DetailRow("支付备注", request.PaidNote));
            var body =
                P($"{E(request.UserName)}，你好：") +
                P("管理员已经确认了你的支付，感谢你的信任。") +
                InfoBox(DetailTable(rows), "mint") +
                P("接下来管理员会继续处理你的资源申请，进度变化会通过站内通知与邮件告诉你。");
            var html = Build(
                subject: $"支付已确认 - {request.CharacterName}",
                title: "支付已确认，感谢你的信任",
                bodyHtml: body,
                eyebrow: "PAYMENT · 支付回执",
                preheader: $"支付 ¥{request.Amount:F2} 已确认，订单号 {request.OrderId}。",
                actions: new[] { new EmailAction("查看申请进度", $"{PublicBaseUrl}/Resource/History") },
                accent: "mint",
                finePrint: "请保留此邮件作为支付确认记录。",
                footerNote: "你收到这封邮件，是因为你提交了资源申请并完成了支付。");
            await SendEmailAsync(request.UserEmail, $"✅ 支付已确认 - {request.CharacterName}", html);
        }

        // ============================================================
        // 15. 关注确认邮件（发送给用户）
        // ============================================================

        public async Task SendFollowConfirmedEmailAsync(ResourceRequest request)
        {
            var rows =
                DetailRow("验证平台", request.VerifyPlatform) +
                DetailRow("账号 ID", request.VerifyAccountId) +
                DetailRow("确认时间", SentTime(request.FollowVerifiedAt ?? DateTime.Now));
            var body =
                P($"{E(request.UserName)}，你好：") +
                P($"管理员已确认你在 {S(request.VerifyPlatform)} 上完成了关注验证：") +
                InfoBox(DetailTable(rows), "mint") +
                P("你的资源申请正在处理中，请耐心等待，结果会继续通过邮件与站内通知送达。");
            var html = Build(
                subject: $"关注已确认 - {request.CharacterName}",
                title: "关注验证已确认",
                bodyHtml: body,
                eyebrow: "VERIFIED · 关注确认",
                preheader: $"你在 {request.VerifyPlatform} 的关注验证已通过。",
                actions: new[] { new EmailAction("查看申请进度", $"{PublicBaseUrl}/Resource/History") },
                accent: "mint",
                finePrint: "感谢你的耐心与配合。",
                footerNote: "你收到这封邮件，是因为你提交了资源申请并完成了关注验证。");
            await SendEmailAsync(request.UserEmail, $"✅ 关注已确认 - {request.CharacterName}", html);
        }

        // ============================================================
        // 16/17. 封禁与解封通知
        // ============================================================

        public async Task SendBanNotificationAsync(string toEmail, string username, string reason, string? loginToken = null)
        {
            var detailUrl = !string.IsNullOrEmpty(loginToken)
                ? $"{PublicBaseUrl}/Auth/AutoLogin?token={loginToken}"
                : $"{PublicBaseUrl}/Home/Notifications";
            var body =
                P($"{E(username)}，你好：") +
                P("你的账号在 Chris hopper 个人网站已被管理员封禁，暂时无法继续使用站内功能。") +
                InfoBox(DetailTable(DetailRow("封禁原因", reason) + DetailRow("操作时间", SentTime(DateTime.UtcNow))), "rose") +
                P("如果你认为这是一次误判，可以通过网站联系管理员说明情况。");
            var html = Build(
                subject: "账户封禁通知",
                title: "账号封禁通知",
                bodyHtml: body,
                eyebrow: "ACCOUNT NOTICE · 账号安全",
                preheader: "你的账号已被管理员封禁，请查看原因与处理方式。",
                actions: new[] { new EmailAction("查看详情", detailUrl, EmailActionKind.Danger) },
                accent: "rose",
                finePrint: "如有疑问，请联系管理员申诉。",
                footerNote: "你收到这封邮件，是因为你的账号状态发生了变更。");
            await SendEmailAsync(toEmail, "【Chris hopper 个人网站】⛔ 账户封禁通知", html);
        }

        public async Task SendUnbanNotificationAsync(string toEmail, string username, string? loginToken = null)
        {
            var detailUrl = !string.IsNullOrEmpty(loginToken)
                ? $"{PublicBaseUrl}/Auth/AutoLogin?token={loginToken}"
                : $"{PublicBaseUrl}/Home/Notifications";
            var body =
                P($"{E(username)}，你好：") +
                P("你的账号在 Chris hopper 个人网站已被管理员解封，现在可以继续使用原来的账号登录了。") +
                InfoBox(DetailTable(DetailRow("解封时间", SentTime(DateTime.UtcNow))), "mint") +
                P("欢迎回来。那些还没读完的手记、还没答完的题，都还在这里。");
            var html = Build(
                subject: "账户解封通知",
                title: "欢迎回来，账号已解封",
                bodyHtml: body,
                eyebrow: "ACCOUNT RESTORED · 账号恢复",
                preheader: "你的账号已由管理员解封，现在可以继续探索了。",
                actions: new[] { new EmailAction("回到网站", detailUrl) },
                accent: "mint",
                finePrint: "希望这一次回来，你能在这里找到一点轻松与灵感。",
                footerNote: "你收到这封邮件，是因为你的账号状态恢复了正常。");
            await SendEmailAsync(toEmail, "【Chris hopper 个人网站】✅ 账户解封通知", html);
        }

        // ============================================================
        // 18. 塔罗牌每日次数调整通知
        // ============================================================

        public async Task SendTarotQuotaAdjustedEmailAsync(string toEmail, string username, int limit)
        {
            var countBox = $"<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;margin:6px 0 17px;background-color:#17152b;border:1px solid #3b3463;border-radius:16px;'><tr><td align='center' style='padding:20px 12px;'><div style='font-family:{Mono};font-size:30px;line-height:1.35;font-weight:700;color:#c5b8ff;'>每日 {limit} 次</div><div style='margin-top:6px;font-size:11px;letter-spacing:.08em;color:{Muted};'>新的塔罗测试额度</div></td></tr></table>";
            var body =
                P($"{E(username)}，你好：") +
                P("管理员已调整你的塔罗牌每日测试次数：") +
                countBox +
                P("新的次数已经生效。愿每一次翻牌，都能帮你照见一点此刻真正重要的事。");
            var html = Build(
                subject: "塔罗牌每日次数已调整",
                title: "你的塔罗日程已更新",
                bodyHtml: body,
                eyebrow: "TAROT · 次数调整",
                preheader: $"你的塔罗每日测试次数已调整为每日 {limit} 次。",
                actions: new[] { new EmailAction("去抽一张牌", $"{PublicBaseUrl}/Tarot") },
                accent: "violet",
                finePrint: "塔罗是照见内心的镜子，而不是替你做决定的答案。",
                footerNote: "你收到这封邮件，是因为管理员调整了你的塔罗测试额度。");
            await SendEmailAsync(toEmail, "【Chris hopper 个人网站】🔮 塔罗牌每日次数已调整", html);
        }

        // ============================================================
        // 19. 塔罗牌次数用完通知
        // ============================================================

        public async Task SendTarotQuotaExhaustedEmailAsync(string toEmail, string username, int limit)
        {
            var body =
                P($"{E(username)}，你好：") +
                P($"你今天的 {S($"每日 {limit} 次")} 塔罗测试机会已经全部用完。") +
                P("明天 0 点会自动重置。不必急着寻找答案，有时把问题留给夜色，也是一种沉淀。") +
                InfoBox(TableHtml($"<div style='text-align:center;'><div style='font-family:{Serif};font-size:18px;line-height:1.8;color:#c5b8ff;'>把没说完的问题，留给明天的星图。</div><div style='margin-top:4px;font-size:12px;color:{Muted};'>每日额度将在 00:00 自动恢复</div></div>"), "violet");
            var html = Build(
                subject: "今日塔罗测试次数已用完",
                title: "今天的塔罗次数已用完",
                bodyHtml: body,
                eyebrow: "TAROT · 今日次数",
                preheader: $"你今天的 {limit} 次塔罗测试机会已用完，明天 0 点自动重置。",
                actions: new[] { new EmailAction("回塔罗看看", $"{PublicBaseUrl}/Tarot", EmailActionKind.Ghost) },
                accent: "violet",
                finePrint: "今天辛苦了，早一点休息也很好。",
                footerNote: "你收到这封邮件，是因为你今天用完了塔罗测试的次数。");
            await SendEmailAsync(toEmail, "【Chris hopper 个人网站】🔮 今日塔罗测试次数已用完", html);
        }

        private static string TableHtml(string innerHtml)
            => $"<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='width:100%;'><tr><td>{innerHtml}</td></tr></table>";

        // ============================================================
        // 附件邮件核心
        // ============================================================

        public async Task<bool> SendEmailWithAttachmentsAsync(
            string to,
            string subject,
            string htmlContent,
            List<(byte[] Data, string Name)>? attachments = null)
        {
            try
            {
                if (string.IsNullOrEmpty(_apiKey))
                {
                    Console.WriteLine("⚠️ Brevo API Key 未配置");
                    return false;
                }

                var attachmentList = new List<object>();
                if (attachments != null && attachments.Any())
                {
                    // 限制最多200个附件
                    var limited = attachments.Take(200).ToList();
                    foreach (var (data, name) in limited)
                    {
                        attachmentList.Add(new
                        {
                            content = Convert.ToBase64String(data),
                            name = name
                        });
                    }
                }

                var brandedHtml = EnsureBranded(subject, htmlContent);
                var requestPayload = new
                {
                    sender = new { email = "chris@chris-hopper.org", name = "Chris hopper 个人网站" },
                    to = new[] { new { email = to } },
                    subject = subject,
                    htmlContent = brandedHtml,
                    textContent = ToPlainText(brandedHtml),
                    attachment = attachmentList.Any() ? attachmentList : null
                };

                var options = new JsonSerializerOptions
                {
                    DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
                };

                var json = JsonSerializer.Serialize(requestPayload, options);
                var content = new StringContent(json, Encoding.UTF8, "application/json");

                _httpClient.DefaultRequestHeaders.Clear();
                _httpClient.DefaultRequestHeaders.Add("api-key", _apiKey);

                var response = await _httpClient.PostAsync(_apiUrl, content);
                var responseBody = await response.Content.ReadAsStringAsync();

                if (response.IsSuccessStatusCode)
                {
                    Console.WriteLine($"✅ 邮件发送成功: {to}, 附件数: {attachmentList.Count}");
                    return true;
                }
                else
                {
                    Console.WriteLine($"❌ 邮件发送失败 ({response.StatusCode}): {responseBody}");
                    return false;
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ 邮件发送异常: {ex.Message}");
                return false;
            }
        }

        public async Task SendResourceResultEmailWithAttachmentsAsync(
            ResourceRequest request,
            List<(byte[] Data, string Name)>? attachments)
        {
            var timestamp = DateTime.Now.ToString("yyyyMMddHHmm");
            var subject = $"【{request.PersonName}】资源内容-{timestamp}";
            var count = attachments?.Count ?? 0;
            var attachmentInfo = count > 0 ? $"随信附上 {count} 个文件" : Quiet("无");
            var processedAt = request.ProcessedAt?.ToString("yyyy-MM-dd HH:mm:ss") ?? "—";
            var body = ResourceResultBody(request, attachmentInfo, includeRefundNote: false, contactLabel: "联系人") +
                       T($"处理时间：{processedAt}");
            var accent = request.Status switch { "completed" => "mint", "rejected" => "rose", "refunded" => "amber", _ => "violet" };
            var html = Build(
                subject: subject,
                title: "你的资源申请，有结果了",
                bodyHtml: body,
                eyebrow: "RESOURCE DELIVERY · 资源交付",
                preheader: $"{request.ResourceName} 的处理结果已送达。",
                accent: accent,
                finePrint: count > 0 ? "附件已随信附上，请及时保存到你自己的设备。" : null,
                footerNote: "你收到这封邮件，是因为你提交了这项资源申请。");
            await SendEmailWithAttachmentsAsync(request.UserEmail, subject, html, attachments);
        }
    }
}
