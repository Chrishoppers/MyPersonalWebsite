using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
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
    }

    /// <summary>
    /// 新功能通知：从功能模板取默认文案/主题/入口，由管理员决定标题、正文与收件人。
    /// 读取逻辑复用 DataSyncService（有 Turso 用 Turso，本地演示写 App_Data/local-notifications.json）。
    /// </summary>
    public class FeatureNotificationService
    {
        private readonly DataSyncService _dataSync;
        private readonly MbtiLocalAuthService _localAuth;

        public FeatureNotificationService(DataSyncService dataSync, MbtiLocalAuthService localAuth)
        {
            _dataSync = dataSync;
            _localAuth = localAuth;
        }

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
            string currentUsername)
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
            var targets = new List<(int Id, string Name)>();

            if (mode == "self")
            {
                if (currentUserId <= 0)
                    return new FeatureNotifySendResult { Message = "无法识别当前管理员账号" };
                targets.Add((currentUserId, string.IsNullOrWhiteSpace(currentUsername) ? "admin" : currentUsername));
            }
            else if (mode == "selected")
            {
                var ids = (selectedIds ?? Enumerable.Empty<int>()).Distinct().ToHashSet();
                targets.AddRange(recipients.Where(u => ids.Contains(u.Id) && !u.IsBanned).Select(u => (u.Id, u.Username)));
                if (targets.Count == 0)
                    return new FeatureNotifySendResult { Message = "请至少选择一位收件人" };
            }
            else if (mode == "all")
            {
                // “所有用户”只发给未被封禁的有效账号；不包含已删除账号（GetRecipientUsersAsync 已过滤）
                targets.AddRange(recipients.Where(u => !u.IsBanned).Select(u => (u.Id, u.Username)));
                if (targets.Count == 0)
                    return new FeatureNotifySendResult { Message = "当前没有可接收通知的有效用户" };
            }
            else
            {
                return new FeatureNotifySendResult { Message = "收件范围无效" };
            }

            var actionUrl = SafeInternalUrl(template.ActionUrl);
            var sent = 0;
            foreach (var (userId, _) in targets)
            {
                try
                {
                    await _dataSync.AddNotificationAsync(new Notification
                    {
                        UserId = userId,
                        Title = safeTitle,
                        Message = safeMessage,
                        Type = string.IsNullOrWhiteSpace(template.Type) ? "info" : template.Type,
                        IsRead = false,
                        CreatedAt = DateTime.Now,
                        FeatureKey = template.Key,
                        ActionUrl = actionUrl,
                        ActionLabel = template.ActionLabel
                    });
                    sent++;
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"⚠️ 发送功能通知给用户 {userId} 失败: {ex.Message}");
                }
            }

            if (sent == 0)
                return new FeatureNotifySendResult { Message = "发送失败，请查看服务端日志" };

            return new FeatureNotifySendResult
            {
                Success = true,
                Count = sent,
                Message = $"已向 {sent} 位用户发送「{template.Name}」风格通知"
            };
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
