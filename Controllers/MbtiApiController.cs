using System.Text;
using Microsoft.AspNetCore.Mvc;
using MyPersonalWebsite.Services.Mbti;

namespace MyPersonalWebsite.Controllers
{
    [Route("api/mbti")]
    [ApiController]
    public class MbtiApiController : ControllerBase
    {
        private readonly MbtiService _mbti;

        public MbtiApiController(MbtiService mbti)
        {
            _mbti = mbti;
        }

        private int? UserId => HttpContext.Session.GetInt32("UserId");
        private bool IsAdmin => (HttpContext.Session.GetInt32("IsAdmin") ?? 0) == 1;
        private string Username => HttpContext.Session.GetString("Username") ?? "探索者";

        private object LoginRequired() => new { success = false, code = "login_required", message = "请先登录后再开启人格星图", loginUrl = "/Auth/Login?returnUrl=/Mbti" };

        [HttpGet("overview")]
        public async Task<IActionResult> Overview()
        {
            var result = await _mbti.GetOverviewAsync(UserId, Username, IsAdmin);
            return Ok(result);
        }

        public sealed class StartSessionRequest
        {
            public string? Mode { get; set; }
            public int? TargetMinutes { get; set; }
            public bool Consent { get; set; }
            public MbtiUserContext? UserContext { get; set; }
        }

        [HttpPost("sessions")]
        public async Task<IActionResult> Start([FromBody] StartSessionRequest? body)
        {
            if (!UserId.HasValue) return Ok(LoginRequired());
            if (body == null) return Ok(new { success = false, code = "invalid_request", message = "请求内容为空" });
            var ua = Request.Headers.UserAgent.ToString();
            var result = await _mbti.StartSessionAsync(UserId.Value, Username, IsAdmin, body.Mode, body.TargetMinutes, body.Consent, ua, body.UserContext);
            return Ok(result);
        }

        [HttpGet("sessions/{publicId}/state")]
        public async Task<IActionResult> State(string publicId)
        {
            if (!UserId.HasValue) return Ok(LoginRequired());
            var result = await _mbti.GetStateAsync(publicId, UserId.Value, IsAdmin);
            return Ok(result);
        }

        public sealed class AnswerRequest
        {
            public string? QuestionId { get; set; }
            public int? Value { get; set; }
            public int? ClientMs { get; set; }
        }

        [HttpPost("sessions/{publicId}/answer")]
        public async Task<IActionResult> Answer(string publicId, [FromBody] AnswerRequest? body)
        {
            if (!UserId.HasValue) return Ok(LoginRequired());
            if (body == null) return Ok(new { success = false, code = "invalid_request", message = "请求内容为空" });
            var result = await _mbti.SubmitAnswerAsync(publicId, UserId.Value, IsAdmin, body.QuestionId, body.Value, body.ClientMs);
            return Ok(result);
        }

        [HttpPost("sessions/{publicId}/finish")]
        public async Task<IActionResult> Finish(string publicId)
        {
            if (!UserId.HasValue) return Ok(LoginRequired());
            var result = await _mbti.FinishEarlyAsync(publicId, UserId.Value, IsAdmin);
            return Ok(result);
        }

        [HttpGet("sessions/{publicId}/report")]
        public async Task<IActionResult> Report(string publicId)
        {
            if (!UserId.HasValue) return Ok(LoginRequired());
            var data = await _mbti.GetReportViewDataAsync(publicId, UserId.Value, IsAdmin);
            if (!data.Found) return NotFound(new { success = false, code = "not_found", message = "报告不存在" });
            if (!data.CanView) return StatusCode(403, new { success = false, code = "forbidden", message = "无权查看这份报告" });
            if (data.Session != null && data.Session.Status == "terminated")
            {
                return Ok(new
                {
                    success = false,
                    code = "terminated",
                    message = "本次测评已被 AI 行为风控终止，未生成报告。",
                    terminatedUrl = $"/Mbti/Terminated/{publicId}",
                    termination = new
                    {
                        code = data.Session.TerminationCode,
                        title = data.Session.TerminationTitle,
                        reason = data.Session.TerminationReason,
                        occurredAt = MbtiClock.ToIsoChina(data.Session.TerminatedAtUtc)
                    }
                });
            }
            return Ok(new
            {
                success = true,
                report = data.Report,
                isOwner = data.IsOwner,
                isAdminViewer = data.IsAdminViewer,
                session = data.Session == null ? null : new
                {
                    publicId = data.Session.PublicId,
                    mode = data.Session.Mode,
                    modeLabel = MbtiCatalog.ModeLabel(data.Session.Mode),
                    username = data.Session.Username,
                    mbtiType = data.Session.MbtiType,
                    title = data.Session.Title,
                    validityScore = data.Session.ValidityScore,
                    startedAt = MbtiClock.ToIsoChina(data.Session.StartedAtUtc),
                    completedAt = MbtiClock.ToIsoChina(data.Session.CompletedAtUtc),
                    engine = data.Session.Engine,
                    model = data.Session.ModelName,
                    promptTokens = data.Session.PromptTokens,
                    completionTokens = data.Session.CompletionTokens
                },
                visibility = data.Visibility,
                visibilityLabel = MbtiCatalog.VisibilityLabel(data.Visibility),
                wallEnabled = data.WallEnabled
            });
        }

        public sealed class ProfileRequest
        {
            public int? EquippedTitleId { get; set; }
            public string? Visibility { get; set; }
        }

        [HttpPost("me/profile")]
        public async Task<IActionResult> UpdateProfile([FromBody] ProfileRequest? body)
        {
            if (!UserId.HasValue) return Ok(LoginRequired());
            var result = await _mbti.UpdateProfileAsync(UserId.Value, Username, body?.EquippedTitleId, body?.Visibility);
            return Ok(result);
        }

        [HttpDelete("me/data")]
        public async Task<IActionResult> DeleteMyData()
        {
            if (!UserId.HasValue) return Ok(LoginRequired());
            var result = await _mbti.DeleteMyDataAsync(UserId.Value);
            return Ok(result);
        }

        [HttpGet("me/export")]
        public async Task<IActionResult> ExportMyData()
        {
            if (!UserId.HasValue) return Unauthorized(new { success = false, code = "login_required", message = "请先登录" });
            var data = await _mbti.ExportMyDataAsync(UserId.Value);
            var json = MbtiJson.Serialize(data, true);
            var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(json)).ToArray();
            return File(bytes, "application/json; charset=utf-8", $"eidolon-personality-data-{DateTime.Now:yyyyMMdd}.json");
        }
    }
}
