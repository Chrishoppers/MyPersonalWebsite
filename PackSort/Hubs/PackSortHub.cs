using Microsoft.AspNetCore.SignalR;
using MyPersonalWebsite.PackSort.Models;
using MyPersonalWebsite.PackSort.Services;

namespace MyPersonalWebsite.PackSort.Hubs;

/// <summary>
/// 双端实时通道：显示端（role=display，凭登录 Cookie 校验）与扫码端（role=scanner，凭随机 scannerKey 校验）
/// 加入同一 SignalR Group。所有状态变更同时广播 StateUpdated，REST 轮询可独立兜底。
/// </summary>
public class PackSortHub : Hub
{
    private readonly PackSortService _service;
    private readonly ILogger<PackSortHub> _logger;

    public PackSortHub(PackSortService service, ILogger<PackSortHub> logger)
    {
        _service = service;
        _logger = logger;
    }

    public async Task<PackSortStateDto?> JoinSession(string sessionId, string role, string? key)
    {
        role = (role ?? "").Trim().ToLowerInvariant();
        if (role != "display" && role != "scanner") return null;
        var http = Context.GetHttpContext();
        var userId = http?.Session.GetInt32("UserId");
        if (!_service.CanJoin(sessionId, role, userId, key)) return null;
        try
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, PackSortService.GroupName(sessionId));
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "PackSortHub 加入分组失败 session={SessionId}", sessionId);
            return null;
        }
        _service.RegisterConnection(Context.ConnectionId, sessionId, role);
        var state = _service.TouchAndGetForHub(sessionId, role);
        if (state != null)
        {
            await Clients.Group(PackSortService.GroupName(sessionId)).SendAsync("StateUpdated", state);
        }
        return state;
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        try
        {
            var sessionId = _service.UnregisterConnection(Context.ConnectionId);
            if (sessionId != null)
            {
                var state = _service.GetStateForPush(sessionId);
                if (state != null)
                {
                    await Clients.Group(PackSortService.GroupName(sessionId)).SendAsync("StateUpdated", state);
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "PackSortHub 断开清理失败");
        }
        await base.OnDisconnectedAsync(exception);
    }
}
