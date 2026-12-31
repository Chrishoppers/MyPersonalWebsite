using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using MyPersonalWebsite.PackSort.Models;
using MyPersonalWebsite.PackSort.Services;
using MyPersonalWebsite.Services.BoardGame;

namespace MyPersonalWebsite.PackSort.Controllers;

/// <summary>
/// 智能包装分拣模拟 · JSON API（REST 负责动作 / 查询 / 设置，SignalR 负责实时推送）。
/// 扫码端凭 session 的随机 scannerKey 访问；显示端凭登录 Cookie 访问。
/// </summary>
[ApiController]
[Route("PackSort/api")]
public class PackSortApiController : ControllerBase
{
    private readonly PackSortService _service;
    private readonly QrCodeService _qr;
    private readonly ILogger<PackSortApiController> _logger;

    public PackSortApiController(PackSortService service, QrCodeService qr, ILogger<PackSortApiController> logger)
    {
        _service = service;
        _qr = qr;
        _logger = logger;
    }

    private int? Uid => HttpContext.Session.GetInt32("UserId");
    private string Uname => HttpContext.Session.GetString("Username") ?? "玩家";
    private bool IsAdmin => HttpContext.Session.GetInt32("IsAdmin") == 1;

    private static IActionResult Json(object? value, int status = 200)
        => new ContentResult
        {
            StatusCode = status,
            ContentType = "application/json; charset=utf-8",
            Content = JsonSerializer.Serialize(value, PackSortJson.Options)
        };

    private IActionResult Err(int status, string message) => Json(new { ok = false, message }, status);

