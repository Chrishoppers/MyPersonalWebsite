using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services
{
    public class NotificationAttachmentSaveResult
    {
        public bool Success { get; set; }
        public string Error { get; set; } = string.Empty;
        public List<NotificationAttachment> Attachments { get; set; } = new();
    }

    /// <summary>
    /// 新功能通知附件：支持任意扩展名的文件，不做 MIME / 扩展名白名单；
    /// 下载时统一以 application/octet-stream + attachment 返回，避免被浏览器当页面渲染。
    /// </summary>
    public class NotificationAttachmentStore
    {
        public const int MaxFiles = 10;
        public const long MaxFileBytes = 50L * 1024 * 1024;
        public const long MaxTotalBytes = 100L * 1024 * 1024;
        // 预留 multipart 边界/表单字段的余量，正常的 100MB 合计附件不会被提前拦截。
        public const long MaxRequestBodyBytes = 110L * 1024 * 1024;

        private static readonly Regex StoredNamePattern = new(
            @"\A[a-f0-9]{32}\.bin\z",
            RegexOptions.Compiled | RegexOptions.CultureInvariant);

        private readonly string _rootPath;

        public NotificationAttachmentStore(IHostEnvironment environment)
        {
            var contentRoot = environment.ContentRootPath ?? Directory.GetCurrentDirectory();
            _rootPath = Path.Combine(contentRoot, "App_Data", "notification-attachments");
        }

        /// <summary>校验并落盘本次选择的全部附件；空列表合法（表示不带附件）。</summary>
        public async Task<NotificationAttachmentSaveResult> SaveAsync(IReadOnlyList<IFormFile>? files)
        {
            var selected = new List<IFormFile>();
            if (files != null)
            {
                foreach (var file in files)
                {
                    if (file == null) continue;
                    // 未选择文件时表单可能带一个空占位项；真正选中的 0 字节文件仍有文件名，会被保留。
                    if (file.Length == 0 && string.IsNullOrWhiteSpace(file.FileName)) continue;
                    selected.Add(file);
                }
            }

            if (selected.Count == 0)
                return new NotificationAttachmentSaveResult { Success = true };

            if (selected.Count > MaxFiles)
                return Fail($"最多只能添加 {MaxFiles} 个附件，请减少后再发送");

            long total = 0;
            foreach (var file in selected)
            {
                if (file.Length < 0 || file.Length > MaxFileBytes)
                {
                    var name = NormalizeFileName(file.FileName, "未命名文件");
                    return Fail($"附件「{name}」超过单个 {FormatMegabytes(MaxFileBytes)} 的上限");
                }
                if (total > MaxTotalBytes - file.Length)
                    return Fail($"附件合计大小超过 {FormatMegabytes(MaxTotalBytes)} 的上限");
                total += file.Length;
            }

            var saved = new List<NotificationAttachment>();
            var physicalPaths = new List<string>();
            try
            {
                Directory.CreateDirectory(_rootPath);
                foreach (var file in selected)
                {
                    var id = Guid.NewGuid().ToString("N");
                    var storedName = id + ".bin";
                    var fullPath = Path.Combine(_rootPath, storedName);
                    physicalPaths.Add(fullPath);

                    await using (var target = new FileStream(
                        fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None,
                        81920, FileOptions.Asynchronous | FileOptions.SequentialScan))
                    {
                        await using var source = file.OpenReadStream();
                        await source.CopyToAsync(target);
                    }

                    saved.Add(new NotificationAttachment
                    {
                        Id = id,
                        FileName = NormalizeFileName(file.FileName, "未命名文件"),
                        StoredName = storedName,
                        Size = file.Length
                    });
                }

                return new NotificationAttachmentSaveResult { Success = true, Attachments = saved };
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 保存通知附件失败: {ex.Message}");
                foreach (var path in physicalPaths)
                    TryDeletePath(path);
                return Fail("附件保存失败，请稍后重试或联系管理员");
            }
        }

        /// <summary>打开附件供下载；元数据不合法或文件缺失时返回 null。</summary>
        public Stream? OpenRead(NotificationAttachment? attachment)
        {
            var path = GetPhysicalPath(attachment);
            if (path == null) return null;
            try
            {
                if (!File.Exists(path)) return null;
                return new FileStream(
                    path, FileMode.Open, FileAccess.Read, FileShare.Read,
                    81920, FileOptions.Asynchronous | FileOptions.SequentialScan);
            }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
            {
                Console.WriteLine($"⚠️ 打开通知附件失败: {ex.Message}");
                return null;
            }
        }

        /// <summary>删除一批附件文件（失败只记录日志，不影响通知本身的删除）。</summary>
        public void DeleteFiles(IEnumerable<NotificationAttachment>? attachments)
        {
            if (attachments == null) return;
            foreach (var attachment in attachments)
            {
                var path = GetPhysicalPath(attachment);
                if (path != null) TryDeletePath(path);
            }
        }

        /// <summary>
        /// 通知被删除/清空后清理磁盘文件；仍被 remaining 中任意通知引用的文件会保留。
        /// </summary>
        public void DeleteUnreferenced(
            IEnumerable<NotificationAttachment>? candidates,
            IEnumerable<Notification>? remaining)
        {
            var keep = new HashSet<string>(StringComparer.Ordinal);
            if (remaining != null)
            {
                foreach (var notification in remaining)
                {
                    if (notification.Attachments == null) continue;
                    foreach (var attachment in notification.Attachments)
                    {
                        if (!string.IsNullOrEmpty(attachment?.StoredName))
                            keep.Add(attachment.StoredName);
                    }
                }
            }

            if (candidates == null) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var attachment in candidates)
            {
                if (attachment == null || string.IsNullOrEmpty(attachment.StoredName)) continue;
                if (keep.Contains(attachment.StoredName) || !seen.Add(attachment.StoredName)) continue;
                DeleteFiles(new[] { attachment });
            }
        }

        private string? GetPhysicalPath(NotificationAttachment? attachment)
        {
            var storedName = attachment?.StoredName;
            if (string.IsNullOrEmpty(storedName) || !StoredNamePattern.IsMatch(storedName)) return null;
            return Path.Combine(_rootPath, storedName);
        }

        private void TryDeletePath(string path)
        {
            try
            {
                if (File.Exists(path)) File.Delete(path);
            }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
            {
                Console.WriteLine($"⚠️ 删除通知附件失败: {ex.Message}");
            }
        }

        private static NotificationAttachmentSaveResult Fail(string error)
            => new() { Success = false, Error = error };

        private static string FormatMegabytes(long bytes)
            => (bytes / (1024.0 * 1024.0)).ToString("0.#", System.Globalization.CultureInfo.InvariantCulture) + " MB";

        /// <summary>
        /// 展示/下载用的文件名：去掉路径与控制字符，只保留文件名本身，并限制长度。
        /// 不改扩展名，因此 .exe / .zip / .psd 等任意类型都能原样下载。
        /// </summary>
        private static string NormalizeFileName(string? raw, string fallback)
        {
            var name = raw ?? string.Empty;
            name = name.Replace('\\', '/');
            var slash = name.LastIndexOf('/');
            if (slash >= 0) name = name[(slash + 1)..];

            var builder = new StringBuilder(name.Length);
            foreach (var ch in name)
            {
                if (ch < 32 || ch == 127) continue;
                builder.Append(ch);
            }

            name = builder.ToString().Trim();
            while (name.Length > 0 && (name.EndsWith('.') || name.EndsWith(' ')))
                name = name[..^1].TrimEnd();
            if (name.Length == 0 || name == "." || name == "..") name = fallback;

            const int maxLength = 180;
            if (name.Length > maxLength)
            {
                var extension = Path.GetExtension(name);
                if (extension.Length > 24) extension = string.Empty;
                var keep = maxLength - extension.Length;
                if (keep < 1)
                {
                    keep = maxLength;
                    extension = string.Empty;
                }
                if (keep > 0 && char.IsHighSurrogate(name[keep - 1])) keep--;
                name = name[..keep].TrimEnd() + extension;
                if (name.Length == 0) name = fallback;
            }

            return name;
        }
    }
}
