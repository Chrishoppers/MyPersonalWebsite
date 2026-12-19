using System;
using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace MyPersonalWebsite.Models
{
    public class Notification
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public string Title { get; set; } = string.Empty;
        public string Message { get; set; } = string.Empty;
        public string Type { get; set; } = "info"; // info, warning, success, danger
        public bool IsRead { get; set; } = false;
        public DateTime CreatedAt { get; set; } = DateTime.Now;

        /// <summary>功能模板 Key（mbti / tarot / daily ...）。为空表示旧版普通通知。</summary>
        public string? FeatureKey { get; set; }
        /// <summary>点击通知后的站内跳转地址（由服务端模板提供）。</summary>
        public string? ActionUrl { get; set; }
        public string? ActionLabel { get; set; }

        /// <summary>随通知发送的附件（可为空；旧通知没有该字段时按空列表处理）。</summary>
        public List<NotificationAttachment> Attachments { get; set; } = new();

        [JsonIgnore]
        public User? User { get; set; }
    }
}
