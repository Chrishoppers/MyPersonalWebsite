using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;
using MyPersonalWebsite.Services.Mbti;

namespace MyPersonalWebsite.Controllers
{
    public class MbtiController : Controller
    {
        private readonly MbtiService _mbti;
        private readonly MbtiDbContext _mbtiDb;
        private readonly MbtiQuestionBank _bank;

        public MbtiController(MbtiService mbti, MbtiDbContext mbtiDb, MbtiQuestionBank bank)
        {
            _mbti = mbti;
            _mbtiDb = mbtiDb;
            _bank = bank;
        }

        private int? CurrentUserId => HttpContext.Session.GetInt32("UserId");
        private bool IsAdmin => (HttpContext.Session.GetInt32("IsAdmin") ?? 0) == 1;
        private string Username => HttpContext.Session.GetString("Username") ?? "探索者";

        // GET /Mbti
        public async Task<IActionResult> Index()
        {
            var userId = CurrentUserId;
            ViewBag.LoggedIn = userId.HasValue;
            ViewBag.Username = Username;
            ViewBag.IsAdmin = IsAdmin;
            ViewBag.Notice = TempData["MbtiNotice"] as string;
            try
            {
                if (userId.HasValue)
                {
                    var autoWithdrawn = await _mbti.WithdrawExpiredSessionsAsync(userId.Value);
                    if (autoWithdrawn > 0)
                        ViewBag.Notice = MbtiService.TimeoutWithdrawnNotice;
                    else if (string.IsNullOrEmpty(ViewBag.Notice as string))
                    {
                        var reason = Request.Query["withdrawn"].ToString();
                        if (reason == "timeout") ViewBag.Notice = MbtiService.TimeoutWithdrawnNotice;
                        else if (reason == "admin") ViewBag.Notice = MbtiService.AdminWithdrawnNotice;
                        else if (Request.Query["deleted"].ToString() == "1") ViewBag.Notice = MbtiService.UserDeletedNotice;
                    }
                }
                ViewBag.TypeLibrary = _bank.Types.Types;
                ViewBag.Spectrum = await _mbti.GetSpectrumAsync(userId, IsAdmin, 6);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"加载人格星图着陆页数据失败: {ex.Message}");
                ViewBag.TypeLibrary = new Dictionary<string, MbtiTypeProfile>();
                ViewBag.Spectrum = null;
            }
            return View();
        }

        // GET /Mbti/Test/{publicId}
        [HttpGet("Mbti/Test/{publicId}")]
        public async Task<IActionResult> Test(string publicId)
        {
            var userId = CurrentUserId;
            if (!userId.HasValue)
                return RedirectToAction("Login", "Auth", new { returnUrl = $"/Mbti/Test/{publicId}" });

            var session = await _mbtiDb.MbtiSessions.AsNoTracking().FirstOrDefaultAsync(s => s.PublicId == publicId);
            if (session == null)
            {
                TempData["MbtiNotice"] = "未找到这场探索，可能已被清理或链接有误。";
                return RedirectToAction("Index");
            }
            if (session.UserId != userId.Value)
            {
                if (IsAdmin) return Redirect($"/Admin/Mbti?session={publicId}");
                TempData["MbtiNotice"] = "无权访问他人的测评。";
                return RedirectToAction("Index");
            }
            if (session.UserDeletedAtUtc != null)
            {
                if (IsAdmin) return Redirect($"/Admin/Mbti?session={publicId}");
                TempData["MbtiNotice"] = MbtiService.UserDeletedNotice;
                return RedirectToAction("Index");
            }
            if (session.Status == "in_progress" && (session.IsVoided || MbtiService.IsSessionExpired(session, MbtiClock.UtcNow)))
            {
                var expired = MbtiService.IsSessionExpired(session, MbtiClock.UtcNow);
                if (expired) await _mbti.WithdrawExpiredSessionsAsync(session.UserId);
                var isTimeout = expired || string.Equals(session.VoidSource, "timeout", StringComparison.OrdinalIgnoreCase);
                TempData["MbtiNotice"] = isTimeout ? MbtiService.TimeoutWithdrawnNotice : MbtiService.AdminWithdrawnNotice;
                return RedirectToAction("Index");
            }
            if (session.Status == "terminated") return Redirect($"/Mbti/Terminated/{publicId}");
            if (session.Status == "completed") return Redirect($"/Mbti/Report/{publicId}");

            ViewBag.PublicId = session.PublicId;
            ViewBag.Mode = session.Mode;
            ViewBag.ModeLabel = MbtiCatalog.ModeLabel(session.Mode);
            ViewBag.TargetMinutes = session.TargetMinutes;
            ViewBag.Username = Username;
            return View();
        }

