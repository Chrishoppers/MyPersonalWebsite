using System;

namespace MyPersonalWebsite.Models
{
    public class SiteVersion
    {
        public int Id { get; set; }
        public string Version { get; set; } = string.Empty;   // 版本号，如 v1.2.0
        public string Title { get; set; } = string.Empty;      // 更新标题（可选）
        public string Notes { get; set; } = string.Empty;      // 更新内容（多行文本）
        // 通知状态：sent = 已发送 / none = 不发送 / pending = 留存（待下次合并发送）
        public string NotifyStatus { get; set; } = "none";
        public DateTime ReleaseDate { get; set; } = DateTime.Now;
        public DateTime? NotifiedAt { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.Now;
    }
}