    // ---------- 创建对局 ----------
    [HttpPost("sessions")]
    public async Task<IActionResult> CreateSession([FromQuery] string? difficulty = null, [FromQuery] string? materialMode = null, [FromQuery] string? timeLimitMinutes = null)
    {
        var uid = Uid;
        if (!uid.HasValue) return Err(401, "请先登录 DSH 账号后再开始游戏。");

        // R4：difficulty / materialMode / timeLimitMinutes 同时支持 query 与 JSON body（query 优先，body 兜底）。
        var tlRaw = (timeLimitMinutes ?? "").Trim();
        try
        {
            Request.EnableBuffering();
            using var reader = new StreamReader(Request.Body, System.Text.Encoding.UTF8, detectEncodingFromByteOrderMarks: false, leaveOpen: true);
            var bodyText = await reader.ReadToEndAsync();
            if (!string.IsNullOrWhiteSpace(bodyText))
            {
                using var doc = JsonDocument.Parse(bodyText);
                if (doc.RootElement.ValueKind == JsonValueKind.Object)
                {
                    var root = doc.RootElement;
                    if (string.IsNullOrWhiteSpace(difficulty) && TryGetJsonString(root, "difficulty", out var d)) difficulty = d;
                    if (string.IsNullOrWhiteSpace(materialMode) && TryGetJsonString(root, "materialMode", out var m)) materialMode = m;
                    if (tlRaw.Length == 0 && TryGetJsonScalar(root, "timeLimitMinutes", out var t)) tlRaw = t;
                }
            }
        }
        catch (JsonException)
        {
            return Err(400, "请求内容不是合法的 JSON。");
        }
        var timeLimit = 0;
        if (tlRaw.Length > 0 && !int.TryParse(tlRaw, out timeLimit)) timeLimit = -1;

        PackSortStateDto state;
        try
        {
            state = _service.CreateSession(uid.Value, Uname, IsAdmin, difficulty, materialMode, timeLimit);
        }
        catch (ArgumentException ex)
        {
            return Err(400, ex.Message);
        }
        catch (UnauthorizedAccessException ex)
        {
            return Err(403, ex.Message);
        }
        var scanPath = _service.GetScanPath(state.Id);
        var baseUrl = $"{Request.Scheme}://{Request.Host}";
        var scanUrl = baseUrl + scanPath;
        string qr;
        try
        {
            qr = _qr.GeneratePngBase64(scanUrl, 8);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "PackSort 生成连接二维码失败");
            qr = "";
        }
        return Json(new PackSortCreateResponse
        {
            SessionId = state.Id,
            RoomCode = state.RoomCode,
            ScannerKey = scanPath.Contains("k=") ? scanPath[(scanPath.IndexOf("k=", StringComparison.Ordinal) + 2)..] : "",
            ScanUrl = scanUrl,
            ScanPath = scanPath,
            QrPng = qr,
            State = state
        });
    }

    private static bool TryGetJsonString(JsonElement root, string name, out string value)
    {
        value = "";
        if (!root.TryGetProperty(name, out var el) || el.ValueKind != JsonValueKind.String) return false;
        value = (el.GetString() ?? "").Trim();
        return value.Length > 0;
    }

    private static bool TryGetJsonScalar(JsonElement root, string name, out string value)
    {
        value = "";
        if (!root.TryGetProperty(name, out var el)) return false;
        switch (el.ValueKind)
        {
            case JsonValueKind.Number:
                value = el.GetRawText().Trim();
                return true;
            case JsonValueKind.String:
                value = (el.GetString() ?? "").Trim();
                return value.Length > 0;
            case JsonValueKind.Null:
            case JsonValueKind.Undefined:
                return false;
            default:
                // 布尔值 / 对象 / 数组：交给下游按非法时间处理（400）。
                value = "invalid";
                return true;
        }
    }

    // ---------- 查询对局状态（显示端轮询 / 扫码端兜底轮询） ----------
    [HttpGet("sessions/{id}/state")]
    public IActionResult GetState(string id, [FromQuery] string? k = null)
    {
        var state = _service.GetState(id, Uid, k);
        if (state == null) return Err(404, "对局不存在、已失效，或无权访问。");
        return Json(state);
    }

    // ---------- 显示端获取连接二维码（仅对局所有者） ----------
    [HttpGet("sessions/{id}/qr")]
    public IActionResult GetQr(string id)
    {
        var uid = Uid;
        if (!uid.HasValue) return Err(401, "请先登录。");
        var state = _service.GetState(id, uid, null);
        if (state == null) return Err(404, "对局不存在或已失效。");
        var baseUrl = $"{Request.Scheme}://{Request.Host}";
        var scanUrl = baseUrl + state.ScanPath;
        string qr;
        try
        {
            qr = _qr.GeneratePngBase64(scanUrl, 8);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "PackSort 生成连接二维码失败");
            return Err(500, "生成连接二维码失败，请刷新重试。");
        }
        return Json(new { ok = true, roomCode = state.RoomCode, scanUrl, scanPath = state.ScanPath, qrPng = qr });
    }

    // ---------- 扫码端连接（扫码或输入房间码后调用；首次连接即开始自动接单） ----------
    [HttpPost("scan/join")]
    public IActionResult ScanJoin([FromBody] PackSortJoinRequest? req)
    {
        req ??= new PackSortJoinRequest();
        var state = _service.JoinAsScanner(req.RoomCode ?? "", req.Key ?? "");
        if (state == null) return Err(404, "连接信息无效：房间码或设备密钥不正确，或本局已结束。");
        return Json(new { ok = true, state });
    }

    // ---------- 执行扫码 / 数字确认 ----------
    [HttpPost("sessions/{id}/action")]
    public IActionResult Act(string id, [FromBody] PackSortActionRequest? req)
    {
        req ??= new PackSortActionRequest();
        var res = _service.Act(id, Uid, req);
        if (res == null) return Err(404, "对局不存在、已失效，或无权操作。");
        return Json(res);
    }

    // ---------- 放弃对局 ----------
    [HttpPost("sessions/{id}/abandon")]
    public IActionResult Abandon(string id)
    {
        var uid = Uid;
        if (!uid.HasValue) return Err(401, "请先登录。");
        var state = _service.AbandonSession(id, uid.Value);
        if (state == null) return Err(404, "对局不存在或无权操作。");
        return Json(new { ok = true, state });
    }

    // ---------- 总览（战绩 / 计费规则 / 设备 / 当前对局） ----------
    [HttpGet("overview")]
    public IActionResult Overview()
    {
        var uid = Uid;
        if (!uid.HasValue) return Err(401, "请先登录。");
        return Json(_service.GetOverview(uid.Value, Uname, IsAdmin));
    }

    // ---------- R4 限时排行榜（GET，只读；登录后可用，不受 POST CSRF 限制） ----------
    // GET /PackSort/api/leaderboard?timeLimit=5|10&difficulty=all|basic|advanced|master&limit=10
    [HttpGet("leaderboard")]
    public IActionResult Leaderboard([FromQuery] string? timeLimit = null, [FromQuery] string? difficulty = null, [FromQuery] string? limit = null)
    {
        var uid = Uid;
        if (!uid.HasValue) return Err(401, "请先登录 DSH 账号后再查看限时排行榜。");

        var tlRaw = (timeLimit ?? "").Trim();
        if (tlRaw.Length == 0 || !int.TryParse(tlRaw, out var tl) || (tl != 5 && tl != 10))
            return Err(400, "限时排行榜仅支持 5 分钟或 10 分钟（timeLimit=5 或 10）。");

        var diff = string.IsNullOrWhiteSpace(difficulty) ? "all" : difficulty.Trim().ToLowerInvariant();
        if (diff != "all" && diff != "basic" && diff != "advanced" && diff != "master")
            return Err(400, "难度筛选仅支持 all、basic、advanced、master。");

        var lim = 10;
        var limRaw = (limit ?? "").Trim();
        if (limRaw.Length > 0 && (!int.TryParse(limRaw, out lim) || lim < 1 || lim > 50))
            return Err(400, "limit 需为 1–50 之间的整数。");

        return Json(_service.GetLeaderboard(uid.Value, Uname, tl, diff, lim));
    }

    // ---------- 管理员：修改计费与扣款规则 ----------
    // R4：只读查询当前生效的计费/扣款规则（登录后可用；GET 不受 CSRF 限制）。
    [HttpGet("settings")]
    public IActionResult GetSettings()
    {
        var uid = Uid;
        if (!uid.HasValue) return Err(401, "请先登录 DSH 账号。");
        return Json(new { ok = true, settings = _service.LoadSettings() });
    }

    [HttpPost("settings")]
    public IActionResult SaveSettings([FromBody] PackSortSettingsUpdateRequest? input)
    {
        var uid = Uid;
        if (!uid.HasValue) return Err(401, "请先登录。");
        if (!IsAdmin) return Err(403, "仅管理员可以修改计费与扣款规则。");
        if (input == null) return Err(400, "缺少设置内容。");
        try
        {
            var s = _service.UpdateSettings(uid.Value, true, Uname, input);
            return Json(new { ok = true, message = "计费规则已保存，新设置将在下一局生效。", settings = s });
        }
        catch (ArgumentException ex)
        {
            return Err(400, ex.Message);
        }
        catch (UnauthorizedAccessException ex)
        {
            return Err(403, ex.Message);
        }
    }

    [HttpPost("settings/reset")]
    public IActionResult ResetSettings()
    {
        var uid = Uid;
        if (!uid.HasValue) return Err(401, "请先登录。");
        if (!IsAdmin) return Err(403, "仅管理员可以恢复默认规则。");
        var s = _service.ResetSettings(Uname);
        return Json(new { ok = true, message = "已恢复默认计费规则（仅对下一局生效）。", settings = s });
    }
}