        // GET /Mbti/Report/{publicId}
        [HttpGet("Mbti/Report/{publicId}")]
        public async Task<IActionResult> Report(string publicId)
        {
            var userId = CurrentUserId;
            var data = await _mbti.GetReportViewDataAsync(publicId, userId, IsAdmin);
            if (!data.Found || !data.CanView)
            {
                if (!userId.HasValue)
                    return RedirectToAction("Login", "Auth", new { returnUrl = $"/Mbti/Report/{publicId}" });
                TempData["MbtiNotice"] = data.Found && data.IsOwner
                    ? MbtiService.UserDeletedNotice
                    : "这份报告不存在，或你没有查看权限。";
                return RedirectToAction("Index");
            }
            if (data.Session!.Status == "terminated")
            {
                if (data.IsAdminViewer) return Redirect($"/Admin/Mbti?session={publicId}");
                return Redirect($"/Mbti/Terminated/{publicId}");
            }
            if (data.Session!.Status != "completed" || data.Report == null)
            {
                if (data.IsAdminViewer) return Redirect($"/Admin/Mbti?session={publicId}");
                return Redirect($"/Mbti/Test/{publicId}");
            }
            ViewBag.IsAdminViewer = data.IsAdminViewer;
            ViewBag.IsOwner = data.IsOwner;
            return View(data);
        }

        // GET /Mbti/Terminated/{publicId}
        [HttpGet("Mbti/Terminated/{publicId}")]
        public async Task<IActionResult> Terminated(string publicId)
        {
            var userId = CurrentUserId;
            if (!userId.HasValue)
                return RedirectToAction("Login", "Auth", new { returnUrl = $"/Mbti/Terminated/{publicId}" });
            var data = await _mbti.GetTerminationViewDataAsync(publicId, userId, IsAdmin);
            if (!data.Found || !data.CanView)
            {
                TempData["MbtiNotice"] = data.Found && data.IsOwner
                    ? MbtiService.UserDeletedNotice
                    : "这份终止记录不存在，或你没有查看权限。";
                return RedirectToAction("Index");
            }
            if (data.Session!.Status != "terminated")
            {
                if (data.IsAdminViewer) return Redirect($"/Admin/Mbti?session={publicId}");
                if (data.Session.Status == "completed") return Redirect($"/Mbti/Report/{publicId}");
                return Redirect($"/Mbti/Test/{publicId}");
            }
            ViewBag.IsAdminViewer = data.IsAdminViewer;
            ViewBag.IsOwner = data.IsOwner;
            return View(data);
        }

        // GET /Mbti/Me
        public IActionResult Me()
        {
            if (!CurrentUserId.HasValue)
                return RedirectToAction("Login", "Auth", new { returnUrl = "/Mbti/Me" });
            ViewBag.Username = Username;
            ViewBag.IsAdmin = IsAdmin;
            ViewBag.LoggedIn = true;
            return View();
        }

        // GET /Mbti/Spectrum
        public async Task<IActionResult> Spectrum()
        {
            var userId = CurrentUserId;
            var result = await _mbti.GetSpectrumAsync(userId, IsAdmin);
            result.LoggedIn = userId.HasValue;
            result.ViewerIsAdmin = IsAdmin;
            result.ViewerName = userId.HasValue ? Username : null;
            if (userId.HasValue)
            {
                var profile = await _mbtiDb.MbtiProfiles.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == userId.Value);
                if (profile != null)
                {
                    result.ViewerHasProfile = true;
                    result.ViewerVisibility = profile.Visibility;
                }
            }
            return View(result);
        }

        // GET /Mbti/Privacy
        [HttpGet]
        public IActionResult Privacy() => View();

        // GET /Mbti/Disclaimer
        [HttpGet]
        public IActionResult Disclaimer() => View();
    }
}
