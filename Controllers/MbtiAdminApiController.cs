using System.Text;
using Microsoft.AspNetCore.Mvc;
using MyPersonalWebsite.Services.Mbti;

namespace MyPersonalWebsite.Controllers
{
    [Route("api/mbti/admin")]
    [ApiController]
    public class MbtiAdminApiController : ControllerBase
    {
        private readonly MbtiAdminService _admin;

        public MbtiAdminApiController(MbtiAdminService admin)
        {
            _admin = admin;
        }

        private bool IsAdmin => (HttpContext.Session.GetInt32("IsAdmin") ?? 0) == 1;
        private string AdminName => HttpContext.Session.GetString("Username") ?? "admin";

        private IActionResult? Deny()
        {
            if (IsAdmin) return null;
            return StatusCode(403, new { success = false, code = "forbidden", message = "仅管理员可访问" });
        }

        [HttpGet("dashboard")]
        public async Task<IActionResult> Dashboard()
        {
            var deny = Deny(); if (deny != null) return deny;
            return Ok(await _admin.GetDashboardAsync());
        }

        [HttpGet("sessions")]
        public async Task<IActionResult> Sessions(string? search = null, string? mode = null, string? status = null, int page = 1, int pageSize = 20, int? userId = null)
        {
            var deny = Deny(); if (deny != null) return deny;
            return Ok(await _admin.GetSessionsAsync(search, mode, status, page, pageSize, userId));
        }

        [HttpGet("session/{publicId}")]
        public async Task<IActionResult> Session(string publicId)
        {
            var deny = Deny(); if (deny != null) return deny;
            var result = await _admin.GetSessionDetailAsync(publicId);
            return Ok(result);
        }

        [HttpPost("settings")]
        public async Task<IActionResult> Settings([FromBody] MbtiAdminSettingsRequest? req)
        {
            var deny = Deny(); if (deny != null) return deny;
            if (req == null) return Ok(new { success = false, message = "请求内容为空" });
            return Ok(await _admin.UpdateSettingsAsync(req, AdminName));
        }

        public sealed class QuotaRequest
        {
            public int UserId { get; set; }
            public int? WeeklyLimit { get; set; }
            public string? Note { get; set; }
        }

        [HttpPost("quota")]
        public async Task<IActionResult> Quota([FromBody] QuotaRequest? req)
        {
            var deny = Deny(); if (deny != null) return deny;
            if (req == null) return Ok(new { success = false, message = "请求内容为空" });
            return Ok(await _admin.SetUserQuotaAsync(req.UserId, req.WeeklyLimit, req.Note, AdminName));
        }

        public sealed class QuotaResetRequest
        {
            public int UserId { get; set; }
        }

        [HttpPost("quota/reset")]
        public async Task<IActionResult> QuotaReset([FromBody] QuotaResetRequest? req)
        {
            var deny = Deny(); if (deny != null) return deny;
            if (req == null) return Ok(new { success = false, message = "请求内容为空" });
            return Ok(await _admin.ResetUserQuotaAsync(req.UserId, AdminName));
        }

        public sealed class NoteRequest
        {
            public string? AdminNote { get; set; }
        }

        [HttpPost("session/{publicId}/note")]
        public async Task<IActionResult> SessionNote(string publicId, [FromBody] NoteRequest? req)
        {
            var deny = Deny(); if (deny != null) return deny;
            return Ok(await _admin.SetSessionNoteAsync(publicId, req?.AdminNote));
        }

        public sealed class VoidRequest
        {
            public bool Voided { get; set; }
        }

        [HttpPost("session/{publicId}/void")]
        public async Task<IActionResult> SessionVoid(string publicId, [FromBody] VoidRequest? req)
        {
            var deny = Deny(); if (deny != null) return deny;
            return Ok(await _admin.SetSessionVoidAsync(publicId, req?.Voided ?? false, AdminName));
        }

        [HttpDelete("session/{publicId}")]
        public async Task<IActionResult> SessionDelete(string publicId)
        {
            var deny = Deny(); if (deny != null) return deny;
            return Ok(await _admin.DeleteSessionAsync(publicId, AdminName));
        }

        public sealed class UserTitleRequest
        {
            public int UserId { get; set; }
            public string? Title { get; set; }
            public string? Subtitle { get; set; }
            public string? MbtiType { get; set; }
            public string? Rarity { get; set; }
            public string? Note { get; set; }
        }

        [HttpPost("user-title")]
        public async Task<IActionResult> UserTitle([FromBody] UserTitleRequest? req)
        {
            var deny = Deny(); if (deny != null) return deny;
            if (req == null) return Ok(new { success = false, message = "请求内容为空" });
            return Ok(await _admin.AwardAdminTitleAsync(req.UserId, req.Title, req.Subtitle, req.MbtiType, req.Rarity, req.Note, AdminName));
        }

        private static FileContentResult CsvFile(string content, string name)
        {
            var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(content)).ToArray();
            return new FileContentResult(bytes, "text/csv; charset=utf-8") { FileDownloadName = name };
        }

        [HttpGet("export/sessions")]
        public async Task<IActionResult> ExportSessions()
        {
            var deny = Deny(); if (deny != null) return deny;
            var csv = await _admin.ExportSessionsCsvAsync();
            return CsvFile(csv, $"eidolon-sessions-{DateTime.Now:yyyyMMdd-HHmm}.csv");
        }

        [HttpGet("export/tokens")]
        public async Task<IActionResult> ExportTokens()
        {
            var deny = Deny(); if (deny != null) return deny;
            var csv = await _admin.ExportTokensCsvAsync();
            return CsvFile(csv, $"eidolon-token-usage-{DateTime.Now:yyyyMMdd-HHmm}.csv");
        }

        [HttpGet("export/ai-logs")]
        public async Task<IActionResult> ExportAiLogs()
        {
            var deny = Deny(); if (deny != null) return deny;
            var csv = await _admin.ExportAiLogsCsvAsync();
            return CsvFile(csv, $"eidolon-ai-logs-{DateTime.Now:yyyyMMdd-HHmm}.csv");
        }

        [HttpGet("export/answers")]
        public async Task<IActionResult> ExportAnswers(string? publicId = null)
        {
            var deny = Deny(); if (deny != null) return deny;
            var csv = await _admin.ExportAnswersCsvAsync(publicId);
            var suffix = string.IsNullOrWhiteSpace(publicId) ? "all" : publicId[..Math.Min(publicId.Length, 12)];
            return CsvFile(csv, $"eidolon-answers-{suffix}-{DateTime.Now:yyyyMMdd-HHmm}.csv");
        }
    }
}
