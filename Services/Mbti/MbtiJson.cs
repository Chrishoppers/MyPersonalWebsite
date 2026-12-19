using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace MyPersonalWebsite.Services.Mbti
{
    public static class MbtiJson
    {
        public static readonly JsonSerializerOptions Options = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            PropertyNameCaseInsensitive = true,
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            DefaultIgnoreCondition = JsonIgnoreCondition.Never
        };

        public static readonly JsonSerializerOptions Indented = new(Options) { WriteIndented = true };

        public static string Serialize(object? value, bool indented = false)
        {
            return JsonSerializer.Serialize(value, indented ? Indented : Options);
        }

        public static T? Deserialize<T>(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return default;
            try { return JsonSerializer.Deserialize<T>(json, Options); }
            catch { return default; }
        }
    }
}
