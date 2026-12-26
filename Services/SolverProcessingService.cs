using Microsoft.AspNetCore.SignalR;
using MyPersonalWebsite.Hubs;
using MyPersonalWebsite.Models;
using System.Text.RegularExpressions;

namespace MyPersonalWebsite.Services
{
    /// <summary>
    /// 智能拍题处理流水线：OCR → 清洗/分题 → 按全站设置逐题调用 AI → 汇总用量。
    /// 本服务不检查用户、不扣次数；权限、配额与使用记录统一由 SolverController 处理。
    /// </summary>
    public class SolverProcessingService
    {
        private readonly IOcrService _ocr;
        private readonly DeepSeekService _deepSeek;
        private readonly IHubContext<SolverHub> _hub;
        private readonly ILogger<SolverProcessingService> _logger;

        public SolverProcessingService(
            IOcrService ocr,
            DeepSeekService deepSeek,
            IHubContext<SolverHub> hub,
            ILogger<SolverProcessingService> logger)
        {
            _ocr = ocr;
            _deepSeek = deepSeek;
            _hub = hub;
            _logger = logger;
        }

        public async Task<SolverProcessResult> ProcessImageAsync(
            string imagePath,
            SolverSettings settings,
            string connectionId = "",
            CancellationToken cancellationToken = default)
        {
            var result = new SolverProcessResult();
            try
            {
                await SendProgress(connectionId, "🔍 正在识别图片中的文字...", 8);
                var rawOcrText = await _ocr.RecognizeAsync(imagePath);
                var ocrText = (rawOcrText ?? string.Empty).Replace("\r\n", "\n").Replace('\r', '\n').Trim();

                if (string.IsNullOrWhiteSpace(ocrText))
                {
                    result.ErrorMessage = "没有识别到题目文字，请换一张清晰、光线充足的图片。";
                    await SendProgress(connectionId, "❌ 未识别到文字", 0);
                    return result;
                }

                result.OcrSucceeded = true;
                // 防止异常大的 OCR 文本拖慢分题及写入记录；题面仍会按 MaxQuestionChars 再限制。
                if (ocrText.Length > 30000)
                {
                    ocrText = ocrText.Substring(0, 30000);
                    result.OcrTextWasTruncated = true;
                }
                result.OcrText = ocrText;
                await SendProgress(connectionId, "✅ 文字识别完成，正在整理题目...", 30);

                var detected = SplitIntoProblems(ocrText);
                result.DetectedCount = detected.Count;
                if (detected.Count == 0)
                {
                    result.ErrorMessage = "未识别到完整题目，请确认图片清晰且包含完整题干。";
                    await SendProgress(connectionId, "⚠️ 未识别到完整题目", 0);
                    return result;
                }

                var maxQuestions = Math.Max(1, settings.MaxQuestionsPerRequest);
                var selected = detected.Take(maxQuestions).ToList();
                var systemPrompt = SolverSettingsRules.BuildSystemPrompt(settings);
                var maxChars = Math.Max(200, settings.MaxQuestionChars);
                var total = selected.Count;

                for (var i = 0; i < total; i++)
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    var original = selected[i].Trim();
                    var truncated = original.Length > maxChars;
                    var question = truncated
                        ? original.Substring(0, maxChars) + "\n（题目过长，以上为按长度限制保留的内容）"
                        : original;
                    var percent = 40 + (int)((i + 1) / (float)Math.Max(1, total) * 45);
                    await SendProgress(connectionId, $"🤖 正在解答第 {i + 1}/{total} 题...", percent);

                    var problem = new DetectedProblem
                    {
                        Id = Guid.NewGuid().ToString("N"),
                        ShortText = GetPreview(question, 120),
                        FullText = question
                    };

                    try
                    {
                        var ai = await _deepSeek.GetAIResponseResultAsync(
                            SolverSettingsRules.BuildQuestionPrompt(question),
                            systemPrompt,
                            settings.MaxTokensPerQuestion,
                            0.25,
                            cancellationToken);
                        result.PromptTokens += ai.PromptTokens;
                        result.CompletionTokens += ai.CompletionTokens;

                        if (ai.Success && !string.IsNullOrWhiteSpace(ai.Content))
                        {
                            problem.AiAnswer = ai.Content.Trim();
                            problem.Steps = ParseSteps(problem.AiAnswer);
                        }
                        else
                        {
                            var reason = ai.Error ?? "AI 返回了空内容";
                            result.Errors.Add($"第 {i + 1} 题：{reason}");
                            problem.ErrorMessage = "这道题暂时没有解答成功，请稍后重试。";
                            _logger.LogWarning("Solver AI failed for question {Index}/{Total}: {Reason}", i + 1, total, reason);
                        }
                    }
                    catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                    {
                        throw;
                    }
                    catch (Exception ex)
                    {
                        result.Errors.Add($"第 {i + 1} 题：{ex.Message}");
                        problem.ErrorMessage = "这道题暂时没有解答成功，请稍后重试。";
                        _logger.LogWarning(ex, "Solver AI exception for question {Index}/{Total}", i + 1, total);
                    }

                    result.Problems.Add(problem);
                }

                if (result.HasSuccessfulAnswer)
                    await SendProgress(connectionId, "✅ 解答完成！", 100);
                else
                {
                    result.ErrorMessage = "AI 暂时无法完成解答，本次不扣除次数，请稍后重试。";
                    await SendProgress(connectionId, "❌ 解答未完成", 0);
                }
                return result;
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                result.ErrorMessage = "请求已取消。";
                _logger.LogInformation("Solver request cancelled after OCR={Ocr}, processed={Count}", result.OcrSucceeded, result.Problems.Count);
                return result;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Solver processing failed");
                result.ErrorMessage = "题目处理暂时不可用，本次不扣除次数，请稍后重试。";
                await SendProgress(connectionId, "❌ 处理失败，请稍后重试", 0);
                return result;
            }
        }

