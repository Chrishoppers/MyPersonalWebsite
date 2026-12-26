using Microsoft.AspNetCore.Mvc;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Services;
using System.Diagnostics;
using System.Text.Json;

namespace MyPersonalWebsite.Controllers
{
    public class SolverController : Controller
    {
        private readonly DeepSeekService _deepSeek;
        private readonly SolverProcessingService _solverProcessing;
        private readonly SolverManagementService _management;
        private readonly SolverQuotaGate _quotaGate;
        private readonly ILogger<SolverController> _logger;

        public SolverController(
            DeepSeekService deepSeek,
            SolverProcessingService solverProcessing,
            SolverManagementService management,
            SolverQuotaGate quotaGate,
            ILogger<SolverController> logger)
        {
            _deepSeek = deepSeek;
            _solverProcessing = solverProcessing;
            _management = management;
            _quotaGate = quotaGate;
            _logger = logger;
        }

        private int? CurrentUserId => HttpContext.Session.GetInt32("UserId");
        private string CurrentUsername => HttpContext.Session.GetString("Username") ?? "用户";

        [HttpGet]
        public async Task<IActionResult> Index()
        {
            var userId = CurrentUserId;
            if (!userId.HasValue) return RedirectToAction("Login", "Auth");

            var vm = new SolverPageViewModel
            {
                Username = CurrentUsername,
                IsAdmin = (HttpContext.Session.GetInt32("IsAdmin") ?? 0) == 1
            };
            try
            {
                vm.Access = await _management.GetAccessSnapshotAsync(userId.Value);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "加载智能拍题设置失败");
                vm.LoadError = "暂时无法加载拍题设置，请稍后刷新重试。";
            }
            ViewBag.Username = vm.Username;
            return View(vm);
        }

        // Health endpoint for quick deployment checks. Returns 200 OK with a simple text body.
        [HttpGet("/Solver/health")]
        public IActionResult Health() => Content("solver ok");

