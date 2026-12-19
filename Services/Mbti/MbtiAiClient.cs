using System.Diagnostics;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace MyPersonalWebsite.Services.Mbti
{
    public class MbtiAiCallResult
    {
        public bool Success { get; set; }
        public string Content { get; set; } = string.Empty;
        public string? Error { get; set; }
        public string Model { get; set; } = string.Empty;
        public int PromptTokens { get; set; }
        public int CompletionTokens { get; set; }
        public int TotalTokens => PromptTokens + CompletionTokens;
        public decimal Cost { get; set; }
        public long LatencyMs { get; set; }
        public string Provider { get; set; } = "deepseek";
        public string FinishReason { get; set; } = string.Empty;
        /// <summary>发送给模型的内容（用于管理员审计日志）。</summary>
        public string RequestText { get; set; } = string.Empty;
    }

    public class MbtiAiStatus
    {
        public bool Live { get; set; }
        public string Provider { get; set; } = "local";
        public string Model { get; set; } = "心象推演引擎";
        public string EndpointHost { get; set; } = "";
        public decimal InputPricePerMillion { get; set; }
        public decimal OutputPricePerMillion { get; set; }
        public string ModeLabel { get; set; } = "本地推演引擎（未配置实时模型密钥）";
        public int TimeoutSeconds { get; set; }
        public int ReportTimeoutSeconds { get; set; }
    }

    /// <summary>
    /// DeepSeek 兼容 Chat Completions 客户端（用于 AI 出题与解读增强）。
    /// 没有密钥、网络失败、返回非法时由上层自动回退到本地心象推演引擎，保证功能可用。
    /// </summary>
    public class MbtiAiClient
    {
        private readonly HttpClient _http;
        private readonly IConfiguration _config;
        private readonly ILogger<MbtiAiClient> _logger;
        private readonly string _apiKey;
        private readonly string _apiUrl;
        private readonly string _model;
        private readonly bool _forceLocal;

        public bool IsLiveEnabled => !_forceLocal && !string.IsNullOrWhiteSpace(_apiKey) && !string.IsNullOrWhiteSpace(_apiUrl);
        public string Model => _model;

        public MbtiAiClient(HttpClient http, IConfiguration config, ILogger<MbtiAiClient> logger)
        {
            _http = http;
            _config = config;
            _logger = logger;
            _apiKey = Environment.GetEnvironmentVariable("DEEPSEEK_API_KEY") ?? config["DeepSeek:ApiKey"] ?? "";
            _apiUrl = config["Mbti:AiApiUrl"] ?? config["DeepSeek:ApiUrl"] ?? "https://api.deepseek.com/chat/completions";
            _model = config["Mbti:AiModel"] ?? config["DeepSeek:Model"] ?? "deepseek-chat";
            _forceLocal = string.Equals(config["Mbti:AiProvider"], "local", StringComparison.OrdinalIgnoreCase);
        }

        public MbtiAiStatus GetStatus()
        {
            var host = "";
            try { host = new Uri(_apiUrl).Host; } catch { }
            var input = decimal.TryParse(_config["DeepSeek:InputPricePerMillion"], out var i) ? i : 2.0m;
            var output = decimal.TryParse(_config["DeepSeek:OutputPricePerMillion"], out var o) ? o : 8.0m;
            return new MbtiAiStatus
            {
                Live = IsLiveEnabled,
                Provider = IsLiveEnabled ? "deepseek" : "local",
                Model = IsLiveEnabled ? _model : "心象推演引擎",
                EndpointHost = host,
                InputPricePerMillion = input,
                OutputPricePerMillion = output,
                ModeLabel = IsLiveEnabled ? $"实时大模型 · {_model}" : "本地推演引擎（未配置实时模型密钥）",
                TimeoutSeconds = GetBaseTimeoutSeconds(),
                ReportTimeoutSeconds = GetReportTimeoutSeconds()
            };
        }

        public decimal EstimateCost(int promptTokens, int completionTokens)
        {
            decimal.TryParse(_config["DeepSeek:InputPricePerMillion"], out var input);
            decimal.TryParse(_config["DeepSeek:OutputPricePerMillion"], out var output);
            if (input <= 0) input = 2.0m;
            if (output <= 0) output = 8.0m;
            var cost = promptTokens / 1_000_000m * input + completionTokens / 1_000_000m * output;
            return Math.Round(cost, 6);
        }

        /// <summary>单次出题 / 追问的等待上限（旧上限 150s 保留）。</summary>
        public int GetBaseTimeoutSeconds()
            => int.TryParse(_config["Mbti:AiTimeoutSeconds"], out var t) ? Math.Clamp(t, 10, 150) : 75;

        /// <summary>
        /// 最终 AI 解读增强的等待上限：默认是出题超时的 2 倍（75s → 150s）；
        /// 可用 Mbti:AiReportTimeoutSeconds 单独覆盖，最大 300s（旧上限 150s 的 2 倍）。
        /// </summary>
        public int GetReportTimeoutSeconds()
        {
            if (int.TryParse(_config["Mbti:AiReportTimeoutSeconds"], out var r) && r > 0)
                return Math.Clamp(r, 10, 300);
            return Math.Clamp(GetBaseTimeoutSeconds() * 2, 10, 300);
        }

        public async Task<MbtiAiCallResult> CompleteJsonAsync(
            string systemPrompt,
            string userPrompt,
            int maxTokens,
            double temperature = 0.75,
            CancellationToken ct = default,
            bool disableThinking = false,
            int? timeoutSeconds = null,
            string? reasoningEffort = null)
        {
            var sw = Stopwatch.StartNew();
            var result = new MbtiAiCallResult
            {
                Provider = "deepseek",
                Model = _model,
                RequestText = Truncate($"【system】\n{systemPrompt}\n\n【user】\n{userPrompt}", 9000)
            };
            if (!IsLiveEnabled)
            {
                result.Success = false;
                result.Error = "未配置实时模型密钥，使用本地引擎";
                result.LatencyMs = 0;
                return result;
            }

            var timeoutSec = timeoutSeconds.HasValue
                ? Math.Clamp(timeoutSeconds.Value, 10, 300)
                : GetBaseTimeoutSeconds();
            try
            {
                using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct);
                linked.CancelAfter(TimeSpan.FromSeconds(timeoutSec));

                var payload = new Dictionary<string, object?>
                {
                    ["model"] = _model,
                    ["messages"] = new[]
                    {
                        new { role = "system", content = systemPrompt },
                        new { role = "user", content = userPrompt }
                    },
                    ["temperature"] = temperature,
                    ["max_tokens"] = maxTokens,
                    ["stream"] = false,
                    ["response_format"] = new { type = "json_object" }
                };
                // DeepSeek V4 默认开启思考模式（high），且思考 token 与正文一起计入 max_tokens。
                // 出题 / 追问只需要一句 JSON 陈述句：关闭思考可避免额度被推理耗尽，
                // 同时把延迟从数秒降到亚秒级。
                // 报告解读体量大：保留思考但降低到 low，并配合更大的 max_tokens；
                // 若仍被截断，上层会用 disableThinking:true 做一次非思考重试。
                if (disableThinking)
                    payload["thinking"] = new { type = "disabled" };
                else if (!string.IsNullOrWhiteSpace(reasoningEffort))
                    payload["reasoning_effort"] = reasoningEffort;
                using var req = new HttpRequestMessage(HttpMethod.Post, _apiUrl);
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);
                req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

                using var resp = await _http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, linked.Token);
                var body = await resp.Content.ReadAsStringAsync(linked.Token);
                sw.Stop();
                result.LatencyMs = sw.ElapsedMilliseconds;

                if (!resp.IsSuccessStatusCode)
                {
                    result.Success = false;
                    result.Error = $"HTTP {(int)resp.StatusCode}: {Truncate(body, 500)}";
                    _logger.LogWarning("AI 调用失败 {Status}: {Body}", (int)resp.StatusCode, Truncate(body, 300));
                    return result;
                }

                using var doc = JsonDocument.Parse(body);
                var root = doc.RootElement;
                if (root.TryGetProperty("usage", out var usage))
                {
                    result.PromptTokens = ReadInt(usage, "prompt_tokens");
                    result.CompletionTokens = ReadInt(usage, "completion_tokens");
                    if (result.PromptTokens == 0 && usage.TryGetProperty("prompt_cache_hit_tokens", out var hit)) result.PromptTokens += hit.GetInt32();
                    if (result.PromptTokens == 0 && usage.TryGetProperty("prompt_cache_miss_tokens", out var miss)) result.PromptTokens += miss.GetInt32();
                }
                result.Cost = EstimateCost(result.PromptTokens, result.CompletionTokens);
                if (root.TryGetProperty("model", out var m) && m.ValueKind == JsonValueKind.String)
                    result.Model = m.GetString() ?? _model;

                var content = "";
                try
                {
                    var choice = root.GetProperty("choices")[0];
                    content = choice.GetProperty("message").GetProperty("content").GetString() ?? "";
                    try { result.FinishReason = choice.GetProperty("finish_reason").GetString() ?? ""; } catch { }
                }
                catch
                {
                    result.Success = false;
                    result.Error = "模型返回格式缺少 choices[0].message.content";
                    return result;
                }

                content = StripCodeFence(content).Trim();
                result.Content = content;
                if (result.FinishReason == "length")
                {
                    result.Success = false;
                    result.Error = string.IsNullOrWhiteSpace(content)
                        ? $"模型输出被截断（finish_reason=length，max_tokens={maxTokens}），未生成正文"
                        : $"模型输出被截断（finish_reason=length，max_tokens={maxTokens}），JSON 不完整";
                    return result;
                }
                if (string.IsNullOrWhiteSpace(content))
                {
                    result.Success = false;
                    result.Error = string.IsNullOrWhiteSpace(result.FinishReason)
                        ? "模型返回空内容"
                        : $"模型返回空内容（finish_reason={result.FinishReason}）";
                    return result;
                }
                result.Success = true;
                return result;
            }
            catch (OperationCanceledException)
            {
                sw.Stop();
                result.LatencyMs = sw.ElapsedMilliseconds;
                result.Success = false;
                result.Error = $"AI 请求超时（超过 {timeoutSec} 秒）";
                _logger.LogWarning("AI 请求超时（{Ms}ms，上限 {TimeoutSec}s）", result.LatencyMs, timeoutSec);
                return result;
            }
            catch (Exception ex)
            {
                sw.Stop();
                result.LatencyMs = sw.ElapsedMilliseconds;
                result.Success = false;
                result.Error = Truncate(ex.Message, 500);
                _logger.LogWarning(ex, "AI 调用异常");
                return result;
            }
        }

        public static string StripCodeFence(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return text ?? "";
            var t = text.Trim();
            if (t.StartsWith("```"))
            {
                t = Regex.Replace(t, @"^```(?:json)?\s*", "", RegexOptions.IgnoreCase);
                t = Regex.Replace(t, @"\s*```\s*$", "");
            }
            return t.Trim();
        }

        private static int ReadInt(JsonElement el, string name)
        {
            if (!el.TryGetProperty(name, out var v)) return 0;
            if (v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i)) return i;
            return 0;
        }

        private static string Truncate(string s, int max)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Length <= max ? s : s[..max] + "…";
        }
    }
}
