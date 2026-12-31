using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using MyPersonalWebsite.PackSort.Services;
using MyPersonalWebsite.Services;

namespace MyPersonalWebsite.PackSort.Controllers;

/// <summary>智能包装分拣模拟 · 页面入口与条码图片输出。</summary>
public class PackSortController : Controller
{
    private readonly Code128BarcodeService _barcode;
    private readonly PackSortService _packSort;

    private static readonly Regex AllowedRaw = new(
        @"^(PSORD:PS-[A-Z0-9]{4}-[0-9]{2}|PSSPEC:(XS|S|PADDED|TUBE|BAG|DOC|M|L|XL|XXL|COOL|CRATE|HAZ|GIFT|LUX|MEGA)|PSLABEL:(ELEC|FRAGILE|FLAMMABLE|BATTERY|LIQUID|VALUABLE|HEAVY|ORIENT|SUN|GIFT|COLD|DRY|NOSTACK|PRIORITY|STATIC|FOOD|SIGN|SECURITY|SHOCK|INSURE|PERISH|RETURN|IDCHECK|HAZMAT)|PSNUM:[0-9]|PSSKU:[a-z0-9_]+|AURORA-PACKER-PASS)$",
        RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public PackSortController(Code128BarcodeService barcode, PackSortService packSort)
    {
        _barcode = barcode;
        _packSort = packSort;
    }

    private int? UserId => HttpContext.Session.GetInt32("UserId");
    private bool IsAdmin => HttpContext.Session.GetInt32("IsAdmin") == 1;

    [HttpGet("/PackSort")]
    public IActionResult Index(string? session = null)
    {
        var uid = UserId;
        if (!uid.HasValue)
        {
            var returnUrl = "/PackSort" + (string.IsNullOrEmpty(session) ? "" : "?session=" + Uri.EscapeDataString(session));
            return RedirectToAction("Login", "Auth", new { returnUrl });
        }
        ViewBag.Username = HttpContext.Session.GetString("Username") ?? "包装员";
        ViewBag.IsAdmin = IsAdmin;
        ViewBag.SessionId = session ?? "";
        return View();
    }

    [HttpGet("/PackSort/Print")]
    public IActionResult Print()
    {
        if (!UserId.HasValue)
            return RedirectToAction("Login", "Auth", new { returnUrl = "/PackSort/Print" });
        ViewBag.Username = HttpContext.Session.GetString("Username") ?? "包装员";
        ViewBag.IsAdmin = IsAdmin;
        return View();
    }

    [HttpGet("/PackSort/Admin")]
    public IActionResult Admin()
    {
        if (!UserId.HasValue)
            return RedirectToAction("Login", "Auth", new { returnUrl = "/PackSort/Admin" });
        if (!IsAdmin) return Redirect("/PackSort");
        ViewBag.Username = HttpContext.Session.GetString("Username") ?? "管理员";
        return View();
    }

    [HttpGet("/PackSort/Scan/{roomCode?}")]
    public IActionResult Scan(string? roomCode = null)
    {
        ViewBag.RoomCode = (roomCode ?? "").Trim().ToUpperInvariant();
        ViewBag.Key = Request.Query["k"].ToString();
        return View();
    }

    /// <summary>实体物料模式：打印本局订单条码页（不显示条码原文，仅条码图片与订单号）。</summary>
    [HttpGet("/PackSort/OrderSheet/{id}")]
    public IActionResult OrderSheet(string id)
    {
        var uid = UserId;
        if (!uid.HasValue)
            return RedirectToAction("Login", "Auth", new { returnUrl = "/PackSort/OrderSheet/" + Uri.EscapeDataString(id ?? "") });
        var state = _packSort.GetState(id ?? "", uid, null);
        if (state == null) return Redirect("/PackSort");
        // R4：goods 模式只显示商品条码，不输出任何订单条码（无订单条码页可打印）；physical 保持可用，digital 现状不变。
        if (state.MaterialMode == "goods") return Redirect("/PackSort?orderSheet=unsupported");
        ViewBag.Username = HttpContext.Session.GetString("Username") ?? "包装员";
        return View("OrderSheet", state);
    }

    /// <summary>生成 Code 128 条码 PNG。只接受本玩法定义的条码值，避免被当作任意条码生成器。</summary>
    [HttpGet("/PackSort/Barcode")]
    [ResponseCache(Duration = 3600, Location = ResponseCacheLocation.Any)]
    public IActionResult Barcode(string? text, int mw = 2, int h = 150)
    {
        text = (text ?? "").Trim();
        if (!AllowedRaw.IsMatch(text)) return BadRequest("不支持的条码内容");
        var moduleWidth = Math.Clamp(mw, 1, 4);
        var height = Math.Clamp(h, 60, 280);
        var bytes = _barcode.GeneratePng(text, moduleWidth, height, 10);
        return File(bytes, "image/png");
    }
}
