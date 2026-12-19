using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Mail;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Services.Mbti;

namespace MyPersonalWebsite.Services
{
    public class FeatureRecipient
    {
        public int Id { get; set; }
        public string Username { get; set; } = "";
        public string Email { get; set; } = "";
        public bool IsAdmin { get; set; }
        public bool IsApproved { get; set; }
    }

    public class FeatureNotifySendResult
    {
        public bool Success { get; set; }
        public string Message { get; set; } = "";
        public int Count { get; set; }
        public int EmailSent { get; set; }
        public int EmailFailed { get; set; }
        public int EmailSkipped { get; set; }
    }

    /// <summary>
    /// 新功能通知：从功能模板取默认文案/主题/入口，由管理员决定标题、正文与收件人。
    /// 读取逻辑复用 DataSyncService（有 Turso 用 Turso，本地演示写 App_Data/local-notifications.json）。
    /// </summary>
    public class FeatureNotificationService
    {
        private readonly DataSyncService _dataSync;
        private readonly MbtiLocalAuthService _localAuth;
        private readonly NotificationAttachmentStore _attachmentStore;
        private readonly BrevoEmailService _emailService;

        public FeatureNotificationService(
            DataSyncService dataSync,
            MbtiLocalAuthService localAuth,
            NotificationAttachmentStore attachmentStore,
            BrevoEmailService emailService)
        {
            _dataSync = dataSync;
            _localAuth = localAuth;
            _attachmentStore = attachmentStore;
            _emailService = emailService;
        }

        /// <summary>邮件服务是否已配置；未配置时仍保留站内通知，但会向管理员明确报告邮件未送达。</summary>
        public bool IsEmailConfigured => _emailService.IsConfigured;

        /// <summary>可收件用户：本地演示账号，或 Turso 中未删除的用户。</summary>
        public async Task<List<User>> GetRecipientUsersAsync()
        {
            if (_localAuth.IsEnabled)
            {
                var accounts = await _localAuth.GetAllAsync();
                return accounts.Select(_localAuth.ToSiteUser)
                    .Where(u => !u.IsDeleted).OrderBy(u => u.Id).ToList();
            }
            var users = await _dataSync.GetAllUsersAsync();
            return users.Where(u => !u.IsDeleted).OrderBy(u => u.Id).ToList();
        }

        public async Task<List<FeatureRecipient>> GetRecipientsAsync()
        {
            var users = await GetRecipientUsersAsync();
            return users.Select(u => new FeatureRecipient
            {
                Id = u.Id,
                Username = u.Username,
                Email = u.Email ?? "",
                IsAdmin = u.IsAdmin,
                IsApproved = u.IsApproved
            }).ToList();
        }

        public async Task<FeatureNotifySendResult> SendAsync(
            string? featureKey,
            string? title,
            string? message,
            string? recipientMode,
            IEnumerable<int>? selectedIds,
            int currentUserId,
            string currentUsername,
            IReadOnlyList<IFormFile>? files = null)
        {
            var template = FeatureNotificationCatalog.Find(featureKey);
            if (template == null)
                return new FeatureNotifySendResult { Message = "请选择一个功能模板" };

            var safeTitle = (title ?? "").Trim();
            var safeMessage = (message ?? "").Trim();
            if (safeTitle.Length == 0) safeTitle = template.Title;
            if (safeMessage.Length == 0) safeMessage = template.Message;
            if (safeTitle.Length > 100) safeTitle = safeTitle.Substring(0, 100);
            if (safeMessage.Length > 1200) safeMessage = safeMessage.Substring(0, 1200);

            var mode = (recipientMode ?? "all").Trim().ToLowerInvariant();
            var recipients = await GetRecipientUsersAsync();
            var targets = new List<(int Id, string Name, string Email)>();

            if (mode == "self")
            {
                if (currentUserId <= 0)
                    return new FeatureNotifySendResult { Message = "无法识别当前管理员账号" };
                var self = recipients.FirstOrDefault(u => u.Id == currentUserId);
                targets.Add((currentUserId,
                    self?.Username ?? (string.IsNullOrWhiteSpace(currentUsername) ? "admin" : currentUsername),
                    self?.Email ?? ""));
            }
            else if (mode == "selected")
            {
                var ids = (selectedIds ?? Enumerable.Empty<int>()).Distinct().ToHashSet();
                targets.AddRange(recipients.Where(u => ids.Contains(u.Id) && !u.IsBanned)
                    .Select(u => (u.Id, u.Username, u.Email ?? "")));
                if (targets.Count == 0)
                    return new FeatureNotifySendResult { Message = "请至少选择一位收件人" };
            }
            else if (mode == "all")
            {
                // “所有用户”只发给未被封禁的有效账号；不包含已删除账号（GetRecipientUsersAsync 已过滤）
                targets.AddRange(recipients.Where(u => !u.IsBanned)
                    .Select(u => (u.Id, u.Username, u.Email ?? "")));
                if (targets.Count == 0)
                    return new FeatureNotifySendResult { Message = "当前没有可接收通知的有效用户" };
            }
            else
            {
                return new FeatureNotifySendResult { Message = "收件范围无效" };
            }

            // 先校验并保存附件，再逐位写入通知；任何附件校验失败都不会留下通知或文件。
            var attachmentResult = await _attachmentStore.SaveAsync(files);
            if (!attachmentResult.Success)
                return new FeatureNotifySendResult { Message = attachmentResult.Error };
            var attachments = attachmentResult.Attachments;

            var actionUrl = SafeInternalUrl(template.ActionUrl);
            var sent = 0;
            var notifiedTargets = new List<(int Id, string Name, string Email)>();
            foreach (var target in targets)
            {
                try
                {
                    await _dataSync.AddNotificationAsync(new Notification
                    {
                        UserId = target.Id,
                        Title = safeTitle,
                        Message = safeMessage,
                        Type = string.IsNullOrWhiteSpace(template.Type) ? "info" : template.Type,
                        IsRead = false,
                        CreatedAt = DateTime.Now,
                        FeatureKey = template.Key,
                        ActionUrl = actionUrl,
                        ActionLabel = template.ActionLabel,
                        Attachments = attachments
                    });
                    sent++;
                    notifiedTargets.Add(target);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"⚠️ 发送功能通知给用户 {target.Id} 失败: {ex.Message}");
                }
            }

