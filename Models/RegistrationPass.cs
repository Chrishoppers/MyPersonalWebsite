using System;

namespace MyPersonalWebsite.Models
{
    /// <summary>
    /// 管理员生成的一次性注册通行证。扫码后由用户自行设置用户名、密码和头像。
    /// </summary>
    public class RegistrationPass
    {
        public int Id { get; set; }
        public string Token { get; set; } = string.Empty;
        /// <summary>用户完成注册时自行填写的用户名；通行证未使用时为空。</summary>
        public string Username { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string? RealName { get; set; }
        public string? Tag { get; set; }
        public string? AdminNote { get; set; }
        public string CreatedBy { get; set; } = string.Empty;
        public DateTime CreatedAtUtc { get; set; }
        public DateTime ExpiresAtUtc { get; set; }
        public DateTime? UsedAtUtc { get; set; }
        public int? UsedByUserId { get; set; }
        public DateTime? RevokedAtUtc { get; set; }
        public string? RevokedBy { get; set; }
    }
}
