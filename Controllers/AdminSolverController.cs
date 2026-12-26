using Microsoft.AspNetCore.Mvc;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Services;

namespace MyPersonalWebsite.Controllers
{
    [Route("Admin/Solver")]
    public class AdminSolverController : Controller
    {
        private readonly SolverManagementService _management;
        private readonly ILogger<AdminSolverController> _logger;

        public AdminSolverController(SolverManagementService management, ILogger<AdminSolverController> logger)
        {
            _management = management;
            _logger = logger;
        }

        private bool IsAdmin => (HttpContext.Session.GetInt32("IsAdmin") ?? 0) == 1;
        private IActionResult AdminDenied() => JsonStatus(401, new { success = false, code = "unauthorized", message = "管理员登录已失效，请重新登录。" });
        private static IActionResult JsonStatus(int status, object payload) => new JsonResult(payload) { StatusCode = status };

        [HttpGet("")]
        public IActionResult Index()
        {
            if (!IsAdmin) return Redirect("/Auth/Login?returnUrl=/Admin/Solver");
            ViewBag.AdminName = HttpContext.Session.GetString("Username") ?? "管理员";
            return View("~/Views/Admin/Solver.cshtml");
        }

        [HttpGet("Data")]
        public async Task<IActionResult> Data()
        {
            if (!IsAdmin) return AdminDenied();
            try
            {
                var data = await _management.GetDashboardAsync();
                return Json(new { success = true, data });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "加载智能拍题管理数据失败");
                return JsonStatus(503, new { success = false, code = "unavailable", message = "无法读取智能拍题数据：" + (IsDevelopmentLike() ? ex.Message : "请检查存储配置后重试。") });
            }
        }

        [HttpPost("Settings")]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> SaveSettings([FromBody] SolverSettings? input)
        {
            if (!IsAdmin) return AdminDenied();
            if (input == null) return JsonStatus(400, new { success = false, message = "缺少要保存的设置内容。" });
            try
            {
                var saved = await _management.SaveSettingsAsync(input, HttpContext.Session.GetString("Username") ?? "管理员");
                return Json(new { success = true, message = "设置已保存并立即生效。", settings = saved });
            }
            catch (SolverValidationException ex)
            {
                return JsonStatus(400, new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "保存智能拍题设置失败");
                return JsonStatus(503, new { success = false, message = "保存失败，请稍后重试；如果持续失败请检查云端存储。" });
            }
        }

        [HttpPost("Policy")]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> SavePolicy([FromBody] SolverSavePolicyRequest? request)
        {
            if (!IsAdmin) return AdminDenied();
            if (request == null || request.UserId <= 0)
                return JsonStatus(400, new { success = false, message = "用户参数无效。" });
            try
            {
                await _management.SaveUserPolicyAsync(
                    request.UserId,
                    request.DailyLimitOverride,
                    request.IsBlocked,
                    request.Note,
                    HttpContext.Session.GetString("Username") ?? "管理员");
                return Json(new { success = true, message = request.DailyLimitOverride == null && !request.IsBlocked && string.IsNullOrWhiteSpace(request.Note) ? "已清除该用户的专属策略，恢复跟随全站设置。" : "该用户的专属策略已保存。" });
            }
            catch (SolverValidationException ex)
            {
                return JsonStatus(400, new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "保存智能拍题用户策略失败，用户 {UserId}", request.UserId);
                return JsonStatus(503, new { success = false, message = "保存失败，请稍后重试。" });
            }
        }

        [HttpGet("Record/{id:int}")]
        public async Task<IActionResult> Record(int id)
        {
            if (!IsAdmin) return AdminDenied();
            try
            {
                var record = await _management.GetRecordAsync(id);
                if (record == null) return JsonStatus(404, new { success = false, message = "使用记录不存在或已被删除。" });
                return Json(new { success = true, record });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "读取智能拍题使用记录失败，Id={Id}", id);
                return JsonStatus(503, new { success = false, message = "读取记录失败，请稍后重试。" });
            }
        }

        [HttpPost("DeleteRecord")]
        [ValidateAntiForgeryToken]
        public async Task<IActionResult> DeleteRecord([FromBody] SolverIdRequest? request)
        {
            if (!IsAdmin) return AdminDenied();
            if (request == null || request.Id <= 0)
                return JsonStatus(400, new { success = false, message = "记录参数无效。" });
            try
            {
                await _management.DeleteRecordAsync(request.Id);
                return Json(new { success = true, message = "使用记录已删除。" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "删除智能拍题使用记录失败，Id={Id}", request.Id);
                return JsonStatus(503, new { success = false, message = "删除失败，请稍后重试。" });
            }
        }

        private bool IsDevelopmentLike()
        {
            try
            {
                var env = HttpContext.RequestServices.GetService<IWebHostEnvironment>();
                return env?.IsDevelopment() == true;
            }
            catch { return false; }
        }
    }
}
