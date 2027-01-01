using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using MyPersonalWebsite.Services;

namespace MyPersonalWebsite.Middleware
{
    /// <summary>
    /// 会话（内存 Session）丢失后（例如 Render 休眠重启），用持久 Cookie 重新恢复登录态。
    /// 只在 Session 中没有用户时查库，正常请求不增加数据库开销。
    /// </summary>
    public sealed class RememberLoginMiddleware
    {
        private readonly RequestDelegate _next;

        public RememberLoginMiddleware(RequestDelegate next)
        {
            _next = next;
        }

        public async Task InvokeAsync(HttpContext context, RememberLoginService remember)
        {
            if (!context.Session.GetInt32("UserId").HasValue &&
                context.Request.Cookies.TryGetValue(RememberLoginService.CookieName, out var token) &&
                !string.IsNullOrWhiteSpace(token))
            {
                try
                {
                    var restored = await remember.ResolveAsync(token!);
                    if (restored != null)
                    {
                        var user = restored.User;
                        context.Session.SetInt32("UserId", user.Id);
                        context.Session.SetString("Username", user.Username);
                        context.Session.SetString("UserEmail", user.Email);
                        context.Session.SetInt32("IsAdmin", user.IsAdmin ? 1 : 0);
                        context.Session.SetInt32("IsRestricted", user.IsRestricted ? 1 : 0);
                        context.Response.Cookies.Append(RememberLoginService.CookieName, token!,
                            RememberLoginService.CreateCookieOptions(context, restored.ExpiresAtUtc));
                    }
                    else
                    {
                        context.Response.Cookies.Delete(RememberLoginService.CookieName,
                            RememberLoginService.CreateDeleteOptions(context));
                    }
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"⚠️ 记住登录恢复失败: {ex.Message}");
                }
            }

            await _next(context);
        }
    }
}