        [HttpGet]
        public async Task<IActionResult> Status()
        {
            var userId = CurrentUserId;
            if (!userId.HasValue) return UnauthorizedJson();
            try
            {
                var snapshot = await _management.GetAccessSnapshotAsync(userId.Value);
                return Json(new
                {
                    success = true,
                    quota = SolverManagementService.ToQuotaDto(snapshot),
                    message = snapshot.GetDenialMessage()
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "读取拍题额度失败");
                return JsonStatus(503, new { success = false, code = "unavailable", message = "暂时无法读取拍题额度，请稍后重试。" });
            }
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Upload([FromForm] IFormFile? file, [FromForm] string? connectionId)
        {
            var userId = CurrentUserId;
            if (!userId.HasValue) return UnauthorizedJson();

            SolverAccessSnapshot access;
            try
            {
                access = await _management.GetAccessSnapshotAsync(userId.Value);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "拍题前读取设置失败");
                return JsonStatus(503, new { success = false, code = "unavailable", message = "拍题服务暂时不可用，请稍后重试。" });
            }

            if (!access.CanUse)
                return DeniedResult(access);

            if (file == null || file.Length <= 0)
                return JsonStatus(400, new { success = false, code = "file", message = "请选择要识别的题目图片。" });

            var maxBytes = (long)Math.Max(1, access.Settings.MaxImageSizeMb) * 1024 * 1024;
            if (file.Length > maxBytes)
                return JsonStatus(413, new { success = false, code = "too_large", message = $"图片大小不能超过 {access.Settings.MaxImageSizeMb}MB。" });

            string extension;
            try
            {
                var header = new byte[12];
                await using (var probe = file.OpenReadStream())
                {
                    var read = await probe.ReadAsync(header.AsMemory(0, header.Length), HttpContext.RequestAborted);
                    if (read < header.Length) Array.Resize(ref header, read);
                }
                var detectedExtension = DetectImageExtension(header);
                if (detectedExtension == null)
                    return JsonStatus(400, new { success = false, code = "file_type", message = "仅支持 JPG、PNG、GIF、WebP 图片。" });
                extension = detectedExtension;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "读取上传图片失败");
                return JsonStatus(400, new { success = false, code = "file", message = "无法读取图片，请重新选择文件。" });
            }

            var tempDir = Path.Combine(Path.GetTempPath(), "mypersonal_solver");
            var tempPath = Path.Combine(tempDir, Guid.NewGuid().ToString("N") + extension);
            var sourceName = Path.GetFileName(file.FileName ?? string.Empty);
            if (sourceName.Length > 120) sourceName = sourceName.Substring(0, 120);
            if (string.IsNullOrWhiteSpace(sourceName)) sourceName = "图片上传";

            try
            {
                Directory.CreateDirectory(tempDir);
                var totalBytes = 0L;
                await using (var input = file.OpenReadStream())
                await using (var output = System.IO.File.Create(tempPath))
                {
                    var buffer = new byte[81920];
                    while (true)
                    {
                        var count = await input.ReadAsync(buffer.AsMemory(0, buffer.Length), HttpContext.RequestAborted);
                        if (count <= 0) break;
                        totalBytes += count;
                        if (totalBytes > maxBytes)
                            return JsonStatus(413, new { success = false, code = "too_large", message = $"图片大小不能超过 {access.Settings.MaxImageSizeMb}MB。" });
                        await output.WriteAsync(buffer.AsMemory(0, count), HttpContext.RequestAborted);
                    }
                }
                if (totalBytes <= 0)
                    return JsonStatus(400, new { success = false, code = "file", message = "图片文件为空，请重新选择。" });

                using var lease = await _quotaGate.AcquireAsync(userId.Value, HttpContext.RequestAborted);

                // 真正处理前在用户级互斥锁内再次读取，避免并发请求同时通过“剩余 1 次”的检查。
                try
                {
                    access = await _management.GetAccessSnapshotAsync(userId.Value);
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "拍题处理前读取设置失败");
                    return JsonStatus(503, new { success = false, code = "unavailable", message = "拍题服务暂时不可用，本次不扣除次数。" });
                }
                if (!access.CanUse) return DeniedResult(access);
                var settings = access.Settings;
                if (totalBytes > (long)settings.MaxImageSizeMb * 1024 * 1024)
                    return JsonStatus(413, new { success = false, code = "too_large", message = $"图片大小不能超过 {settings.MaxImageSizeMb}MB。" });

                var stopwatch = Stopwatch.StartNew();
                var startedAt = DateTime.Now;
                SolverProcessResult processed;
                try
                {
                    processed = await _solverProcessing.ProcessImageAsync(
                        tempPath, settings, connectionId ?? string.Empty, HttpContext.RequestAborted);
                }
                catch (OperationCanceledException) when (HttpContext.RequestAborted.IsCancellationRequested)
                {
                    _logger.LogInformation("用户 {UserId} 取消拍题请求", userId.Value);
                    return JsonStatus(499, new { success = false, code = "cancelled", message = "请求已取消，本次未扣除次数。" });
                }
                stopwatch.Stop();

                var solved = processed.SuccessCount;
                var processedCount = processed.Problems.Count;
                var hasSuccess = solved > 0;
                var status = !hasSuccess ? "failed" : solved < processedCount ? "partial" : "success";
                var record = new SolverUsageRecord
                {
                    UserId = userId.Value,
                    Username = CurrentUsername,
                    RequestType = "upload",
                    Source = sourceName,
                    ImageSizeBytes = totalBytes,
                    DetectedCount = processed.DetectedCount,
                    QuestionCount = processedCount,
                    SuccessCount = solved,
                    Status = status,
                    QuotaConsumed = hasSuccess,
                    PromptTokens = processed.PromptTokens,
                    CompletionTokens = processed.CompletionTokens,
                    DurationMs = stopwatch.ElapsedMilliseconds,
                    OcrText = processed.OcrText,
                    ProblemsJson = hasSuccess
                        ? JsonSerializer.Serialize(processed.Problems.Select(p => new
                        {
                            id = p.Id, shortText = p.ShortText, fullText = p.FullText,
                            aiAnswer = p.AiAnswer, errorMessage = p.ErrorMessage
                        }))
                        : "[]",
                    ErrorMessage = processed.Errors.Count > 0
                        ? string.Join("\n", processed.Errors)
                        : processed.ErrorMessage,
                    CreatedAt = startedAt
                };
                var saved = await TrySaveRecordAsync(record);

                var dto = SolverManagementService.ToQuotaDto(access);
                if (hasSuccess)
                {
                    // 回读数据库里的今日已用，返回给页面刷新剩余次数。
                    try
                    {
                        if (saved)
                        {
                            var latest = await _management.GetAccessSnapshotAsync(userId.Value);
                            dto = SolverManagementService.ToQuotaDto(latest);
                        }
                        else
                        {
                            dto.UsedToday += 1;
                            if (!dto.Unlimited) dto.Remaining = Math.Max(0, dto.Remaining - 1);
                            dto.CanUse = dto.Enabled && !dto.Blocked && (dto.Unlimited || dto.Remaining > 0);
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "拍题完成后刷新额度失败");
                    }
                }

                if (!hasSuccess)
                {
                    var failureMessage = string.IsNullOrWhiteSpace(processed.ErrorMessage)
                        ? "未能完成解答，本次不扣除次数，请稍后重试。"
                        : processed.ErrorMessage;
                    if (record.ErrorMessage.Contains("API Key", StringComparison.OrdinalIgnoreCase) ||
                        record.ErrorMessage.Contains("unauthorized", StringComparison.OrdinalIgnoreCase))
                    {
                        // 面向用户不暴露密钥/上游鉴权细节。
                        failureMessage = "AI 解答服务暂时不可用，本次不扣除次数，请稍后重试。";
                    }
                    return Json(new
                    {
                        success = false,
                        code = "solve_failed",
                        message = failureMessage + (saved ? string.Empty : "（使用记录暂时未能保存）"),
                        detectedCount = processed.DetectedCount,
                        processedCount,
                        quota = dto,
                        recordSaved = saved
                    });
                }

                var notices = new List<string>();
                if (processed.DetectedCount > processedCount)
                    notices.Add($"共识别到 {processed.DetectedCount} 道题，本次按上限解答 {processedCount} 道");
                if (solved < processedCount)
                    notices.Add($"{processedCount} 道题中有 {solved} 道解答成功，仍有题目未解答");
                if (processed.OcrTextWasTruncated)
                    notices.Add("图片文字过多，仅处理了前一部分");
                if (!saved)
                    notices.Add("解答已返回，但使用记录暂时保存失败，请联系管理员");

                return Json(new
                {
                    success = true,
                    message = notices.Count == 0 ? "解答完成" : string.Join("；", notices) + "。",
                    problems = processed.Problems.Select(p => new
                    {
                        id = p.Id,
                        shortText = p.ShortText,
                        fullText = p.FullText,
                        aiAnswer = p.AiAnswer ?? string.Empty,
                        errorMessage = p.ErrorMessage,
                        isSolved = p.IsSolved,
                        steps = p.Steps.Select(s => new { index = s.Index, content = s.Content })
                    }),
                    detectedCount = processed.DetectedCount,
                    processedCount,
                    successCount = solved,
                    quota = dto,
                    recordSaved = saved
                });
            }
            catch (OperationCanceledException) when (HttpContext.RequestAborted.IsCancellationRequested)
            {
                return JsonStatus(499, new { success = false, code = "cancelled", message = "请求已取消，本次未扣除次数。" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "智能拍题上传处理失败");
                return JsonStatus(500, new { success = false, code = "error", message = "处理失败，本次未扣除次数，请稍后重试。" });
            }
            finally
            {
                try { if (System.IO.File.Exists(tempPath)) System.IO.File.Delete(tempPath); }
                catch (Exception ex) { _logger.LogWarning(ex, "清理拍题临时文件失败"); }
            }
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> Ask(string? question)
        {
            var userId = CurrentUserId;
            if (!userId.HasValue) return UnauthorizedJson();
            question = (question ?? string.Empty).Trim();
            if (question.Length == 0)
                return JsonStatus(400, new { success = false, message = "问题不能为空" });
            if (question.Length < 2)
                return JsonStatus(400, new { success = false, message = "请输入完整的问题" });

            // 快速预检，避免明显无权限时还去争抢互斥锁；最终以锁内检查为准。
            try
            {
                var pre = await _management.GetAccessSnapshotAsync(userId.Value);
                if (!pre.CanUse) return DeniedResult(pre);
                if (question.Length > pre.Settings.MaxQuestionChars)
                    return JsonStatus(400, new { success = false, message = $"题目文字不能超过 {pre.Settings.MaxQuestionChars} 个字符。" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "文字拍题预检失败");
                return JsonStatus(503, new { success = false, message = "拍题服务暂时不可用，请稍后重试。" });
            }

            try
            {
                using var lease = await _quotaGate.AcquireAsync(userId.Value, HttpContext.RequestAborted);
                var access = await _management.GetAccessSnapshotAsync(userId.Value);
                if (!access.CanUse) return DeniedResult(access);
                var settings = access.Settings;
                if (question.Length > settings.MaxQuestionChars)
                    return JsonStatus(400, new { success = false, message = $"题目文字不能超过 {settings.MaxQuestionChars} 个字符。" });

                var sw = Stopwatch.StartNew();
                var createdAt = DateTime.Now;
                AiResponseResult ai;
                try
                {
                    ai = await _deepSeek.GetAIResponseResultAsync(
                        SolverSettingsRules.BuildQuestionPrompt(question),
                        SolverSettingsRules.BuildSystemPrompt(settings),
                        settings.MaxTokensPerQuestion, 0.25, HttpContext.RequestAborted);
                }
                catch (OperationCanceledException) when (HttpContext.RequestAborted.IsCancellationRequested)
                {
                    return JsonStatus(499, new { success = false, message = "请求已取消，本次未扣除次数。" });
                }
                sw.Stop();
                var answer = ai.Success ? (ai.Content ?? string.Empty).Trim() : string.Empty;
                var solved = answer.Length > 0;
                var steps = solved ? SolverProcessingService.ParseSteps(answer) : new List<ProblemStep>();
                var record = new SolverUsageRecord
                {
                    UserId = userId.Value,
                    Username = CurrentUsername,
                    RequestType = "ask",
                    Source = "文字提问",
                    DetectedCount = 1,
                    QuestionCount = 1,
                    SuccessCount = solved ? 1 : 0,
                    Status = solved ? "success" : "failed",
                    QuotaConsumed = solved,
                    PromptTokens = ai.PromptTokens,
                    CompletionTokens = ai.CompletionTokens,
                    DurationMs = sw.ElapsedMilliseconds,
                    ProblemsJson = solved ? JsonSerializer.Serialize(new
                    {
                        question,
                        answer,
                        steps = steps.Select(s => new { index = s.Index, content = s.Content })
                    }) : "[]",
                    ErrorMessage = solved ? string.Empty : (ai.Error ?? "AI 返回了空内容"),
                    CreatedAt = createdAt
                };
                var saved = await TrySaveRecordAsync(record);
                var dto = await QuotaAfterAttemptAsync(userId.Value, access, solved && saved);

                if (!solved)
                {
                    return JsonStatus(502, new
                    {
                        success = false,
                        message = "AI 暂时无法完成解答，本次不扣除次数，请稍后重试。",
                        quota = dto,
                        recordSaved = saved
                    });
                }
                return Json(new
                {
                    success = true,
                    answer,
                    steps = steps.Select(s => new { index = s.Index, content = s.Content }),
                    quota = dto,
                    recordSaved = saved,
                    message = saved ? string.Empty : "解答已返回，但使用记录暂时保存失败，请联系管理员。"
                });
            }
            catch (OperationCanceledException) when (HttpContext.RequestAborted.IsCancellationRequested)
            {
                return JsonStatus(499, new { success = false, message = "请求已取消，本次未扣除次数。" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "文字拍题失败");
                return JsonStatus(500, new { success = false, message = "解答暂时不可用，请稍后重试。" });
            }
        }

        [HttpPost]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> ExplainStep(string? question, int stepIndex)
        {
            var userId = CurrentUserId;
            if (!userId.HasValue) return UnauthorizedJson();
            question = (question ?? string.Empty).Trim();
            if (question.Length < 2) return JsonStatus(400, new { success = false, message = "缺少题目内容" });
            if (stepIndex < 1 || stepIndex > 30) return JsonStatus(400, new { success = false, message = "步骤序号无效" });

            try
            {
                using var lease = await _quotaGate.AcquireAsync(userId.Value, HttpContext.RequestAborted);
                var access = await _management.GetAccessSnapshotAsync(userId.Value);
                if (!access.CanUse) return DeniedResult(access);
                var settings = access.Settings;
                if (question.Length > settings.MaxQuestionChars)
                    return JsonStatus(400, new { success = false, message = $"题目文字不能超过 {settings.MaxQuestionChars} 个字符。" });

                var sw = Stopwatch.StartNew();
                var createdAt = DateTime.Now;
                AiResponseResult ai;
                try
                {
                    ai = await _deepSeek.GetAIResponseResultAsync(
                        SolverSettingsRules.BuildExplainPrompt(question, stepIndex),
                        SolverSettingsRules.BuildSystemPrompt(settings),
                        settings.MaxTokensPerQuestion, 0.35, HttpContext.RequestAborted);
                }
                catch (OperationCanceledException) when (HttpContext.RequestAborted.IsCancellationRequested)
                {
                    return JsonStatus(499, new { success = false, message = "请求已取消，本次未扣除次数。" });
                }
                sw.Stop();
                var explanation = ai.Success ? (ai.Content ?? string.Empty).Trim() : string.Empty;
                var solved = explanation.Length > 0;
                var record = new SolverUsageRecord
                {
                    UserId = userId.Value,
                    Username = CurrentUsername,
                    RequestType = "explain",
                    Source = $"步骤 {stepIndex}",
                    DetectedCount = 1,
                    QuestionCount = 1,
                    SuccessCount = solved ? 1 : 0,
                    Status = solved ? "success" : "failed",
                    QuotaConsumed = solved,
                    PromptTokens = ai.PromptTokens,
                    CompletionTokens = ai.CompletionTokens,
                    DurationMs = sw.ElapsedMilliseconds,
                    ProblemsJson = solved ? JsonSerializer.Serialize(new { question, stepIndex, explanation }) : "[]",
                    ErrorMessage = solved ? string.Empty : (ai.Error ?? "AI 返回了空内容"),
                    CreatedAt = createdAt
                };
                var saved = await TrySaveRecordAsync(record);
                var dto = await QuotaAfterAttemptAsync(userId.Value, access, solved && saved);

                if (!solved)
                {
                    return JsonStatus(502, new
                    {
                        success = false,
                        message = "AI 暂时无法讲解这一步，本次不扣除次数，请稍后重试。",
                        quota = dto,
                        recordSaved = saved
                    });
                }
                return Json(new
                {
                    success = true,
                    explanation,
                    quota = dto,
                    recordSaved = saved,
                    message = saved ? string.Empty : "讲解已返回，但使用记录暂时保存失败，请联系管理员。"
                });
            }
            catch (OperationCanceledException) when (HttpContext.RequestAborted.IsCancellationRequested)
            {
                return JsonStatus(499, new { success = false, message = "请求已取消，本次未扣除次数。" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "步骤讲解失败");
                return JsonStatus(500, new { success = false, message = "讲解暂时不可用，请稍后重试。" });
            }
        }

        // ============================================================
        // 辅助方法
        // ============================================================

        private async Task<SolverQuotaDto> QuotaAfterAttemptAsync(int userId, SolverAccessSnapshot usedAccess, bool newlyCharged)
        {
            try
            {
                if (newlyCharged)
                    return SolverManagementService.ToQuotaDto(await _management.GetAccessSnapshotAsync(userId));
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "刷新拍题额度失败");
            }
            var dto = SolverManagementService.ToQuotaDto(usedAccess);
            if (newlyCharged)
            {
                dto.UsedToday += 1;
                if (!dto.Unlimited) dto.Remaining = Math.Max(0, dto.Remaining - 1);
                dto.CanUse = dto.Enabled && !dto.Blocked && (dto.Unlimited || dto.Remaining > 0);
            }
            return dto;
        }

        private async Task<bool> TrySaveRecordAsync(SolverUsageRecord record)
        {
            try
            {
                await _management.AddUsageRecordAsync(record);
                return true;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "保存拍题使用记录失败，用户 {UserId}，类型 {Type}", record.UserId, record.RequestType);
                return false;
            }
        }

        private static IActionResult DeniedResult(SolverAccessSnapshot access)
        {
            var status = !access.IsEnabled ? 503 : access.IsBlockedByPolicy ? 403 : 429;
            return JsonStatus(status, new
            {
                success = false,
                code = !access.IsEnabled ? "disabled" : access.IsBlockedByPolicy ? "blocked" : "quota_exhausted",
                message = access.GetDenialMessage() ?? "当前暂时无法使用智能拍题。",
                quota = SolverManagementService.ToQuotaDto(access)
            });
        }

        private IActionResult UnauthorizedJson() => JsonStatus(401, new
        {
            success = false,
            code = "unauthorized",
            message = "登录已失效，请重新登录后再使用智能拍题。"
        });

        private static IActionResult JsonStatus(int status, object payload) => new JsonResult(payload) { StatusCode = status };

        internal static string? DetectImageExtension(ReadOnlySpan<byte> header)
        {
            if (header.Length >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF) return ".jpg";
            if (header.Length >= 8 && header[0] == 0x89 && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47 &&
                header[4] == 0x0D && header[5] == 0x0A && header[6] == 0x1A && header[7] == 0x0A) return ".png";
            if (header.Length >= 6 && header[0] == (byte)'G' && header[1] == (byte)'I' && header[2] == (byte)'F' &&
                header[3] == (byte)'8' && (header[4] == (byte)'7' || header[4] == (byte)'9') && header[5] == (byte)'a') return ".gif";
            if (header.Length >= 12 && header[0] == (byte)'R' && header[1] == (byte)'I' && header[2] == (byte)'F' && header[3] == (byte)'F' &&
                header[8] == (byte)'W' && header[9] == (byte)'E' && header[10] == (byte)'B' && header[11] == (byte)'P') return ".webp";
            return null;
        }
    }
}
