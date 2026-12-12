using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Services;

namespace MyPersonalWebsite.Controllers
{
    public class FeedbackController : Controller
    {
        private readonly DataSyncService _dataSync;

        public FeedbackController(DataSyncService dataSync)
        {
            _dataSync = dataSync;
        }

        // ============================================================
        // 上报接口（公开，供前端 JS 异常捕获 + 用户反馈按钮调用）
        // ============================================================
        [HttpPost]
        [IgnoreAntiforgeryToken]
        public async Task<IActionResult> Report([FromBody] FeedbackRequest? req)
        {
            try
            {
                var type = (req?.Type ?? "feedback").Trim();
                if (string.IsNullOrEmpty(type)) type = "feedback";
                if (type.Length > 20) type = type.Substring(0, 20);

                var message = (req?.Message ?? "").Trim();
                var source = (req?.Source ?? "").Trim();
                var stackTrace = (req?.StackTrace ?? "").Trim();

                // 空内容直接忽略（避免噪音）
                if (string.IsNullOrEmpty(message) && string.IsNullOrEmpty(stackTrace))
                {
                    return Json(new { success = false, message = "内容为空" });
                }

                // 长度限制，防止超长数据撑爆数据库
                if (message.Length > 2000) message = message.Substring(0, 2000);
                if (source.Length > 500) source = source.Substring(0, 500);
                if (stackTrace.Length > 4000) stackTrace = stackTrace.Substring(0, 4000);

                var userId = HttpContext.Session.GetInt32("UserId");
                var username = HttpContext.Session.GetString("Username") ?? "";

                var report = new FeedbackReport
                {
                    Type = type,
                    Message = message,
                    Source = source,
                    StackTrace = stackTrace,
                    UserAgent = (Request.Headers["User-Agent"].ToString() ?? "").Length > 500
                        ? Request.Headers["User-Agent"].ToString().Substring(0, 500)
                        : Request.Headers["User-Agent"].ToString() ?? "",
                    UserId = userId,
                    Username = username,
                    Status = "pending",
                    CreatedAt = DateTime.Now
                };

                await _dataSync.AddFeedbackReportAsync(report);

                return Json(new { success = true, id = report.Id });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 反馈上报失败: {ex.Message}");
                return Json(new { success = false, message = "上报失败" });
            }
        }

        // ============================================================
        // 管理页（统计 + 列表）
        // ============================================================
        [HttpGet]
        public async Task<IActionResult> Index()
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1) return RedirectToAction("Login", "Auth");

            var reports = await _dataSync.GetFeedbackReportsAsync();
            return View(reports);
        }

        // ============================================================
        // 更新状态（已解决 / 忽略）
        // ============================================================
        [HttpPost]
        public async Task<IActionResult> UpdateStatus(int id, string status, string? adminNote)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1) return Json(new { success = false, message = "权限不足" });

            try
            {
                var report = await _dataSync.GetFeedbackReportByIdAsync(id);
                if (report == null) return Json(new { success = false, message = "记录不存在" });

                report.Status = (status == "resolved" || status == "ignored") ? status : "pending";
                report.AdminNote = adminNote ?? "";
                if (report.Status != "pending") report.ResolvedAt = DateTime.Now;
                else report.ResolvedAt = null;

                await _dataSync.UpdateFeedbackReportAsync(report);
                return Json(new { success = true });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ex.Message });
            }
        }

        // ============================================================
        // 删除
        // ============================================================
        [HttpPost]
        public async Task<IActionResult> Delete(int id)
        {
            var isAdmin = HttpContext.Session.GetInt32("IsAdmin") ?? 0;
            if (isAdmin != 1) return Json(new { success = false, message = "权限不足" });

            try
            {
                await _dataSync.DeleteFeedbackReportAsync(id);
                return Json(new { success = true });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ex.Message });
            }
        }

        // ============================================================
        // 请求模型
        // ============================================================
        public class FeedbackRequest
        {
            public string? Type { get; set; }
            public string? Message { get; set; }
            public string? Source { get; set; }
            public string? StackTrace { get; set; }
        }
    }
}
