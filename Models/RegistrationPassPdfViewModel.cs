using System.Globalization;

namespace MyPersonalWebsite.Models
{
    /// <summary>
    /// 管理员浏览器端导出 PDF 所需的只读数据。PDF 在浏览器中生成，
    /// 服务端只返回这个打印页面，避免占用生产网站的内存。
    /// </summary>
    public class RegistrationPassPdfViewModel
    {
        private static readonly CultureInfo LocalCulture = CultureInfo.GetCultureInfo("zh-CN");

        public RegistrationPass Pass { get; init; } = new();
        public string RegisterUrl { get; init; } = string.Empty;
        public string? QrDataUrl { get; init; }
        public string? BarcodeDataUrl { get; init; }
        public string ExportFileName { get; init; } = "扫码注册通行证.pdf";
        public DateTime NowUtc { get; init; } = DateTime.UtcNow;

        public bool IsUsed => Pass.UsedAtUtc.HasValue;
        public bool IsRevoked => !IsUsed && Pass.RevokedAtUtc.HasValue;
        public bool IsExpired => !IsUsed && !IsRevoked && Pass.ExpiresAtUtc <= NowUtc;
        public bool IsActive => !IsUsed && !IsRevoked && !IsExpired;

        public string StatusLabel => IsUsed ? "已使用" : IsExpired ? "已过期" : IsRevoked ? "已撤销" : "可使用";
        public string StatusKey => IsUsed ? "used" : IsExpired ? "expired" : IsRevoked ? "revoked" : "active";
        public int RemainingDays => Math.Max(0, (int)Math.Ceiling((Pass.ExpiresAtUtc - NowUtc).TotalDays));

        public string DisplayName
        {
            get
            {
                if (!string.IsNullOrWhiteSpace(Pass.RealName)) return Pass.RealName!.Trim();
                if (IsUsed && !string.IsNullOrWhiteSpace(Pass.Username)) return Pass.Username.Trim();
                return "受邀新成员";
            }
        }

        public string DisplayUsername =>
            IsUsed && !string.IsNullOrWhiteSpace(Pass.Username) ? Pass.Username.Trim() : "待用户设置";

        public string DisplayRealName =>
            string.IsNullOrWhiteSpace(Pass.RealName) ? "未填写" : Pass.RealName!.Trim();

        public string DisplayTag =>
            string.IsNullOrWhiteSpace(Pass.Tag) ? "未填写" : "#" + Pass.Tag!.Trim();

        public string DisplayNote =>
            string.IsNullOrWhiteSpace(Pass.AdminNote) ? "—" : Pass.AdminNote!.Trim();

        public string DisplayCreatedBy =>
            string.IsNullOrWhiteSpace(Pass.CreatedBy) ? "admin" : Pass.CreatedBy;

        public string CreatedLocal => Local(Pass.CreatedAtUtc);
        public string ExpiresLocal => Local(Pass.ExpiresAtUtc);
        public string UsedLocal => Local(Pass.UsedAtUtc ?? Pass.ExpiresAtUtc);
        public string StatusDisplay => IsActive ? $"可使用 · 还剩 {RemainingDays} 天" : StatusLabel;

        public string Subtitle
        {
            get
            {
                if (IsUsed) return "已由受邀人完成注册 · 邮箱验证、账号审核与头像审核已自动通过";
                if (IsRevoked) return "管理员已撤销本次邀请 · 详细信息留档";
                if (IsExpired) return "邀请已超过有效期 · 详细信息留档";
                return "等待受邀人双码验证 · 用户名、密码与头像由用户自行填写";
            }
        }

        public string StatusHeadline
        {
            get
            {
                if (IsUsed) return "通行证已完成注册，不能重复使用";
                if (IsRevoked) return "邀请已被管理员撤销";
                if (IsExpired) return "通行证已超过有效期";
                return string.Empty;
            }
        }

        public string StatusDescription
        {
            get
            {
                if (IsUsed) return "该二维码、Code 128 条形码与注册短链均已失效，仅保留作详情与注册记录留档。";
                if (IsRevoked) return "二维码、条形码与注册短链已全部失效，不能用于打开注册表单。请重新生成一张新通行证。";
                if (IsExpired) return "二维码、条形码与注册短链已失效，无法继续注册。请联系管理员重新生成一张新通行证。";
                return string.Empty;
            }
        }

        public string ProfileFootnote => IsActive
            ? "一次性使用  ·  仅限受邀人本人  ·  请勿公开转发"
            : "本页为通行证详情留档  ·  当前状态不可用于注册";

        public string InactiveOutro => IsActive ? string.Empty
            : "如需邀请新用户，请在管理后台重新生成一张通行证，再把新通行证的两页 PDF 发送给对方。";

        public string NoteSizeClass => DisplayNote.Length > 210 ? "note-long" : DisplayNote.Length > 120 ? "note-medium" : string.Empty;

        private static string Local(DateTime utc) =>
            utc.ToLocalTime().ToString("yyyy-MM-dd HH:mm", LocalCulture);
    }
}
