using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Services;
using MyPersonalWebsite.Services.Mbti;

namespace MyPersonalWebsite.Controllers
{
    public class FeatureNotifyPageViewModel
    {
        public List<FeatureNotificationTemplate> Templates { get; set; } = new();
        public List<FeatureRecipient> Recipients { get; set; } = new();
        public List<FeatureNotifyHistoryItem> History { get; set; } = new();
        public int CurrentUserId { get; set; }
        public string CurrentUserName { get; set; } = "";
        public bool IsLocalMode { get; set; }
        public bool EmailConfigured { get; set; }
    }

    public class FeatureNotifyHistoryItem
    {
        public int Id { get; set; }
        public string Username { get; set; } = "";
        public string FeatureKey { get; set; } = "";
        public string FeatureName { get; set; } = "";
        public string Title { get; set; } = "";
        public string Message { get; set; } = "";
        public string CreatedAt { get; set; } = "";
        public bool IsRead { get; set; }
        public int AttachmentCount { get; set; }
    }

    public class FeatureNotifySendRequest
    {
        public string? FeatureKey { get; set; }
        public string? Title { get; set; }
        public string? Message { get; set; }
        public string? RecipientMode { get; set; }
        public List<int>? UserIds { get; set; }
        public List<IFormFile>? Files { get; set; }
    }

    /// <summary>
    /// 管理员“新功能通知”工作台；同时补齐旧版 /Admin/Notifications 与 /Admin/SendNotification 的路由。
    /// 每个功能对应一套风格（模板见 FeatureNotificationCatalog，样式见 feature-notify.css）。
    /// </summary>
    [Route("Admin")]
    public class FeatureNotifyController : Controller
    {
        private readonly FeatureNotificationService _featureNotify;
        private readonly DataSyncService _dataSync;
        private readonly MbtiLocalAuthService _localAuth;
        private readonly NotificationAttachmentStore _attachmentStore;

        public FeatureNotifyController(
            FeatureNotificationService featureNotify,
            DataSyncService dataSync,
            MbtiLocalAuthService localAuth,
            NotificationAttachmentStore attachmentStore)
        {
            _featureNotify = featureNotify;
            _dataSync = dataSync;
            _localAuth = localAuth;
            _attachmentStore = attachmentStore;
        }

        private bool IsAdmin => (HttpContext.Session.GetInt32("IsAdmin") ?? 0) == 1;

        [HttpGet("FeatureNotify")]
        public async Task<IActionResult> FeatureNotify()
        {
            if (!IsAdmin)
                return Redirect("/Auth/Login?returnUrl=/Admin/FeatureNotify");

            var recipients = await _featureNotify.GetRecipientsAsync();
            var all = await _dataSync.GetAllNotificationsAsync();
            var nameById = recipients.ToDictionary(r => r.Id, r => r.Username);
            var featureHistory = all
                .Where(n => !string.IsNullOrWhiteSpace(n.FeatureKey))
                .OrderByDescending(n => n.CreatedAt).ThenByDescending(n => n.Id)
                .Take(12)
                .Select(n =>
                {
                    var tpl = FeatureNotificationCatalog.Find(n.FeatureKey);
                    return new FeatureNotifyHistoryItem
                    {
                        Id = n.Id,
                        Username = nameById.TryGetValue(n.UserId, out var uname) ? uname : $"用户 #{n.UserId}",
                        FeatureKey = n.FeatureKey ?? "",
                        FeatureName = tpl?.Name ?? "普通通知",
                        Title = n.Title,
                        Message = n.Message,
                        CreatedAt = n.CreatedAt.ToString("yyyy-MM-dd HH:mm"),
                        IsRead = n.IsRead,
                        AttachmentCount = n.Attachments?.Count ?? 0
                    };
                }).ToList();

            var vm = new FeatureNotifyPageViewModel
            {
                Templates = FeatureNotificationCatalog.All.ToList(),
                Recipients = recipients,
                History = featureHistory,
                CurrentUserId = HttpContext.Session.GetInt32("UserId") ?? 0,
                CurrentUserName = HttpContext.Session.GetString("Username") ?? "admin",
                IsLocalMode = _localAuth.IsEnabled,
                EmailConfigured = _featureNotify.IsEmailConfigured
            };
            ViewData["Title"] = "新功能通知";
            return View("~/Views/Admin/FeatureNotify.cshtml", vm);
        }

        [HttpPost("FeatureNotify/Send")]
        [RequestFormLimits(MultipartBodyLengthLimit = NotificationAttachmentStore.MaxRequestBodyBytes, ValueCountLimit = 4096)]
        [RequestSizeLimit(NotificationAttachmentStore.MaxRequestBodyBytes)]
        public async Task<IActionResult> Send([FromForm] FeatureNotifySendRequest request)
        {
            if (!IsAdmin)
                return Json(new { success = false, message = "权限不足，请以管理员身份登录" });
            if (request == null)
                return Json(new { success = false, message = "请求内容为空" });

            var result = await _featureNotify.SendAsync(
                request.FeatureKey,
                request.Title,
                request.Message,
                request.RecipientMode,
                request.UserIds,
                HttpContext.Session.GetInt32("UserId") ?? 0,
                HttpContext.Session.GetString("Username") ?? "admin",
                request.Files);
            return Json(new
            {
                success = result.Success,
                message = result.Message,
                count = result.Count,
                emailSent = result.EmailSent,
                emailFailed = result.EmailFailed,
                emailSkipped = result.EmailSkipped,
                emailConfigured = _featureNotify.IsEmailConfigured
            });
        }

        // 旧版“通知管理”入口：现在补上 action，并在发布按钮旁提供“新功能通知”工作台入口。
        [HttpGet("Notifications")]
        public async Task<IActionResult> Notifications()
        {
            if (!IsAdmin)
                return Redirect("/Auth/Login?returnUrl=/Admin/Notifications");
            var list = await _dataSync.GetAllNotificationsAsync();
            ViewBag.Users = await _featureNotify.GetRecipientUsersAsync();
            ViewData["Title"] = "通知管理";
            return View("~/Views/Admin/Notifications.cshtml", list);
        }

        [HttpPost("DeleteNotification")]
        public async Task<IActionResult> DeleteNotification([FromForm] int id)
        {
            if (!IsAdmin) return Json(new { success = false, message = "权限不足" });
            if (id <= 0) return Json(new { success = false, message = "通知不存在" });
            var removed = await _dataSync.DeleteNotificationAsync(id);
            if (removed != null)
            {
                try
                {
                    var remaining = await _dataSync.GetAllNotificationsAsync();
                    _attachmentStore.DeleteUnreferenced(removed.Attachments, remaining);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"⚠️ 清理通知附件失败: {ex.Message}");
                }
            }
            return Json(new { success = true, message = "已删除" });
        }

        [HttpPost("ClearAllNotifications")]
        public async Task<IActionResult> ClearAllNotifications()
        {
            if (!IsAdmin) return Json(new { success = false, message = "权限不足" });
            var removed = await _dataSync.ClearAllNotificationsAsync();
            try
            {
                _attachmentStore.DeleteUnreferenced(
                    removed.SelectMany(n => n.Attachments ?? new List<NotificationAttachment>()),
                    Array.Empty<Notification>());
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 清理通知附件失败: {ex.Message}");
            }
            return Json(new { success = true, message = "已清空所有通知" });
        }

        [HttpGet("SendNotification")]
        public IActionResult SendNotification()
        {
            if (!IsAdmin) return Redirect("/Auth/Login?returnUrl=/Admin/FeatureNotify");
            return Redirect("/Admin/FeatureNotify");
        }
    }
}
