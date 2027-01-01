using System.Net.Http;
using System.Text.Json;

namespace ChrisHopperApp;

/// <summary>来自站点 /downloads/android-update.json 的版本信息。</summary>
public sealed class AppUpdateInfo
{
    public int VersionCode { get; set; }
    public string VersionName { get; set; } = string.Empty;
    public string ApkUrl { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public string PublishedAt { get; set; } = string.Empty;
    public List<string> Notes { get; set; } = new();
}

public static class UpdateService
{
    public const int CurrentVersionCode = 3;
    public const string CurrentVersionName = "1.1.0";

    // 站点上的版本清单；带时间戳查询参数绕过 WebView / CDN 缓存
    public const string ManifestUrl = "https://chris-hopper.org/downloads/android-update.json";

    /// <summary>本次进程启动后是否已经做过自动检查（配置变化重建界面时不重复弹窗）。</summary>
    public static bool AutoCheckedThisSession;

    /// <summary>用户点了「稍后」的版本，本次进程内不再自动弹出。</summary>
    public static string? SkippedVersion;

    public static async Task<AppUpdateInfo?> FetchLatestAsync(CancellationToken cancellationToken = default)
    {
        try
        {
            using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
            var url = ManifestUrl + "?t=" + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            using var response = await client.GetAsync(url, cancellationToken).ConfigureAwait(false);
            if (!response.IsSuccessStatusCode) return null;
            var json = await response.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return null;

            var info = new AppUpdateInfo
            {
                VersionCode = ReadInt(root, "versionCode"),
                VersionName = ReadString(root, "versionName"),
                ApkUrl = ReadString(root, "apkUrl"),
                SizeBytes = ReadLong(root, "sizeBytes"),
                PublishedAt = ReadString(root, "publishedAt")
            };

            if (root.TryGetProperty("notes", out var notes) && notes.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in notes.EnumerateArray())
                {
                    if (item.ValueKind != JsonValueKind.String) continue;
                    var note = item.GetString();
                    if (!string.IsNullOrWhiteSpace(note)) info.Notes.Add(note!.Trim());
                }
            }

            if (string.IsNullOrWhiteSpace(info.VersionName) || string.IsNullOrWhiteSpace(info.ApkUrl)) return null;
            return info;
        }
        catch
        {
            // 离线 / 超时 / 页面维护时保持静默，不影响 App 正常使用
            return null;
        }
    }

    public static bool IsNewer(AppUpdateInfo? info)
    {
        return info != null
            && info.VersionCode > CurrentVersionCode
            && !string.IsNullOrWhiteSpace(info.ApkUrl)
            && info.ApkUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase);
    }

    private static string ReadString(JsonElement root, string name)
    {
        return root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString() ?? string.Empty
            : string.Empty;
    }

    private static int ReadInt(JsonElement root, string name)
    {
        if (!root.TryGetProperty(name, out var value)) return 0;
        if (value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number)) return number;
        if (value.ValueKind == JsonValueKind.String && int.TryParse(value.GetString(), out number)) return number;
        return 0;
    }

    private static long ReadLong(JsonElement root, string name)
    {
        if (!root.TryGetProperty(name, out var value)) return 0;
        if (value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var number)) return number;
        if (value.ValueKind == JsonValueKind.String && long.TryParse(value.GetString(), out number)) return number;
        return 0;
    }
}
