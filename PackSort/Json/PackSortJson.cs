using System.Text.Encodings.Web;
using System.Text.Json;

namespace MyPersonalWebsite.PackSort;

/// <summary>PackSort REST API 统一 camelCase JSON 约定（与 SignalR 推送的 State 字段保持一致）。</summary>
public static class PackSortJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        WriteIndented = false,
        PropertyNameCaseInsensitive = true
    };
}
