using System;
using System.Globalization;
using System.Text.Json.Serialization;

namespace MyPersonalWebsite.Models
{
    /// <summary>
    /// 新功能通知的附件元数据。文件本体存放在 App_Data/notification-attachments，
    /// 通知记录里只保存随机文件名与展示信息。
    /// </summary>
    public class NotificationAttachment
    {
        public string Id { get; set; } = string.Empty;
        public string FileName { get; set; } = string.Empty;
        public string StoredName { get; set; } = string.Empty;
        public long Size { get; set; }

        [JsonIgnore]
        public string DisplaySize => FormatSize(Size);

        public static string FormatSize(long bytes)
        {
            if (bytes < 0) bytes = 0;
            if (bytes < 1024) return $"{bytes} B";

            double value = bytes / 1024.0;
            var unit = "KB";
            if (value >= 1024)
            {
                value /= 1024.0;
                unit = "MB";
            }
            if (value >= 1024)
            {
                value /= 1024.0;
                unit = "GB";
            }

            var format = value >= 100 ? "0" : value >= 10 ? "0.#" : "0.##";
            return value.ToString(format, CultureInfo.InvariantCulture) + " " + unit;
        }
    }
}