            if (sent == 0)
            {
                _attachmentStore.DeleteFiles(attachments);
                return new FeatureNotifySendResult { Message = "发送失败，请查看服务端日志" };
            }

            // 站内通知保存成功后再发邮件。邮件是提醒渠道：失败不影响已落入收件箱的站内信，
            // 但会把成功/失败数量如实返回给管理员，绝不在邮件没发出时谎报“全部送达”。
            var emailConfigured = _emailService.IsConfigured;
            var emailSent = 0;
            var emailFailed = 0;
            var emailSkipped = 0;
            if (!emailConfigured)
                Console.WriteLine("⚠️ 新功能通知邮件未发送：BREVO_API_KEY 未配置");

            foreach (var (_, username, email) in notifiedTargets)
            {
                var to = (email ?? "").Trim();
                if (!IsUsableEmail(to))
                {
                    emailSkipped++;
                    continue;
                }
                if (!emailConfigured)
                {
                    emailFailed++;
                    continue;
                }

                try
                {
                    var html = FeatureNotificationEmailBuilder.BuildHtml(
                        username, template, safeTitle, safeMessage, actionUrl, attachments);
                    var subject = FeatureNotificationEmailBuilder.BuildSubject(safeTitle);
                    var ok = await _emailService.SendEmailAsync(to, subject, html);
                    if (ok) emailSent++;
                    else emailFailed++;
                }
                catch (Exception ex)
                {
                    emailFailed++;
                    Console.WriteLine($"⚠️ 发送功能通知邮件给 {username} 失败: {ex.Message}");
                }
            }

            var successMessage = $"已向 {sent} 位用户寄出「{template.Name}」风格通知";
            if (attachments.Count > 0) successMessage += $"，附带 {attachments.Count} 个附件";
            var emailParts = new List<string>();
            if (emailSent > 0) emailParts.Add($"已发送 {emailSent} 封");
            if (emailFailed > 0)
            {
                emailParts.Add(!emailConfigured
                    ? $"{emailFailed} 封发送失败（未配置 BREVO_API_KEY）"
                    : $"{emailFailed} 封发送失败（请检查邮件服务）");
            }
            if (emailSkipped > 0) emailParts.Add($"{emailSkipped} 位没有可用邮箱、未发邮件");
            successMessage += emailParts.Count > 0
                ? "；邮件提醒：" + string.Join("，", emailParts)
                : "；邮件提醒未发送";

            return new FeatureNotifySendResult
            {
                Success = true,
                Count = sent,
                EmailSent = emailSent,
                EmailFailed = emailFailed,
                EmailSkipped = emailSkipped,
                Message = successMessage
            };
        }

        private static bool IsUsableEmail(string? value)
        {
            var email = (value ?? "").Trim();
            if (email.Length == 0 || email.Length > 254) return false;
            return MailAddress.TryCreate(email, out var parsed)
                && string.Equals(parsed.Address, email, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>只接受站内相对路径，防止管理员输入/历史数据带来开放重定向。</summary>
        public static string? SafeInternalUrl(string? url)
        {
            var value = (url ?? "").Trim();
            if (value.Length == 0) return null;
            if (!value.StartsWith('/')) return null;
            if (value.StartsWith("//") || value.Contains('\\') || value.Contains('\r') || value.Contains('\n')) return null;
            return value;
        }
    }
}
