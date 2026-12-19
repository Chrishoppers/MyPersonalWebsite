using Microsoft.AspNetCore.Mvc;

namespace MyPersonalWebsite.Controllers
{
    [Route("Admin/Mbti")]
    public class AdminMbtiController : Controller
    {
        private bool IsAdmin => (HttpContext.Session.GetInt32("IsAdmin") ?? 0) == 1;

        [HttpGet("")]
        public IActionResult Index()
        {
            if (!IsAdmin) return Redirect("/Auth/Login?returnUrl=/Admin/Mbti");
            ViewBag.AdminName = HttpContext.Session.GetString("Username") ?? "管理员";
            return View("~/Views/Admin/Mbti.cshtml");
        }

        [HttpGet("Session/{publicId}")]
        public IActionResult Session(string publicId)
        {
            if (!IsAdmin) return Redirect("/Auth/Login?returnUrl=/Admin/Mbti");
            return Redirect($"/Admin/Mbti?session={Uri.EscapeDataString(publicId)}");
        }
    }
}
