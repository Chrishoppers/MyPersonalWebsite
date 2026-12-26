using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;

namespace MyPersonalWebsite.Services
{
    /// <summary>
    /// 一次 AI 调用的真实结果。与旧版 GetAIResponseAsync 不同，调用方可以区分
    /// “模型真的作答了”与“网络/接口失败后的兜底文本”，并拿到 token 用量。
    /// </summary>
    public class AiResponseResult
    {
        public bool Success { get; set; }
        public string Content { get; set; } = string.Empty;
        public int PromptTokens { get; set; }
        public int CompletionTokens { get; set; }
        public int? StatusCode { get; set; }
        public string? Error { get; set; }
    }

    public class DeepSeekService
    {
        private readonly HttpClient _httpClient;
        private readonly string _apiKey;
        private readonly string _apiUrl;
        private readonly string _defaultModel;

        public DeepSeekService(HttpClient httpClient, IConfiguration config)
        {
            _httpClient = httpClient;
            _apiKey = Environment.GetEnvironmentVariable("DEEPSEEK_API_KEY") ?? config["DeepSeek:ApiKey"] ?? string.Empty;
            _apiUrl = config["DeepSeek:ApiUrl"] ?? "https://api.deepseek.com/chat/completions";
            _defaultModel = config["DeepSeek:Model"] ?? "deepseek-v4-pro";
        }

        /// <summary>
        /// 获取 AI 回复（支持自定义 system prompt）
        /// </summary>
        public async Task<string> GetAIResponseAsync(string userMessage, string? systemPrompt = null, int maxTokens = 800, double temperature = 0.6)
        {
            var result = await GetAIResponseResultAsync(userMessage, systemPrompt, maxTokens, temperature);
            return result.Success && !string.IsNullOrWhiteSpace(result.Content)
                ? result.Content
                : GetFallbackResponse(userMessage);
        }

        /// <summary>
        /// 结构化 AI 调用：不返回狼人杀兜底文本，失败时 Success=false，便于业务层向用户准确报错。
        /// </summary>
        public async Task<AiResponseResult> GetAIResponseResultAsync(
            string userMessage,
            string? systemPrompt = null,
            int maxTokens = 800,
            double temperature = 0.6,
            CancellationToken cancellationToken = default)
        {
            var result = new AiResponseResult();
            try
            {
                // 若未提供 systemPrompt，则使用兼容旧行为的狼人杀默认提示
                var system = systemPrompt ?? $@"你是一个狼人杀游戏的AI陪玩玩家。你的名字叫'AI小蓝'。\n\n规则：\n1. 你是一个普通的平民玩家，没有特殊技能\n2. 你会根据其他玩家的发言做出合理反应\n3. 你会积极参与讨论和投票\n4. 你的发言要自然、简短（20-40字），像真人玩家一样\n5. 不要暴露你是AI\n6. 你会表现出一定的情绪（紧张、兴奋、怀疑等）\n7. 你会根据游戏阶段调整发言策略\n\n请根据玩家的发言，给出一个自然的回复。只回复内容，不要加任何前缀。";

                var request = new
                {
                    model = _defaultModel,
                    messages = new[]
                    {
                        new { role = "system", content = system },
                        new { role = "user", content = userMessage }
                    },
                    temperature = temperature,
                    max_tokens = maxTokens,
                    stream = false,
                    thinking = new { type = "disabled" }
                };

                var json = JsonSerializer.Serialize(request);
                var content = new StringContent(json, Encoding.UTF8, "application/json");
                _httpClient.DefaultRequestHeaders.Clear();
                if (!string.IsNullOrEmpty(_apiKey))
                {
                    _httpClient.DefaultRequestHeaders.Add("Authorization", $"Bearer {_apiKey}");
                }

                var response = await _httpClient.PostAsync(_apiUrl, content, cancellationToken);
                var responseBody = await response.Content.ReadAsStringAsync(cancellationToken);
                result.StatusCode = (int)response.StatusCode;

                if (response.IsSuccessStatusCode)
                {
                    try
                    {
                        using var doc = JsonDocument.Parse(responseBody);
                        var root = doc.RootElement;
                        var answer = root.GetProperty("choices")[0]
                            .GetProperty("message")
                            .GetProperty("content")
                            .GetString();

                        if (!string.IsNullOrWhiteSpace(answer))
                        {
                            result.Content = answer;
                            result.Success = true;
                        }
                        else
                        {
                            result.Error = "AI 返回了空内容";
                        }

                        if (root.TryGetProperty("usage", out var usage) && usage.ValueKind == JsonValueKind.Object)
                        {
                            if (usage.TryGetProperty("prompt_tokens", out var promptTokens) &&
                                promptTokens.TryGetInt32(out var promptValue))
                                result.PromptTokens = promptValue;
                            if (usage.TryGetProperty("completion_tokens", out var completionTokens) &&
                                completionTokens.TryGetInt32(out var completionValue))
                                result.CompletionTokens = completionValue;
                        }
                    }
                    catch (Exception ex)
                    {
                        result.Error = "AI 响应格式异常: " + ex.Message;
                        Console.WriteLine($"DeepSeek 响应解析失败: {ex.Message}");
                    }

                    return result;
                }

                Console.WriteLine($"DeepSeek API 错误: {responseBody}");
                result.Error = $"DeepSeek HTTP {(int)response.StatusCode}: {Truncate(responseBody, 500)}";
                return result;
            }
            catch (OperationCanceledException)
            {
                result.Error = "DeepSeek 请求已取消或超时";
                return result;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"DeepSeek 请求失败: {ex.Message}");
                result.Error = "DeepSeek 请求失败: " + Truncate(ex.Message, 300);
                return result;
            }
        }

        private static string Truncate(string? value, int maxLength)
        {
            if (string.IsNullOrEmpty(value)) return string.Empty;
            return value.Length <= maxLength ? value : value.Substring(0, maxLength) + "…";
        }

        private string GetFallbackResponse(string userMessage)
        {
            var fallbacks = new[]
            {
                "嗯，我觉得你说得有道理！",
                "我同意，大家觉得呢？",
                "这个情况确实需要讨论一下。",
                "我有点不确定，大家怎么看？",
            };

            var idx = new Random().Next(0, fallbacks.Length);
            return fallbacks[idx];
        }
    }
}
