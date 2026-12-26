using System;

namespace MyPersonalWebsite.Models
{
    /// <summary>
    /// 邮箱验证码重发状态。每个邮箱每轮注册独立计数。
    /// </summary>
    public class EmailVerificationState
    {
        public int Id { get; set; }
        public string Email { get; set; } = string.Empty;
        public int ResendCount { get; set; }
        public DateTime LastSentAtUtc { get; set; }
        public DateTime UpdatedAtUtc { get; set; }
    }
}
