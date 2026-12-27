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
    public IActionResult CreateSession([FromQuery] string? difficulty = null, [FromQuery] string? materialMode = null)
    {
        var uid = Uid;
        if (!uid.HasValue) return Err(401, "请先登录 DSH 账号后再开始游戏。");
        PackSortStateDto state;
        try
        {
            state = _service.CreateSession(uid.Value, Uname, IsAdmin, difficulty, materialMode);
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

    // ---------- 管理员：修改计费与扣款规则 ----------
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
