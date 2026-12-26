using Microsoft.AspNetCore.SignalR;
using System.Collections.Concurrent;
using System.Threading.Tasks;

namespace MyPersonalWebsite.Hubs
{
    /// <summary>
    /// Site-wide presence and messaging hub. Presence is derived only from the
    /// authenticated server-side session, never from a userId supplied by a client.
    /// </summary>
    public class MessageHub : Hub
    {
        public sealed record OnlineUser(int Id, string Username);

        private static readonly object PresenceLock = new();
        private static readonly Dictionary<int, HashSet<string>> ConnectionsByUser = new();
        private static readonly Dictionary<string, int> UsersByConnection = new();
        private static readonly Dictionary<int, string> Usernames = new();

        public override async Task OnConnectedAsync()
        {
            var http = Context.GetHttpContext();
            var userId = http?.Session.GetInt32("UserId");
            var username = http?.Session.GetString("Username");

            if (userId is int uid && uid > 0)
            {
                lock (PresenceLock)
                {
                    if (!ConnectionsByUser.TryGetValue(uid, out var userConnections))
                    {
                        userConnections = new HashSet<string>();
                        ConnectionsByUser[uid] = userConnections;
                    }
                    userConnections.Add(Context.ConnectionId);
                    UsersByConnection[Context.ConnectionId] = uid;
                    Usernames[uid] = string.IsNullOrWhiteSpace(username) ? "访客" : username!;
                }
                await BroadcastOnlineUsers();
            }

            await base.OnConnectedAsync();
        }

        public override async Task OnDisconnectedAsync(Exception? exception)
        {
            bool changed = false;
            lock (PresenceLock)
            {
                if (UsersByConnection.Remove(Context.ConnectionId, out var uid)
                    && ConnectionsByUser.TryGetValue(uid, out var userConnections))
                {
                    userConnections.Remove(Context.ConnectionId);
                    if (userConnections.Count == 0)
                    {
                        ConnectionsByUser.Remove(uid);
                        Usernames.Remove(uid);
                    }
                    changed = true;
                }
            }

            if (changed)
            {
                await BroadcastOnlineUsers();
            }

            await base.OnDisconnectedAsync(exception);
        }

        /// <summary>Snapshot of distinct signed-in people currently connected.</summary>
        public static List<OnlineUser> GetOnlineUsers()
        {
            lock (PresenceLock)
            {
                return ConnectionsByUser.Keys
                    .Select(id => new OnlineUser(id, Usernames.TryGetValue(id, out var name) ? name : "访客"))
                    .OrderBy(u => u.Username, StringComparer.OrdinalIgnoreCase)
                    .ToList();
            }
        }

        public static List<int> GetOnlineUserIds()
            => GetOnlineUsers().Select(u => u.Id).ToList();

        /// <summary>All active connections for the selected user (supports multiple tabs).</summary>
        public static List<string> GetConnectionIds(int userId)
        {
            lock (PresenceLock)
            {
                return ConnectionsByUser.TryGetValue(userId, out var ids) ? ids.ToList() : new List<string>();
            }
        }

        private Task BroadcastOnlineUsers()
            => Clients.All.SendAsync("OnlineUsersUpdated", GetOnlineUserIds());

        // Existing public chat feature.
        public async Task SendNewMessage(string username, string content)
        {
            await Clients.All.SendAsync("ReceiveMessage", username, content);
        }
    }
}
