using System;

namespace MyPersonalWebsite.Models
{
    /// <summary>
    /// “记住我”持久登录令牌：浏览器持有随机明文令牌，这里只保存 SHA-256 摘要。
    /// </summary>
    public class UserRememberToken
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public string TokenHash { get; set; } = string.Empty;
        public DateTime ExpiresAt { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime? LastUsedAt { get; set; }
    }
}
