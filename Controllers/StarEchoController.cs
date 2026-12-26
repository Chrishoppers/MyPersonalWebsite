using Microsoft.AspNetCore.Mvc;

namespace MyPersonalWebsite.Controllers
{
    /// <summary>星轨回响：一局无需登录、不依赖外部服务的专注力小游戏。</summary>
    public class StarEchoController : Controller
    {
        public IActionResult Index()
        {
            return View();
        }
    }
}