        private async Task SendProgress(string connectionId, string message, int percent)
        {
            if (!string.IsNullOrEmpty(connectionId))
            {
                try
                {
                    await _hub.Clients.Client(connectionId).SendAsync("SolverProgress", $"{message} ({percent}%)");
                }
                catch (Exception ex)
                {
                    _logger.LogDebug(ex, "Solver progress push failed");
                }
            }
        }

        /// <summary>
        /// 优先按行首题号分题；不会把单道长题按句号强行拆成多题。
        /// </summary>
        internal static List<string> SplitIntoProblems(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return new List<string>();
            var normalized = text.Replace("\r\n", "\n").Replace('\r', '\n').Trim();

            var patterns = new[]
            {
                @"(?m)^[ \t]*(?:\d{1,2}[ \t]*[\.、．\)）](?!\d)|第[ \t]*\d{1,2}[ \t]*题[ \t]*[：:、\.]?)",
                @"(?m)^[ \t]*[（(][ \t]*\d{1,2}[ \t]*[）)]",
                @"(?m)^[ \t]*[一二三四五六七八九十]{1,3}[ \t]*[、\.．]",
                @"(?m)^[ \t]*[A-Z][ \t]*[\.、．\)）][ \t]+"
            };

            foreach (var pattern in patterns)
            {
                var matches = Regex.Matches(normalized, pattern);
                if (matches.Count < 2) continue;
                var chunks = new List<string>();
                for (var i = 0; i < matches.Count; i++)
                {
                    var start = matches[i].Index;
                    var end = i + 1 < matches.Count ? matches[i + 1].Index : normalized.Length;
                    var part = normalized.Substring(start, end - start).Trim();
                    if (part.Length > 3) chunks.Add(part);
                }
                if (chunks.Count >= 2)
                {
                    // 题号按顺序出现时最可靠；试卷选择题中偶然出现少量字母选项也不会误用，因为数字题号优先。
                    return chunks;
                }
            }

            var paragraphs = Regex.Split(normalized, @"\n[ \t]*\n+")
                .Select(s => s.Trim())
                .Where(s => s.Length > 3)
                .ToList();
            if (paragraphs.Count > 1) return paragraphs;
            return new List<string> { normalized };
        }

        private static string GetPreview(string text, int maxLen = 100)
        {
            if (string.IsNullOrWhiteSpace(text)) return string.Empty;
            var compact = Regex.Replace(text, @"\s+", " ").Trim();
            return compact.Length <= maxLen ? compact : compact.Substring(0, maxLen) + "…";
        }

        internal static List<ProblemStep> ParseSteps(string answer)
        {
            var steps = new List<ProblemStep>();
            if (string.IsNullOrWhiteSpace(answer)) return steps;

            var lines = answer.Replace("\r\n", "\n").Split('\n');
            var hasNumberedSteps = lines.Any(line => Regex.IsMatch(line.Trim(), @"^步骤\s*\d+\s*[：:\.、\s]"));

            foreach (var rawLine in lines)
            {
                var trimmed = rawLine.Trim();
                if (string.IsNullOrWhiteSpace(trimmed)) continue;
                var match = Regex.Match(trimmed, @"^步骤\s*(\d+)\s*[：:\.、]?\s*(.*)$");
                if (match.Success && int.TryParse(match.Groups[1].Value, out var number))
                {
                    steps.Add(new ProblemStep { Index = number, Content = match.Groups[2].Value.Trim() });
                }
                else if (hasNumberedSteps && steps.Count > 0)
                {
                    steps[^1].Content = string.IsNullOrWhiteSpace(steps[^1].Content)
                        ? trimmed
                        : steps[^1].Content + "\n" + trimmed;
                }
                else
                {
                    steps.Add(new ProblemStep { Index = steps.Count + 1, Content = trimmed });
                }
            }
            return steps;
        }
    }
}
