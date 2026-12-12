using System;
using System.Collections.Generic;

namespace MyPersonalWebsite.Models
{
    public class User
    {
        public int Id { get; set; }
        public string Username { get; set; } = string.Empty;
        public bool IsApproved { get; set; } = false;  // 管理员是否审核通过
       
        public string? LoginToken { get; set; }
public DateTime? LoginTokenExpiry { get; set; }
        public string Email { get; set; } = string.Empty;
        public int VerifyGameScore { get; set; } = 0;      // 验证大闯关积分
public int VerifyGameMaxLevel { get; set; } = 0;   // 最高关卡
public int VerifyGameMaxCombo { get; set; } = 0;   // 最高连击
        public string PasswordHash { get; set; } = string.Empty;
        public string? VerificationCode { get; set; }
        public DateTime? VerificationCodeExpiry { get; set; }
        public bool IsEmailVerified { get; set; } = false;
        public bool IsAdmin { get; set; } = false;
        public DateTime CreatedAt { get; set; } = DateTime.Now;
        public DateTime? LastLoginAt { get; set; }
        public bool IsBanned { get; set; } = false;
        public DateTime? BanExpiry { get; set; }
        public string? BanReason { get; set; }
        public string? BanNote { get; set; }
        public bool IsDeleted { get; set; } = false;
        public DateTime? DeletedAt { get; set; }
        public string? DeleteReason { get; set; }
        public string? DeleteNote { get; set; }
        public string? AvatarUrl { get; set; }
        public bool IsAvatarApproved { get; set; } = false;
        public DateTime? AvatarSubmittedAt { get; set; }
        public string? PendingEmail { get; set; }
        public string? PendingUsername { get; set; }
        public bool IsEmailChangeApproved { get; set; } = false;
        public bool IsUsernameChangeApproved { get; set; } = false;
        public bool IsStreakEmailEnabled { get; set; } = false;  // 是否开启
    public DateTime? StreakEmailOptInAt { get; set; }        // 开启时间
    public int LastStreakEmailDay { get; set; } = 0;          // 最后发送时的连续天数
         // ⭐ 新增：是否受限用户（通过二维码注册）
    public bool IsRestricted { get; set; } = false;
    
    // ⭐ 新增：受限原因
    public string? RestrictionReason { get; set; }
        public DateTime? BannedAt { get; set; }
    public string? BannedBy { get; set; }
    public int BanCount { get; set; } = 0;

    // ⭐ 管理员备注（仅管理员可见）：真名 / 标签 / 备注
    public string? RealName { get; set; }
    public string? Tag { get; set; }
    public string? AdminNote { get; set; }


        public ICollection<Message>? Messages { get; set; }
    }
}
