using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services
{
    public class DataSyncService
    {
        private readonly TursoService _tursoService;
        private readonly bool _tursoAvailable;
        private readonly string _localNotificationPath;
        private static readonly SemaphoreSlim _localNotificationLock = new(1, 1);
        private static readonly JsonSerializerOptions _localNotificationJson = new()
        {
            WriteIndented = true,
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            PropertyNameCaseInsensitive = true
        };
        private static readonly JsonSerializerOptions _notificationAttachmentJson = new()
        {
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            PropertyNameCaseInsensitive = true
        };

        /// <summary>当前请求是否已连接 Turso（否则用户等主数据退回本地 SQLite）。</summary>
        public bool IsAvailable => _tursoAvailable;

        public DataSyncService(TursoService tursoService, IConfiguration configuration, IHostEnvironment environment)
        {
            _tursoService = tursoService;
            var url = Environment.GetEnvironmentVariable("TURSO_DATABASE_URL") ?? configuration["Turso:Url"] ?? "";
            var token = Environment.GetEnvironmentVariable("TURSO_AUTH_TOKEN") ?? configuration["Turso:Token"] ?? "";
            _tursoAvailable = !string.IsNullOrEmpty(url) && !string.IsNullOrEmpty(token);
            _localNotificationPath = Path.Combine(environment.ContentRootPath ?? Directory.GetCurrentDirectory(), "App_Data", "local-notifications.json");

            if (_tursoAvailable)
                Console.WriteLine("✅ Turso 已连接（使用 HTTP API）");
            else
                Console.WriteLine("⚠️ Turso 未配置");
        }

        // ============================================================
        // 用户相关（保持不变）
        // ============================================================

        public async Task AddUserAsync(User user)
        {
            if (!_tursoAvailable) throw new Exception("Turso 未配置");

            var maxIdResult = await _tursoService.QueryAsync("SELECT MAX(Id) as MaxId FROM Users");
            var maxId = ParseMaxId(maxIdResult);
            user.Id = maxId + 1;

            var sql = $@"INSERT INTO Users (
                Id, Username, Email, PasswordHash, IsEmailVerified, IsAdmin,
                CreatedAt, LastLoginAt, IsBanned, BanExpiry, BanReason,
                IsDeleted, DeletedAt, DeleteReason, DeleteNote,
                AvatarUrl, IsAvatarApproved, AvatarSubmittedAt,
                PendingEmail, PendingUsername, IsEmailChangeApproved, IsUsernameChangeApproved,
                VerificationCode, VerificationCodeExpiry, IsApproved,
                LoginToken, LoginTokenExpiry,
                IsRestricted, RestrictionReason,
                RealName, Tag, AdminNote
            ) VALUES (
                {user.Id}, '{EscapeSql(user.Username)}', '{EscapeSql(user.Email)}',
                '{EscapeSql(user.PasswordHash)}', {(user.IsEmailVerified ? 1 : 0)},
                {(user.IsAdmin ? 1 : 0)}, '{user.CreatedAt:yyyy-MM-dd HH:mm:ss}',
                {(user.LastLoginAt.HasValue ? $"'{user.LastLoginAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                {(user.IsBanned ? 1 : 0)},
                {(user.BanExpiry.HasValue ? $"'{user.BanExpiry.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                {(string.IsNullOrEmpty(user.BanReason) ? "NULL" : $"'{EscapeSql(user.BanReason)}'")},
                {(user.IsDeleted ? 1 : 0)},
                {(user.DeletedAt.HasValue ? $"'{user.DeletedAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                {(string.IsNullOrEmpty(user.DeleteReason) ? "NULL" : $"'{EscapeSql(user.DeleteReason)}'")},
                {(string.IsNullOrEmpty(user.DeleteNote) ? "NULL" : $"'{EscapeSql(user.DeleteNote)}'")},
                {(string.IsNullOrEmpty(user.AvatarUrl) ? "NULL" : $"'{EscapeSql(user.AvatarUrl)}'")},
                {(user.IsAvatarApproved ? 1 : 0)},
                {(user.AvatarSubmittedAt.HasValue ? $"'{user.AvatarSubmittedAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                {(string.IsNullOrEmpty(user.PendingEmail) ? "NULL" : $"'{EscapeSql(user.PendingEmail)}'")},
                {(string.IsNullOrEmpty(user.PendingUsername) ? "NULL" : $"'{EscapeSql(user.PendingUsername)}'")},
                {(user.IsEmailChangeApproved ? 1 : 0)},
                {(user.IsUsernameChangeApproved ? 1 : 0)},
                {(string.IsNullOrEmpty(user.VerificationCode) ? "NULL" : $"'{EscapeSql(user.VerificationCode)}'")},
                {(user.VerificationCodeExpiry.HasValue ? $"'{user.VerificationCodeExpiry.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                {(user.IsApproved ? 1 : 0)},
                {(string.IsNullOrEmpty(user.LoginToken) ? "NULL" : $"'{EscapeSql(user.LoginToken)}'")},
                {(user.LoginTokenExpiry.HasValue ? $"'{user.LoginTokenExpiry.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                {(user.IsRestricted ? 1 : 0)},
                {(string.IsNullOrEmpty(user.RestrictionReason) ? "NULL" : $"'{EscapeSql(user.RestrictionReason)}'")},
                {(string.IsNullOrEmpty(user.RealName) ? "NULL" : $"'{EscapeSql(user.RealName)}'")},
                {(string.IsNullOrEmpty(user.Tag) ? "NULL" : $"'{EscapeSql(user.Tag)}'")},
                {(string.IsNullOrEmpty(user.AdminNote) ? "NULL" : $"'{EscapeSql(user.AdminNote)}'")}
            )";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 用户 {user.Username} 已写入 Turso");
        }

        public async Task<User?> GetUserByEmailAsync(string email)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM Users WHERE Email = '{EscapeSql(email)}' AND IsDeleted = 0");
            return ParseUserFromJson(result);
        }

        public async Task<User?> GetUserByUsernameAsync(string username)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM Users WHERE Username = '{EscapeSql(username)}' AND IsDeleted = 0");
            return ParseUserFromJson(result);
        }

        public async Task<User?> GetUserByIdAsync(int id)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM Users WHERE Id = {id}");
            return ParseUserFromJson(result);
        }

        public async Task<User?> GetUserByLoginTokenAsync(string token)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync(
                $"SELECT * FROM Users WHERE LoginToken = '{EscapeSql(token)}' AND LoginTokenExpiry > datetime('now')"
            );
            return ParseUserFromJson(result);
        }

        public async Task<string> CreateLoginTokenAsync(int userId)
        {
            var token = GenerateLoginToken();
            var expiry = DateTime.Now.AddDays(7);
            var sql = $@"UPDATE Users SET LoginToken = '{token}', LoginTokenExpiry = '{expiry:yyyy-MM-dd HH:mm:ss}' WHERE Id = {userId}";
            await _tursoService.ExecuteSqlAsync(sql);
            return token;
        }

        public async Task UpdateUserAsync(User user)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE Users SET
                Username = '{EscapeSql(user.Username)}',
                Email = '{EscapeSql(user.Email)}',
                PasswordHash = '{EscapeSql(user.PasswordHash)}',
                IsEmailVerified = {(user.IsEmailVerified ? 1 : 0)},
                IsAdmin = {(user.IsAdmin ? 1 : 0)},
                LastLoginAt = {(user.LastLoginAt.HasValue ? $"'{user.LastLoginAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                IsBanned = {(user.IsBanned ? 1 : 0)},
                BanExpiry = {(user.BanExpiry.HasValue ? $"'{user.BanExpiry.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                BanReason = {(string.IsNullOrEmpty(user.BanReason) ? "NULL" : $"'{EscapeSql(user.BanReason)}'")},
                IsDeleted = {(user.IsDeleted ? 1 : 0)},
                DeletedAt = {(user.DeletedAt.HasValue ? $"'{user.DeletedAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                DeleteReason = {(string.IsNullOrEmpty(user.DeleteReason) ? "NULL" : $"'{EscapeSql(user.DeleteReason)}'")},
                DeleteNote = {(string.IsNullOrEmpty(user.DeleteNote) ? "NULL" : $"'{EscapeSql(user.DeleteNote)}'")},
                AvatarUrl = {(string.IsNullOrEmpty(user.AvatarUrl) ? "NULL" : $"'{EscapeSql(user.AvatarUrl)}'")},
                IsAvatarApproved = {(user.IsAvatarApproved ? 1 : 0)},
                AvatarSubmittedAt = {(user.AvatarSubmittedAt.HasValue ? $"'{user.AvatarSubmittedAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                PendingEmail = {(string.IsNullOrEmpty(user.PendingEmail) ? "NULL" : $"'{EscapeSql(user.PendingEmail)}'")},
                PendingUsername = {(string.IsNullOrEmpty(user.PendingUsername) ? "NULL" : $"'{EscapeSql(user.PendingUsername)}'")},
                IsEmailChangeApproved = {(user.IsEmailChangeApproved ? 1 : 0)},
                IsUsernameChangeApproved = {(user.IsUsernameChangeApproved ? 1 : 0)},
                VerificationCode = {(string.IsNullOrEmpty(user.VerificationCode) ? "NULL" : $"'{EscapeSql(user.VerificationCode)}'")},
                VerificationCodeExpiry = {(user.VerificationCodeExpiry.HasValue ? $"'{user.VerificationCodeExpiry.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                IsApproved = {(user.IsApproved ? 1 : 0)},
                LoginToken = {(string.IsNullOrEmpty(user.LoginToken) ? "NULL" : $"'{EscapeSql(user.LoginToken)}'")},
                LoginTokenExpiry = {(user.LoginTokenExpiry.HasValue ? $"'{user.LoginTokenExpiry.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                IsRestricted = {(user.IsRestricted ? 1 : 0)},
                RestrictionReason = {(string.IsNullOrEmpty(user.RestrictionReason) ? "NULL" : $"'{EscapeSql(user.RestrictionReason)}'")},
                RealName = {(string.IsNullOrEmpty(user.RealName) ? "NULL" : $"'{EscapeSql(user.RealName)}'")},
                Tag = {(string.IsNullOrEmpty(user.Tag) ? "NULL" : $"'{EscapeSql(user.Tag)}'")},
                AdminNote = {(string.IsNullOrEmpty(user.AdminNote) ? "NULL" : $"'{EscapeSql(user.AdminNote)}'")}
            WHERE Id = {user.Id}";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 用户 {user.Username} 已更新到 Turso");
        }

        public async Task<List<User>> GetAllUsersAsync()
        {
            if (!_tursoAvailable) return new List<User>();
            var result = await _tursoService.QueryAsync("SELECT * FROM Users");
            return ParseUserListFromJson(result);
        }

        public async Task DeleteUser(int id)
        {
            if (!_tursoAvailable) return;
            await _tursoService.ExecuteSqlAsync($"DELETE FROM Users WHERE Id = {id}");
            Console.WriteLine($"✅ 用户 {id} 已从 Turso 删除");
        }

        public async Task EnsureAdminExistsAsync()
        {
            if (!_tursoAvailable) return;
            var result = await _tursoService.QueryAsync("SELECT * FROM Users WHERE Username = 'admin'");
            var admin = ParseUserFromJson(result);

            if (admin == null)
            {
                var newAdmin = new User
                {
                    Id = 1,
                    Username = "admin",
                    Email = "chris_hopper@qq.com",
                    PasswordHash = "AQAAAAIAAYagAAAAEJ4Zj6zVqZMjSx5k5r5WYg==",
                    IsEmailVerified = true,
                    IsAdmin = true,
                    IsApproved = true,
                    IsBanned = false,
                    IsDeleted = false,
                    IsAvatarApproved = true,
                    IsRestricted = false,
                    CreatedAt = DateTime.Now
                };
                await AddUserAsync(newAdmin);
                Console.WriteLine("✅ 管理员账号已创建到 Turso");
            }
            else
            {
                Console.WriteLine("✅ 管理员账号已存在于 Turso");
            }
        }

        // ============================================================
        // 博客相关（保持不变）
        // ============================================================

        public async Task AddBlogAsync(Blog blog)
        {
            if (!_tursoAvailable) return;

            var maxIdResult = await _tursoService.QueryAsync("SELECT MAX(Id) as MaxId FROM Blogs");
            var maxId = ParseMaxId(maxIdResult);
            blog.Id = maxId + 1;

            var sql = $@"INSERT INTO Blogs (
                Id, Title, Content, Summary, PublishDate, CoverImageUrl, LikeCount
            ) VALUES (
                {blog.Id}, '{EscapeSql(blog.Title)}', '{EscapeSql(blog.Content)}',
                '{EscapeSql(blog.Summary)}', '{blog.PublishDate:yyyy-MM-dd HH:mm:ss}',
                {(string.IsNullOrEmpty(blog.CoverImageUrl) ? "NULL" : $"'{EscapeSql(blog.CoverImageUrl)}'")},
                {blog.LikeCount}
            )";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 博客 {blog.Title} 已写入 Turso");
        }

        public async Task<List<Blog>> GetBlogsAsync()
        {
            if (!_tursoAvailable) return new List<Blog>();
            var result = await _tursoService.QueryAsync("SELECT * FROM Blogs ORDER BY PublishDate DESC");
            return ParseBlogListFromJson(result);
        }

        public async Task<Blog?> GetBlogByIdAsync(int id)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM Blogs WHERE Id = {id}");
            return ParseBlogFromJson(result);
        }

        public async Task UpdateBlogAsync(Blog blog)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE Blogs SET
                Title = '{EscapeSql(blog.Title)}',
                Content = '{EscapeSql(blog.Content)}',
                Summary = '{EscapeSql(blog.Summary)}',
                PublishDate = '{blog.PublishDate:yyyy-MM-dd HH:mm:ss}',
                CoverImageUrl = {(string.IsNullOrEmpty(blog.CoverImageUrl) ? "NULL" : $"'{EscapeSql(blog.CoverImageUrl)}'")},
                LikeCount = {blog.LikeCount}
            WHERE Id = {blog.Id}";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 博客 {blog.Title} 已更新到 Turso");
        }

        public async Task DeleteBlogAsync(int id)
        {
            if (!_tursoAvailable) return;
            await _tursoService.ExecuteSqlAsync($"DELETE FROM Blogs WHERE Id = {id}");
            Console.WriteLine($"✅ 博客 {id} 已从 Turso 删除");
        }

        public async Task AddBlogLikeAsync(int blogId, int userId)
        {
            if (!_tursoAvailable) return;
            var sql = $@"INSERT INTO BlogLikes (BlogId, UserId, CreateTime) VALUES ({blogId}, {userId}, '{DateTime.Now:yyyy-MM-dd HH:mm:ss}')";
            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 博客点赞已同步: BlogId={blogId}, UserId={userId}");
        }

        public async Task DeleteBlogLikeAsync(int blogId, int userId)
        {
            if (!_tursoAvailable) return;
            var sql = $@"DELETE FROM BlogLikes WHERE BlogId = {blogId} AND UserId = {userId}";
            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 博客取消点赞已同步: BlogId={blogId}, UserId={userId}");
        }

        // ============================================================
        // 留言相关（保持不变）
        // ============================================================

        public async Task AddMessageAsync(Message message)
        {
            if (!_tursoAvailable) return;

            var maxIdResult = await _tursoService.QueryAsync("SELECT MAX(Id) as MaxId FROM Messages");
            var maxId = ParseMaxId(maxIdResult);
            message.Id = maxId + 1;

            var sql = $@"INSERT INTO Messages (
                Id, UserId, VisitorName, Email, Content, CreateTime,
                IsApproved, LikeCount, AdminReply, AdminReplyTime, ReportCount, IsReported
            ) VALUES (
                {message.Id}, {message.UserId}, '{EscapeSql(message.VisitorName)}',
                '{EscapeSql(message.Email)}', '{EscapeSql(message.Content)}',
                '{message.CreateTime:yyyy-MM-dd HH:mm:ss}',
                {(message.IsApproved ? 1 : 0)}, {message.LikeCount},
                {(string.IsNullOrEmpty(message.AdminReply) ? "NULL" : $"'{EscapeSql(message.AdminReply)}'")},
                {(message.AdminReplyTime.HasValue ? $"'{message.AdminReplyTime.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                {message.ReportCount}, {(message.IsReported ? 1 : 0)}
            )";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 留言已写入 Turso");
        }

        public async Task<List<Message>> GetMessagesAsync()
        {
            if (!_tursoAvailable) return new List<Message>();
            var result = await _tursoService.QueryAsync("SELECT * FROM Messages ORDER BY CreateTime DESC");
            return ParseMessageListFromJson(result);
        }

        public async Task<Message?> GetMessageByIdAsync(int id)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM Messages WHERE Id = {id}");
            return ParseMessageFromJson(result);
        }

        public async Task UpdateMessageAsync(Message message)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE Messages SET
                UserId = {message.UserId},
                VisitorName = '{EscapeSql(message.VisitorName)}',
                Email = '{EscapeSql(message.Email)}',
                Content = '{EscapeSql(message.Content)}',
                IsApproved = {(message.IsApproved ? 1 : 0)},
                LikeCount = {message.LikeCount},
                AdminReply = {(string.IsNullOrEmpty(message.AdminReply) ? "NULL" : $"'{EscapeSql(message.AdminReply)}'")},
                AdminReplyTime = {(message.AdminReplyTime.HasValue ? $"'{message.AdminReplyTime.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                ReportCount = {message.ReportCount},
                IsReported = {(message.IsReported ? 1 : 0)}
            WHERE Id = {message.Id}";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 留言已更新到 Turso");
        }

        public async Task DeleteMessageAsync(int id)
        {
            if (!_tursoAvailable) return;
            await _tursoService.ExecuteSqlAsync($"DELETE FROM Messages WHERE Id = {id}");
            Console.WriteLine($"✅ 留言 {id} 已从 Turso 删除");
        }

        public async Task AddMessageLikeAsync(int messageId, int userId)
        {
            if (!_tursoAvailable) return;
            var sql = $@"INSERT INTO MessageLikes (MessageId, UserId, CreateTime) VALUES ({messageId}, {userId}, '{DateTime.Now:yyyy-MM-dd HH:mm:ss}')";
            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 留言点赞已同步: MessageId={messageId}, UserId={userId}");
        }

        public async Task DeleteMessageLikeAsync(int messageId, int userId)
        {
            if (!_tursoAvailable) return;
            var sql = $@"DELETE FROM MessageLikes WHERE MessageId = {messageId} AND UserId = {userId}";
            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 留言取消点赞已同步: MessageId={messageId}, UserId={userId}");
        }

        // ============================================================
        // ContactRequest 相关（保持不变）
        // ============================================================

        public async Task<List<ContactRequest>> GetContactRequestsAsync()
        {
            if (!_tursoAvailable) return new List<ContactRequest>();
            var result = await _tursoService.QueryAsync("SELECT * FROM ContactRequests ORDER BY RequestTime DESC");
            return ParseContactRequestListFromJson(result);
        }

        public async Task<ContactRequest?> GetContactRequestByIdAsync(int id)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM ContactRequests WHERE Id = {id}");
            return ParseContactRequestFromJson(result);
        }

        public async Task UpdateContactRequestAsync(ContactRequest request)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE ContactRequests SET
                IsUsed = {(request.IsUsed ? 1 : 0)},
                UsedTime = {(request.UsedTime.HasValue ? $"'{request.UsedTime.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                UsedBy = {(string.IsNullOrEmpty(request.UsedBy) ? "NULL" : $"'{EscapeSql(request.UsedBy)}'")}
            WHERE Id = {request.Id}";

            await _tursoService.ExecuteSqlAsync(sql);
        }

        public async Task AddContactRequestAsync(ContactRequest request)
        {
            if (!_tursoAvailable) return;

            var maxIdResult = await _tursoService.QueryAsync("SELECT MAX(Id) as MaxId FROM ContactRequests");
            var maxId = ParseMaxId(maxIdResult);
            request.Id = maxId + 1;

            var sql = $@"INSERT INTO ContactRequests (
                Id, Platform, AuthorizationCode, HowKnowMe, Identity,
                Relationship, Remarks, UserId, Username, UserEmail,
                RequestTime, IsApproved, IsUsed
            ) VALUES (
                {request.Id}, '{EscapeSql(request.Platform)}',
                '{EscapeSql(request.AuthorizationCode)}',
                '{EscapeSql(request.HowKnowMe)}', '{EscapeSql(request.Identity)}',
                '{EscapeSql(request.Relationship)}', '{EscapeSql(request.Remarks)}',
                {request.UserId}, '{EscapeSql(request.Username)}',
                '{EscapeSql(request.UserEmail)}',
                '{request.RequestTime:yyyy-MM-dd HH:mm:ss}',
                {(request.IsApproved ? 1 : 0)},
                {(request.IsUsed ? 1 : 0)}
            )";

            await _tursoService.ExecuteSqlAsync(sql);
        }

        // ============================================================
        // AboutMe 相关（保持不变）
        // ============================================================

        public async Task<List<AboutMe>> GetAboutMeAsync()
        {
            if (!_tursoAvailable) return new List<AboutMe>();
            var result = await _tursoService.QueryAsync("SELECT * FROM AboutMeContents ORDER BY SortOrder");
            return ParseAboutMeListFromJson(result);
        }

        public async Task UpdateAboutMeAsync(AboutMe section)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE AboutMeContents SET
                Content = '{EscapeSql(section.Content)}',
                UpdatedAt = '{section.UpdatedAt:yyyy-MM-dd HH:mm:ss}'
            WHERE Id = {section.Id}";

            await _tursoService.ExecuteSqlAsync(sql);
        }

        public async Task AddAboutMeAsync(AboutMe section)
        {
            if (!_tursoAvailable) return;

            var maxIdResult = await _tursoService.QueryAsync("SELECT MAX(Id) as MaxId FROM AboutMeContents");
            var maxId = ParseMaxId(maxIdResult);
            section.Id = maxId + 1;

            var sql = $@"INSERT INTO AboutMeContents (
                Id, SectionKey, Title, Content, Icon, SortOrder, UpdatedAt
            ) VALUES (
                {section.Id}, '{EscapeSql(section.SectionKey)}',
                '{EscapeSql(section.Title)}', '{EscapeSql(section.Content)}',
                {(string.IsNullOrEmpty(section.Icon) ? "NULL" : $"'{EscapeSql(section.Icon)}'")},
                {section.SortOrder}, '{section.UpdatedAt:yyyy-MM-dd HH:mm:ss}'
            )";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ AboutMe {section.SectionKey} 已写入 Turso");
        }

        // ============================================================
        // 通知相关（保持不变）
        // ============================================================

        public async Task AddNotificationAsync(Notification notification)
        {
            if (!_tursoAvailable)
            {
                await AddLocalNotificationAsync(notification);
                return;
            }

            var maxIdResult = await _tursoService.QueryAsync("SELECT MAX(Id) as MaxId FROM Notifications");
            var maxId = ParseMaxId(maxIdResult);
            notification.Id = maxId + 1;
            var attachmentsJson = SerializeNotificationAttachments(notification.Attachments);

            var sql = $@"INSERT INTO Notifications (
                Id, UserId, Title, Message, Type, IsRead, CreatedAt, FeatureKey, ActionUrl, ActionLabel, AttachmentsJson
            ) VALUES (
                {notification.Id}, {notification.UserId}, '{EscapeSql(notification.Title)}',
                '{EscapeSql(notification.Message)}', '{EscapeSql(notification.Type)}',
                {(notification.IsRead ? 1 : 0)}, '{notification.CreatedAt:yyyy-MM-dd HH:mm:ss}',
                {(string.IsNullOrWhiteSpace(notification.FeatureKey) ? "NULL" : $"'{EscapeSql(notification.FeatureKey)}'")},
                {(string.IsNullOrWhiteSpace(notification.ActionUrl) ? "NULL" : $"'{EscapeSql(notification.ActionUrl)}'")},
                {(string.IsNullOrWhiteSpace(notification.ActionLabel) ? "NULL" : $"'{EscapeSql(notification.ActionLabel)}'")},
                {(attachmentsJson == null ? "NULL" : $"'{EscapeSql(attachmentsJson)}'")}
            )";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 通知已添加: {notification.Title}");
        }

        public async Task<List<Notification>> GetNotificationsByUserIdAsync(int userId)
        {
            if (!_tursoAvailable)
            {
                await _localNotificationLock.WaitAsync();
                try
                {
                    var local = await LoadLocalNotificationsAsync();
                    return local.Where(n => n.UserId == userId)
                        .OrderByDescending(n => n.CreatedAt).ThenByDescending(n => n.Id).ToList();
                }
                finally { _localNotificationLock.Release(); }
            }
            var result = await _tursoService.QueryAsync($"SELECT * FROM Notifications WHERE UserId = {userId} ORDER BY CreatedAt DESC");
            return ParseNotificationListFromJson(result);
        }

        public async Task<Notification?> GetNotificationByIdAsync(int id)
        {
            if (!_tursoAvailable)
            {
                await _localNotificationLock.WaitAsync();
                try
                {
                    var local = await LoadLocalNotificationsAsync();
                    return local.FirstOrDefault(n => n.Id == id);
                }
                finally { _localNotificationLock.Release(); }
            }
            var result = await _tursoService.QueryAsync($"SELECT * FROM Notifications WHERE Id = {id} LIMIT 1");
            return ParseNotificationListFromJson(result).FirstOrDefault();
        }

        public async Task<List<Notification>> GetAllNotificationsAsync()
        {
            if (!_tursoAvailable)
            {
                await _localNotificationLock.WaitAsync();
                try
                {
                    var local = await LoadLocalNotificationsAsync();
                    return local.OrderByDescending(n => n.CreatedAt).ThenByDescending(n => n.Id).ToList();
                }
                finally { _localNotificationLock.Release(); }
            }
            var result = await _tursoService.QueryAsync("SELECT * FROM Notifications ORDER BY CreatedAt DESC");
            return ParseNotificationListFromJson(result);
        }

        public async Task MarkNotificationAsReadAsync(int id)
        {
            if (!_tursoAvailable)
            {
                await _localNotificationLock.WaitAsync();
                try
                {
                    var local = await LoadLocalNotificationsAsync();
                    var item = local.FirstOrDefault(n => n.Id == id);
                    if (item != null && !item.IsRead)
                    {
                        item.IsRead = true;
                        await SaveLocalNotificationsAsync(local);
                    }
                }
                finally { _localNotificationLock.Release(); }
                return;
            }
            await _tursoService.ExecuteSqlAsync($"UPDATE Notifications SET IsRead = 1 WHERE Id = {id}");
            Console.WriteLine($"✅ 通知 {id} 已标记为已读");
        }

        /// <summary>删除一条通知，并返回被删除的记录（供调用方清理附件文件）。</summary>
        public async Task<Notification?> DeleteNotificationAsync(int id)
        {
            if (!_tursoAvailable)
            {
                await _localNotificationLock.WaitAsync();
                Notification? removed = null;
                try
                {
                    var local = await LoadLocalNotificationsAsync();
                    removed = local.FirstOrDefault(n => n.Id == id);
                    if (removed != null)
                    {
                        local.RemoveAll(n => n.Id == id);
                        await SaveLocalNotificationsAsync(local);
                    }
                }
                finally { _localNotificationLock.Release(); }
                return removed;
            }
            var existing = await GetNotificationByIdAsync(id);
            await _tursoService.ExecuteSqlAsync($"DELETE FROM Notifications WHERE Id = {id}");
            Console.WriteLine($"✅ 通知 {id} 已删除");
            return existing;
        }

        /// <summary>清空全部通知，并返回清空前的记录（供调用方清理附件文件）。</summary>
        public async Task<List<Notification>> ClearAllNotificationsAsync()
        {
            if (!_tursoAvailable)
            {
                await _localNotificationLock.WaitAsync();
                List<Notification> removed;
                try
                {
                    removed = await LoadLocalNotificationsAsync();
                    await SaveLocalNotificationsAsync(new List<Notification>());
                }
                finally { _localNotificationLock.Release(); }
                Console.WriteLine("✅ 本地通知已清空");
                return removed;
            }
            var existing = await GetAllNotificationsAsync();
            await _tursoService.ExecuteSqlAsync("DELETE FROM Notifications");
            Console.WriteLine($"✅ 所有通知已清空");
            return existing;
        }

        // ---------------- 本地开发/演示的通知存储 ----------------
        // 生产环境配置 Turso 后不会走到这里；本地则落到 App_Data/local-notifications.json，
        // 这样管理员的新功能通知、铃铛红点与 /Home/Notifications 在没有 Turso 时也能完整工作。
        private async Task AddLocalNotificationAsync(Notification notification)
        {
            await _localNotificationLock.WaitAsync();
            try
            {
                var list = await LoadLocalNotificationsAsync();
                notification.Id = list.Count == 0 ? 1 : list.Max(n => n.Id) + 1;
                if (notification.CreatedAt == default) notification.CreatedAt = DateTime.Now;
                list.Add(notification);
                await SaveLocalNotificationsAsync(list);
                Console.WriteLine($"✅ 本地通知已添加: [{notification.FeatureKey ?? "legacy"}] {notification.Title} → 用户 {notification.UserId}");
            }
            finally { _localNotificationLock.Release(); }
        }

        private async Task<List<Notification>> LoadLocalNotificationsAsync()
        {
            try
            {
                if (!File.Exists(_localNotificationPath)) return new List<Notification>();
                var json = await File.ReadAllTextAsync(_localNotificationPath);
                if (string.IsNullOrWhiteSpace(json)) return new List<Notification>();
                var list = JsonSerializer.Deserialize<List<Notification>>(json, _localNotificationJson) ?? new List<Notification>();
                foreach (var notification in list)
                {
                    if (notification.Attachments == null) notification.Attachments = new List<NotificationAttachment>();
                }
                return list;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 读取本地通知失败: {ex.Message}");
                return new List<Notification>();
            }
        }

        private async Task SaveLocalNotificationsAsync(List<Notification> list)
        {
            try
            {
                var directory = Path.GetDirectoryName(_localNotificationPath);
                if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
                var json = JsonSerializer.Serialize(list, _localNotificationJson);
                var temp = _localNotificationPath + ".tmp";
                await File.WriteAllTextAsync(temp, json);
                File.Move(temp, _localNotificationPath, true);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 保存本地通知失败: {ex.Message}");
            }
        }

        // ============================================================
        // 网站版本 / 更新日志相关
        // ============================================================

        public async Task AddSiteVersionAsync(SiteVersion version)
        {
            if (!_tursoAvailable) return;

            var maxIdResult = await _tursoService.QueryAsync("SELECT MAX(Id) as MaxId FROM SiteVersions");
            var maxId = ParseMaxId(maxIdResult);
            version.Id = maxId + 1;

            var sql = $@"INSERT INTO SiteVersions (
                Id, Version, Title, Notes, NotifyStatus, ReleaseDate, NotifiedAt, CreatedAt
            ) VALUES (
                {version.Id}, '{EscapeSql(version.Version)}', '{EscapeSql(version.Title)}',
                '{EscapeSql(version.Notes)}', '{EscapeSql(version.NotifyStatus)}',
                '{version.ReleaseDate:yyyy-MM-dd HH:mm:ss}',
                {(version.NotifiedAt.HasValue ? $"'{version.NotifiedAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                '{version.CreatedAt:yyyy-MM-dd HH:mm:ss}'
            )";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 版本 {version.Version} 已写入 Turso");
        }

        public async Task<List<SiteVersion>> GetSiteVersionsAsync()
        {
            if (!_tursoAvailable) return new List<SiteVersion>();
            var result = await _tursoService.QueryAsync("SELECT * FROM SiteVersions ORDER BY ReleaseDate DESC, Id DESC");
            return ParseSiteVersionList(result);
        }

        public async Task<SiteVersion?> GetSiteVersionByIdAsync(int id)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM SiteVersions WHERE Id = {id}");
            return ParseSiteVersion(result);
        }

        public async Task<SiteVersion?> GetLatestSiteVersionAsync()
        {
            var list = await GetSiteVersionsAsync();
            return list.FirstOrDefault();
        }

        public async Task UpdateSiteVersionAsync(SiteVersion version)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE SiteVersions SET
                Version = '{EscapeSql(version.Version)}',
                Title = '{EscapeSql(version.Title)}',
                Notes = '{EscapeSql(version.Notes)}',
                NotifyStatus = '{EscapeSql(version.NotifyStatus)}',
                ReleaseDate = '{version.ReleaseDate:yyyy-MM-dd HH:mm:ss}',
                NotifiedAt = {(version.NotifiedAt.HasValue ? $"'{version.NotifiedAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")}
            WHERE Id = {version.Id}";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 版本 {version.Version} 已更新");
        }

        public async Task DeleteSiteVersionAsync(int id)
        {
            if (!_tursoAvailable) return;
            await _tursoService.ExecuteSqlAsync($"DELETE FROM SiteVersions WHERE Id = {id}");
            Console.WriteLine($"✅ 版本 {id} 已删除");
        }

        // ============================================================
        // 题库管理（保持不变）
        // ============================================================

        public async Task<List<BankQuestion>> GetAllBankQuestionsAsync()
        {
            if (!_tursoAvailable) return new List<BankQuestion>();
            var result = await _tursoService.QueryAsync("SELECT * FROM DailyQuestionBank ORDER BY Id DESC");
            return ParseBankQuestionList(result);
        }

        public async Task<BankQuestion?> GetBankQuestionByIdAsync(int id)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM DailyQuestionBank WHERE Id = {id}");
            return ParseBankQuestion(result);
        }

        public async Task AddBankQuestionAsync(BankQuestion question)
        {
            if (!_tursoAvailable) return;

            var maxIdResult = await _tursoService.QueryAsync("SELECT MAX(Id) as MaxId FROM DailyQuestionBank");
            var maxId = ParseMaxId(maxIdResult);
            question.Id = maxId + 1;

            var sql = $@"INSERT INTO DailyQuestionBank (
                Id, Question, Answer, Pinyin, Hint, Difficulty, Category, IsActive, CreatedAt
            ) VALUES (
                {question.Id}, '{EscapeSql(question.Question)}', '{EscapeSql(question.Answer)}',
                '{EscapeSql(question.Pinyin)}',
                {(string.IsNullOrEmpty(question.Hint) ? "NULL" : $"'{EscapeSql(question.Hint)}'")},
                {question.Difficulty}, '{EscapeSql(question.Category)}',
                {(question.IsActive ? 1 : 0)}, '{question.CreatedAt:yyyy-MM-dd HH:mm:ss}'
            )";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 题目已添加到题库: {question.Question} (ID: {question.Id})");
        }

        public async Task ToggleQuestionStatusAsync(int id, bool enable)
        {
            if (!_tursoAvailable) return;
            await _tursoService.ExecuteSqlAsync($"UPDATE DailyQuestionBank SET IsActive = {(enable ? 1 : 0)} WHERE Id = {id}");
        }

        public async Task DeleteBankQuestionAsync(int id)
        {
            if (!_tursoAvailable) return;
            await _tursoService.ExecuteSqlAsync($"DELETE FROM DailyQuestionBank WHERE Id = {id}");
        }

        // ============================================================
        // 公开方法
        // ============================================================

        public async Task<string> QueryAsync(string sql)
        {
            if (!_tursoAvailable) return "{}";
            return await _tursoService.QueryAsync(sql);
        }

        public async Task<bool> ExecuteSqlAsync(string sql)
        {
            if (!_tursoAvailable) return false;
            return await _tursoService.ExecuteSqlAsync(sql);
        }

        // ============================================================
        // 游戏统计（保持不变）
        // ============================================================

        public async Task<UserGameStats?> GetUserGameStatsAsync(int userId)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM UserGameStats WHERE UserId = {userId}");
            return ParseUserGameStats(result);
        }

        public async Task<List<UserGameStats>> GetAllUserGameStatsAsync()
        {
            if (!_tursoAvailable) return new List<UserGameStats>();
            var result = await _tursoService.QueryAsync("SELECT * FROM UserGameStats ORDER BY TotalPoints DESC");
            return ParseUserGameStatsList(result);
        }

        public async Task AddUserGameStatsAsync(UserGameStats stats)
        {
            if (!_tursoAvailable) return;

            var sql = $@"INSERT INTO UserGameStats (
                UserId, TotalPoints, MaxCombo, MaxLevel, GamesPlayed, UpdatedAt
            ) VALUES (
                {stats.UserId}, {stats.TotalPoints}, {stats.MaxCombo},
                {stats.MaxLevel}, {stats.GamesPlayed}, '{stats.UpdatedAt:yyyy-MM-dd HH:mm:ss}'
            )";

            await _tursoService.ExecuteSqlAsync(sql);
        }

        public async Task UpdateUserGameStatsAsync(UserGameStats stats)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE UserGameStats SET
                TotalPoints = {stats.TotalPoints},
                MaxCombo = {stats.MaxCombo},
                MaxLevel = {stats.MaxLevel},
                GamesPlayed = {stats.GamesPlayed},
                UpdatedAt = '{stats.UpdatedAt:yyyy-MM-dd HH:mm:ss}'
            WHERE UserId = {stats.UserId}";

            await _tursoService.ExecuteSqlAsync(sql);
        }

        // ============================================================
        // 验证大闯关统计（保持不变）
        // ============================================================

        public async Task<VerifyGameStat?> GetVerifyGameStatAsync(int userId)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM VerifyGameStats WHERE UserId = {userId}");
            return ParseVerifyGameStat(result);
        }

        public async Task<List<VerifyGameStat>> GetAllVerifyGameStatsAsync()
        {
            if (!_tursoAvailable) return new List<VerifyGameStat>();
            var result = await _tursoService.QueryAsync("SELECT * FROM VerifyGameStats ORDER BY TotalScore DESC");
            return ParseVerifyGameStatList(result);
        }

        public async Task AddVerifyGameStatAsync(VerifyGameStat stat)
        {
            if (!_tursoAvailable) return;

            var maxIdResult = await _tursoService.QueryAsync("SELECT MAX(Id) as MaxId FROM VerifyGameStats");
            var maxId = ParseMaxId(maxIdResult);
            stat.Id = maxId + 1;

            var sql = $@"INSERT INTO VerifyGameStats (
                Id, UserId, TotalScore, MaxCombo, MaxLevel, GamesPlayed, UpdatedAt
            ) VALUES (
                {stat.Id}, {stat.UserId}, {stat.TotalScore}, {stat.MaxCombo},
                {stat.MaxLevel}, {stat.GamesPlayed}, '{stat.UpdatedAt:yyyy-MM-dd HH:mm:ss}'
            )";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 验证大闯关统计已创建: UserId={stat.UserId}, Score={stat.TotalScore}");
        }

        public async Task UpdateVerifyGameStatAsync(VerifyGameStat stat)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE VerifyGameStats SET
                TotalScore = {stat.TotalScore},
                MaxCombo = {stat.MaxCombo},
                MaxLevel = {stat.MaxLevel},
                GamesPlayed = {stat.GamesPlayed},
                UpdatedAt = '{stat.UpdatedAt:yyyy-MM-dd HH:mm:ss}'
            WHERE UserId = {stat.UserId}";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 验证大闯关统计已更新: UserId={stat.UserId}, Score={stat.TotalScore}");
        }

        // ============================================================
        // 游戏会话相关（保持不变）
        // ============================================================

        public async Task AddGameSessionAsync(GameSession session)
        {
            if (!_tursoAvailable) return;

            var sql = $@"INSERT INTO GameSessions (
                UserId, SessionId, StartTime, EndTime, TotalScore, FinalScore,
                PassedCount, MaxCombo, CheatCount, MicEnabled, CamEnabled,
                PenaltyMic, PenaltyCam, IsCompleted, Status
            ) VALUES (
                {session.UserId}, '{session.SessionId}', '{session.StartTime:yyyy-MM-dd HH:mm:ss}',
                {(session.EndTime.HasValue ? $"'{session.EndTime.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                {session.TotalScore}, {session.FinalScore}, {session.PassedCount},
                {session.MaxCombo}, {session.CheatCount}, {(session.MicEnabled ? 1 : 0)},
                {(session.CamEnabled ? 1 : 0)}, {session.PenaltyMic}, {session.PenaltyCam},
                {(session.IsCompleted ? 1 : 0)}, '{session.Status}'
            )";

            await _tursoService.ExecuteSqlAsync(sql);
        }

        public async Task<GameSession?> GetGameSessionAsync(string sessionId)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM GameSessions WHERE SessionId = '{sessionId}'");
            return ParseGameSession(result);
        }

        public async Task UpdateGameSessionAsync(GameSession session)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE GameSessions SET
                EndTime = {(session.EndTime.HasValue ? $"'{session.EndTime.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                TotalScore = {session.TotalScore},
                FinalScore = {session.FinalScore},
                PassedCount = {session.PassedCount},
                MaxCombo = {session.MaxCombo},
                CheatCount = {session.CheatCount},
                IsCompleted = {(session.IsCompleted ? 1 : 0)},
                Status = '{session.Status}'
            WHERE SessionId = '{session.SessionId}'";

            await _tursoService.ExecuteSqlAsync(sql);
        }

        // ============================================================
        // 答题日志相关（保持不变）
        // ============================================================

        public async Task AddGameAnswerLogAsync(GameAnswerLog log)
        {
            if (!_tursoAvailable) return;

            var sql = $@"INSERT INTO GameAnswerLogs (
                SessionId, UserId, Level, QuestionType, StartTime, SubmitTime,
                ElapsedSeconds, IsCorrect, IsTimeout, CheatDetected, CheatReason,
                PointsEarned, PenaltyApplied
            ) VALUES (
                '{log.SessionId}', {log.UserId}, {log.Level}, '{log.QuestionType}',
                '{log.StartTime:yyyy-MM-dd HH:mm:ss}', '{log.SubmitTime:yyyy-MM-dd HH:mm:ss}',
                {log.ElapsedSeconds:F2}, {(log.IsCorrect ? 1 : 0)}, {(log.IsTimeout ? 1 : 0)},
                {(log.CheatDetected ? 1 : 0)}, {(string.IsNullOrEmpty(log.CheatReason) ? "NULL" : $"'{log.CheatReason}'")},
                {log.PointsEarned}, {log.PenaltyApplied}
            )";

            await _tursoService.ExecuteSqlAsync(sql);
        }

        public async Task<List<GameAnswerLog>> GetGameAnswerLogsAsync(string sessionId)
        {
            if (!_tursoAvailable) return new List<GameAnswerLog>();
            var result = await _tursoService.QueryAsync($"SELECT * FROM GameAnswerLogs WHERE SessionId = '{sessionId}' ORDER BY Id ASC");
            return ParseGameAnswerLogs(result);
        }

        // ============================================================
        // 作弊事件相关（保持不变）
        // ============================================================

        public async Task AddCheatEventAsync(CheatEvent cheatEvent)
        {
            if (!_tursoAvailable) return;

            var sql = $@"INSERT INTO CheatEvents (
                SessionId, UserId, EventType, EventDetail, DetectedAt, PenaltyAmount
            ) VALUES (
                '{cheatEvent.SessionId}', {cheatEvent.UserId}, '{cheatEvent.EventType}',
                {(string.IsNullOrEmpty(cheatEvent.EventDetail) ? "NULL" : $"'{cheatEvent.EventDetail}'")},
                '{cheatEvent.DetectedAt:yyyy-MM-dd HH:mm:ss}', {cheatEvent.PenaltyAmount}
            )";

            await _tursoService.ExecuteSqlAsync(sql);
        }

        // ============================================================
        // ⭐⭐ 资源申请相关 - 完整修复版 ⭐⭐
        // ============================================================

        public async Task AddResourceRequestAsync(ResourceRequest request)
{
    if (!_tursoAvailable)
    {
        Console.WriteLine("❌ Turso 不可用，无法插入数据");
        return;
    }

    // ⭐ 确保 OrderId 不为空
    if (string.IsNullOrEmpty(request.OrderId))
    {
        request.OrderId = $"REQ_{DateTime.Now:yyyyMMddHHmmss}_{request.Id}_{new Random().Next(1000, 9999)}";
        Console.WriteLine($"⚠️ OrderId 为空，已自动生成: {request.OrderId}");
    }

    Console.WriteLine($"💾 开始插入: Id={request.Id}, OrderId={request.OrderId}, CharacterName={request.CharacterName}");

    var sql = $@"INSERT INTO ResourceRequests (
        Id, UserId, UserName, UserEmail, PersonName, Platform1, Platform2, PlatformOther,
        CharacterName, ResourceType, CharacterSetting,
        NovelPreference, ComicPreference, ImagePreference,
        VerifyPlatform, VerifyAccountId, IsFollowVerified, FollowVerifiedAt, FollowVerifyError, VerifyStatus,
        AgreeToBLContent, AgreeToTerms,
        Description, ResourceName, RefundOption, RefundAmount, RefundDeadline, FileUrl,
        OrderId, Amount, PaymentMethod, IsPaid, PaidAt, PaidNote, AdminPaidBy,
        Status, CreatedAt, ProcessedAt,
        FoundTypes, NotFoundTypes, AdminNote, AdminName,
        IpAddress, UserAgent
    ) VALUES (
        {request.Id}, {request.UserId}, '{EscapeSql(request.UserName)}',
        '{EscapeSql(request.UserEmail)}', '{EscapeSql(request.PersonName)}',
        '{EscapeSql(request.Platform1)}', '{EscapeSql(request.Platform2)}',
        {(string.IsNullOrEmpty(request.PlatformOther) ? "NULL" : $"'{EscapeSql(request.PlatformOther)}'")},
        '{EscapeSql(request.CharacterName)}', '{request.ResourceType}',
        '{request.CharacterSetting}',
        '{request.NovelPreference}', '{request.ComicPreference}', '{request.ImagePreference}',
        '{EscapeSql(request.VerifyPlatform)}', '{EscapeSql(request.VerifyAccountId)}',
        {(request.IsFollowVerified ? 1 : 0)},
        {(request.FollowVerifiedAt.HasValue ? $"'{request.FollowVerifiedAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
        {(string.IsNullOrEmpty(request.FollowVerifyError) ? "NULL" : $"'{EscapeSql(request.FollowVerifyError)}'")},
        '{request.VerifyStatus}',
        {(request.AgreeToBLContent ? 1 : 0)}, {(request.AgreeToTerms ? 1 : 0)},
        '{EscapeSql(request.Description)}', '{EscapeSql(request.ResourceName)}',
        '{request.RefundOption}', {request.RefundAmount},
        {(request.RefundDeadline.HasValue ? $"'{request.RefundDeadline.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
        '{EscapeSql(request.FileUrl)}',
        '{EscapeSql(request.OrderId)}', {request.Amount},
        '{EscapeSql(request.PaymentMethod)}',
        {(request.IsPaid ? 1 : 0)},
        {(request.PaidAt.HasValue ? $"'{request.PaidAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
        {(string.IsNullOrEmpty(request.PaidNote) ? "NULL" : $"'{EscapeSql(request.PaidNote)}'")},
        {(string.IsNullOrEmpty(request.AdminPaidBy) ? "NULL" : $"'{EscapeSql(request.AdminPaidBy)}'")},
        '{request.Status}', '{request.CreatedAt:yyyy-MM-dd HH:mm:ss}',
        {(request.ProcessedAt.HasValue ? $"'{request.ProcessedAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
        '{EscapeSql(request.FoundTypes)}', '{EscapeSql(request.NotFoundTypes)}',
        '{EscapeSql(request.AdminNote)}', '{EscapeSql(request.AdminName)}',
        '{EscapeSql(request.IpAddress)}', '{EscapeSql(request.UserAgent)}'
    )";

    Console.WriteLine($"📝 SQL 前200字符: {sql.Substring(0, Math.Min(200, sql.Length))}...");

    // ⭐ 直接调用 TursoService 执行，并获取详细结果
    try
    {
        var result = await _tursoService.ExecuteSqlAsync(sql);
        if (result)
        {
            Console.WriteLine($"✅ 资源申请已添加: #{request.Id}, 订单号: {request.OrderId}");
        }
        else
        {
            Console.WriteLine($"❌ ExecuteSqlAsync 返回 false，插入失败");
            // ⭐ 不抛出异常，让调用方知道失败
        }
    }
    catch (Exception ex)
    {
        Console.WriteLine($"❌ 插入异常: {ex.Message}");
        Console.WriteLine($"❌ 堆栈: {ex.StackTrace}");
        throw;
    }
}
        public async Task<ResourceRequest?> GetResourceRequestByIdAsync(int id)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM ResourceRequests WHERE Id = {id}");
            return ParseResourceRequest(result);
        }

        public async Task<ResourceRequest?> GetResourceRequestByOrderIdAsync(string orderId)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM ResourceRequests WHERE OrderId = '{EscapeSql(orderId)}'");
            return ParseResourceRequest(result);
        }

        public async Task<List<ResourceRequest>> GetResourceRequestsByUserIdAsync(int userId)
        {
            if (!_tursoAvailable) return new List<ResourceRequest>();
            var result = await _tursoService.QueryAsync($"SELECT * FROM ResourceRequests WHERE UserId = {userId} ORDER BY CreatedAt DESC");
            return ParseResourceRequestList(result);
        }

        public async Task<List<ResourceRequest>> GetPendingResourceRequestsAsync(int userId)
        {
            if (!_tursoAvailable) return new List<ResourceRequest>();
            var result = await _tursoService.QueryAsync($"SELECT * FROM ResourceRequests WHERE UserId = {userId} AND (Status = 'pending' OR Status = 'processing')");
            return ParseResourceRequestList(result);
        }

        public async Task<List<ResourceRequest>> GetAllResourceRequestsAsync()
        {
            if (!_tursoAvailable) return new List<ResourceRequest>();
            var result = await _tursoService.QueryAsync("SELECT * FROM ResourceRequests ORDER BY CreatedAt DESC");
            return ParseResourceRequestList(result);
        }

        public async Task UpdateResourceRequestAsync(ResourceRequest request)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE ResourceRequests SET
                Status = '{request.Status}',
                FoundTypes = '{EscapeSql(request.FoundTypes)}',
                NotFoundTypes = '{EscapeSql(request.NotFoundTypes)}',
                AdminNote = '{EscapeSql(request.AdminNote)}',
                AdminName = '{EscapeSql(request.AdminName)}',
                ProcessedAt = {(request.ProcessedAt.HasValue ? $"'{request.ProcessedAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                VerifyStatus = '{request.VerifyStatus}',
                IsFollowVerified = {(request.IsFollowVerified ? 1 : 0)},
                FollowVerifyError = {(string.IsNullOrEmpty(request.FollowVerifyError) ? "NULL" : $"'{EscapeSql(request.FollowVerifyError)}'")},
                IsPaid = {(request.IsPaid ? 1 : 0)},
                PaidAt = {(request.PaidAt.HasValue ? $"'{request.PaidAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")},
                PaidNote = {(string.IsNullOrEmpty(request.PaidNote) ? "NULL" : $"'{EscapeSql(request.PaidNote)}'")},
                AdminPaidBy = {(string.IsNullOrEmpty(request.AdminPaidBy) ? "NULL" : $"'{EscapeSql(request.AdminPaidBy)}'")},
                PaymentMethod = '{EscapeSql(request.PaymentMethod)}'
            WHERE Id = {request.Id}";

            await _tursoService.ExecuteSqlAsync(sql);
        }

        public async Task DeleteResourceRequestAsync(int id)
        {
            if (!_tursoAvailable) return;
            await _tursoService.ExecuteSqlAsync($"DELETE FROM ResourceRequests WHERE Id = {id}");
        }

        public async Task ConfirmPaymentAsync(int requestId, string adminName, string? note = null)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE ResourceRequests SET
                IsPaid = 1,
                PaidAt = '{DateTime.Now:yyyy-MM-dd HH:mm:ss}',
                AdminPaidBy = '{EscapeSql(adminName)}',
                PaidNote = {(string.IsNullOrEmpty(note) ? "NULL" : $"'{EscapeSql(note)}'")},
                Status = 'paid'
            WHERE Id = {requestId}";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 支付已确认: #{requestId}, 管理员: {adminName}");
        }

        // ============================================================
        // 网站反馈 / 异常记录相关
        // ============================================================

        public async Task AddFeedbackReportAsync(FeedbackReport report)
        {
            if (!_tursoAvailable) return;

            var maxIdResult = await _tursoService.QueryAsync("SELECT MAX(Id) as MaxId FROM FeedbackReports");
            var maxId = ParseMaxId(maxIdResult);
            report.Id = maxId + 1;

            var sql = $@"INSERT INTO FeedbackReports (
                Id, Type, Source, Message, StackTrace, UserAgent,
                UserId, Username, Status, AdminNote, CreatedAt, ResolvedAt
            ) VALUES (
                {report.Id}, '{EscapeSql(report.Type)}', '{EscapeSql(report.Source)}',
                '{EscapeSql(report.Message)}', '{EscapeSql(report.StackTrace)}',
                '{EscapeSql(report.UserAgent)}',
                {(report.UserId.HasValue ? report.UserId.Value.ToString() : "NULL")},
                '{EscapeSql(report.Username)}', '{EscapeSql(report.Status)}',
                '{EscapeSql(report.AdminNote)}', '{report.CreatedAt:yyyy-MM-dd HH:mm:ss}',
                {(report.ResolvedAt.HasValue ? $"'{report.ResolvedAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")}
            )";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 反馈已写入 Turso: #{report.Id} ({report.Type})");
        }

        public async Task<List<FeedbackReport>> GetFeedbackReportsAsync()
        {
            if (!_tursoAvailable) return new List<FeedbackReport>();
            var result = await _tursoService.QueryAsync("SELECT * FROM FeedbackReports ORDER BY Id DESC");
            return ParseFeedbackListFromJson(result);
        }

        public async Task<FeedbackReport?> GetFeedbackReportByIdAsync(int id)
        {
            if (!_tursoAvailable) return null;
            var result = await _tursoService.QueryAsync($"SELECT * FROM FeedbackReports WHERE Id = {id}");
            return ParseFeedbackFromJson(result);
        }

        public async Task UpdateFeedbackReportAsync(FeedbackReport report)
        {
            if (!_tursoAvailable) return;

            var sql = $@"UPDATE FeedbackReports SET
                Status = '{EscapeSql(report.Status)}',
                AdminNote = '{EscapeSql(report.AdminNote)}',
                ResolvedAt = {(report.ResolvedAt.HasValue ? $"'{report.ResolvedAt.Value:yyyy-MM-dd HH:mm:ss}'" : "NULL")}
            WHERE Id = {report.Id}";

            await _tursoService.ExecuteSqlAsync(sql);
            Console.WriteLine($"✅ 反馈 #{report.Id} 状态已更新为 {report.Status}");
        }

        public async Task DeleteFeedbackReportAsync(int id)
        {
            if (!_tursoAvailable) return;
            await _tursoService.ExecuteSqlAsync($"DELETE FROM FeedbackReports WHERE Id = {id}");
            Console.WriteLine($"✅ 反馈 {id} 已删除");
        }

        private FeedbackReport? ParseFeedbackFromJson(string json)
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;
                if (!root.TryGetProperty("results", out var results) || results.GetArrayLength() == 0) return null;
                var firstResult = results[0];
                if (!firstResult.TryGetProperty("response", out var response) || !response.TryGetProperty("result", out var result)) return null;
                if (!result.TryGetProperty("rows", out var rows) || rows.GetArrayLength() == 0) return null;

                var row = rows[0];
                var cols = result.GetProperty("cols");
                if (row.ValueKind != JsonValueKind.Array) return null;

                var report = new FeedbackReport();
                for (int i = 0; i < cols.GetArrayLength(); i++)
                {
                    var colName = cols[i].GetProperty("name").GetString();
                    var element = row[i];
                    switch (colName)
                    {
                        case "Id": report.Id = GetIntFromRow(element); break;
                        case "Type": report.Type = GetStringFromRow(element); break;
                        case "Source": report.Source = GetStringFromRow(element); break;
                        case "Message": report.Message = GetStringFromRow(element); break;
                        case "StackTrace": report.StackTrace = GetStringFromRow(element); break;
                        case "UserAgent": report.UserAgent = GetStringFromRow(element); break;
                        case "UserId": report.UserId = GetIntFromRow(element); if (report.UserId == 0) report.UserId = null; break;
                        case "Username": report.Username = GetStringFromRow(element); break;
                        case "Status": report.Status = GetStringFromRow(element); break;
                        case "AdminNote": report.AdminNote = GetStringFromRow(element); break;
                        case "CreatedAt": report.CreatedAt = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                        case "ResolvedAt": report.ResolvedAt = GetDateTimeFromRow(element); break;
                    }
                }
                return report;
            }
            catch { return null; }
        }

        private List<FeedbackReport> ParseFeedbackListFromJson(string json)
        {
            var list = new List<FeedbackReport>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;
                if (!root.TryGetProperty("results", out var results) || results.GetArrayLength() == 0) return list;
                var firstResult = results[0];
                if (!firstResult.TryGetProperty("response", out var response) || !response.TryGetProperty("result", out var result)) return list;
                if (!result.TryGetProperty("rows", out var rows) || rows.GetArrayLength() == 0) return list;

                var cols = result.GetProperty("cols");
                for (int r = 0; r < rows.GetArrayLength(); r++)
                {
                    var row = rows[r];
                    if (row.ValueKind != JsonValueKind.Array) continue;

                    var report = new FeedbackReport();
                    for (int i = 0; i < cols.GetArrayLength(); i++)
                    {
                        var colName = cols[i].GetProperty("name").GetString();
                        var element = row[i];
                        switch (colName)
                        {
                            case "Id": report.Id = GetIntFromRow(element); break;
                            case "Type": report.Type = GetStringFromRow(element); break;
                            case "Source": report.Source = GetStringFromRow(element); break;
                            case "Message": report.Message = GetStringFromRow(element); break;
                            case "StackTrace": report.StackTrace = GetStringFromRow(element); break;
                            case "UserAgent": report.UserAgent = GetStringFromRow(element); break;
                            case "UserId": report.UserId = GetIntFromRow(element); if (report.UserId == 0) report.UserId = null; break;
                            case "Username": report.Username = GetStringFromRow(element); break;
                            case "Status": report.Status = GetStringFromRow(element); break;
                            case "AdminNote": report.AdminNote = GetStringFromRow(element); break;
                            case "CreatedAt": report.CreatedAt = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                            case "ResolvedAt": report.ResolvedAt = GetDateTimeFromRow(element); break;
                        }
                    }
                    list.Add(report);
                }
            }
            catch { }
            return list;
        }

        // ============================================================
        // 解析方法
        // ============================================================

        private object? GetValueFromRow(JsonElement element)
        {
            if (element.ValueKind == JsonValueKind.Object)
            {
                if (element.TryGetProperty("value", out var val))
                    return val;
                if (element.TryGetProperty("Value", out var val2))
                    return val2;
                return element;
            }
            return element;
        }

        private int GetIntFromRow(JsonElement element)
        {
            try
            {
                var val = GetValueFromRow(element);
                if (val is JsonElement je)
                {
                    if (je.ValueKind == JsonValueKind.Null) return 0;
                    if (je.ValueKind == JsonValueKind.Number) return je.GetInt32();
                    if (je.ValueKind == JsonValueKind.String)
                    {
                        var str = je.GetString();
                        if (int.TryParse(str, out var result))
                            return result;
                        return 0;
                    }
                    return 0;
                }
                var strVal = val?.ToString();
                if (int.TryParse(strVal, out var result2))
                    return result2;
                return 0;
            }
            catch { return 0; }
        }

        private string GetStringFromRow(JsonElement element)
        {
            try
            {
                var val = GetValueFromRow(element);
                if (val is JsonElement je)
                    return je.ValueKind == JsonValueKind.Null ? "" : je.GetString() ?? "";
                return val?.ToString() ?? "";
            }
            catch { return ""; }
        }

        private bool GetBoolFromRow(JsonElement element)
        {
            try
            {
                var val = GetValueFromRow(element);
                if (val is JsonElement je)
                {
                    if (je.ValueKind == JsonValueKind.Null) return false;
                    if (je.ValueKind == JsonValueKind.True) return true;
                    if (je.ValueKind == JsonValueKind.False) return false;
                    if (je.ValueKind == JsonValueKind.Number) return je.GetInt32() == 1;
                    if (je.ValueKind == JsonValueKind.String)
                    {
                        var str = je.GetString()?.ToLower();
                        return str == "1" || str == "true" || str == "yes";
                    }
                    return false;
                }
                var str2 = val?.ToString()?.ToLower();
                return str2 == "1" || str2 == "true" || str2 == "yes";
            }
            catch { return false; }
        }

        private DateTime? GetDateTimeFromRow(JsonElement element)
        {
            try
            {
                var val = GetStringFromRow(element);
                if (string.IsNullOrEmpty(val)) return null;
                return DateTime.Parse(val);
            }
            catch { return null; }
        }

        private string? GetStringOrNullFromRow(JsonElement element)
        {
            try
            {
                var val = GetValueFromRow(element);
                if (val is JsonElement je)
                {
                    if (je.ValueKind == JsonValueKind.Null) return null;
                    return je.GetString();
                }
                return val?.ToString();
            }
            catch { return null; }
        }

        private int ParseMaxId(string json)
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var row = rows[0];
                            if (row.ValueKind == JsonValueKind.Array && row.GetArrayLength() > 0)
                            {
                                var val = GetValueFromRow(row[0]);
                                if (val is JsonElement je && je.ValueKind != JsonValueKind.Null)
                                {
                                    if (je.ValueKind == JsonValueKind.Number)
                                        return je.GetInt32();
                                    if (je.ValueKind == JsonValueKind.String)
                                        return int.TryParse(je.GetString(), out var parsed) ? parsed : 0;
                                }
                            }
                        }
                    }
                }
                return 0;
            }
            catch { return 0; }
        }

        // ============================================================
        // 解析 User
        // ============================================================

        private User? ParseUserFromJson(string json)
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var row = rows[0];
                            var cols = result.GetProperty("cols");

                            if (row.ValueKind != JsonValueKind.Array)
                                return null;

                            var user = new User();

                            for (int i = 0; i < cols.GetArrayLength(); i++)
                            {
                                var colName = cols[i].GetProperty("name").GetString();
                                var element = row[i];

                                switch (colName)
                                {
                                    case "Id": user.Id = GetIntFromRow(element); break;
                                    case "Username": user.Username = GetStringFromRow(element); break;
                                    case "Email": user.Email = GetStringFromRow(element); break;
                                    case "PasswordHash": user.PasswordHash = GetStringFromRow(element); break;
                                    case "IsEmailVerified": user.IsEmailVerified = GetBoolFromRow(element); break;
                                    case "IsAdmin": user.IsAdmin = GetBoolFromRow(element); break;
                                    case "IsApproved": user.IsApproved = GetBoolFromRow(element); break;
                                    case "CreatedAt": user.CreatedAt = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                    case "LastLoginAt": user.LastLoginAt = GetDateTimeFromRow(element); break;
                                    case "IsBanned": user.IsBanned = GetBoolFromRow(element); break;
                                    case "BanExpiry": user.BanExpiry = GetDateTimeFromRow(element); break;
                                    case "BanReason": user.BanReason = GetStringOrNullFromRow(element); break;
                                    case "IsDeleted": user.IsDeleted = GetBoolFromRow(element); break;
                                    case "DeletedAt": user.DeletedAt = GetDateTimeFromRow(element); break;
                                    case "DeleteReason": user.DeleteReason = GetStringOrNullFromRow(element); break;
                                    case "DeleteNote": user.DeleteNote = GetStringOrNullFromRow(element); break;
                                    case "AvatarUrl": user.AvatarUrl = GetStringOrNullFromRow(element); break;
                                    case "IsAvatarApproved": user.IsAvatarApproved = GetBoolFromRow(element); break;
                                    case "AvatarSubmittedAt": user.AvatarSubmittedAt = GetDateTimeFromRow(element); break;
                                    case "PendingEmail": user.PendingEmail = GetStringOrNullFromRow(element); break;
                                    case "PendingUsername": user.PendingUsername = GetStringOrNullFromRow(element); break;
                                    case "IsEmailChangeApproved": user.IsEmailChangeApproved = GetBoolFromRow(element); break;
                                    case "IsUsernameChangeApproved": user.IsUsernameChangeApproved = GetBoolFromRow(element); break;
                                    case "VerificationCode": user.VerificationCode = GetStringOrNullFromRow(element); break;
                                    case "VerificationCodeExpiry": user.VerificationCodeExpiry = GetDateTimeFromRow(element); break;
                                    case "LoginToken": user.LoginToken = GetStringOrNullFromRow(element); break;
                                    case "LoginTokenExpiry": user.LoginTokenExpiry = GetDateTimeFromRow(element); break;
                                    case "IsRestricted": user.IsRestricted = GetBoolFromRow(element); break;
                                    case "RestrictionReason": user.RestrictionReason = GetStringOrNullFromRow(element); break;
                                    case "RealName": user.RealName = GetStringOrNullFromRow(element); break;
                                    case "Tag": user.Tag = GetStringOrNullFromRow(element); break;
                                    case "AdminNote": user.AdminNote = GetStringOrNullFromRow(element); break;
                                }
                            }
                            return user;
                        }
                    }
                }
                return null;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析用户 JSON 失败: {ex.Message}");
                return null;
            }
        }

        private List<User> ParseUserListFromJson(string json)
        {
            var users = new List<User>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];

                                if (row.ValueKind != JsonValueKind.Array)
                                    continue;

                                var user = new User();

                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    switch (colName)
                                    {
                                        case "Id": user.Id = GetIntFromRow(element); break;
                                        case "Username": user.Username = GetStringFromRow(element); break;
                                        case "Email": user.Email = GetStringFromRow(element); break;
                                        case "PasswordHash": user.PasswordHash = GetStringFromRow(element); break;
                                        case "IsEmailVerified": user.IsEmailVerified = GetBoolFromRow(element); break;
                                        case "IsAdmin": user.IsAdmin = GetBoolFromRow(element); break;
                                        case "IsApproved": user.IsApproved = GetBoolFromRow(element); break;
                                        case "CreatedAt": user.CreatedAt = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                        case "LastLoginAt": user.LastLoginAt = GetDateTimeFromRow(element); break;
                                        case "IsBanned": user.IsBanned = GetBoolFromRow(element); break;
                                        case "BanExpiry": user.BanExpiry = GetDateTimeFromRow(element); break;
                                        case "BanReason": user.BanReason = GetStringOrNullFromRow(element); break;
                                        case "IsDeleted": user.IsDeleted = GetBoolFromRow(element); break;
                                        case "DeletedAt": user.DeletedAt = GetDateTimeFromRow(element); break;
                                        case "DeleteReason": user.DeleteReason = GetStringOrNullFromRow(element); break;
                                        case "DeleteNote": user.DeleteNote = GetStringOrNullFromRow(element); break;
                                        case "AvatarUrl": user.AvatarUrl = GetStringOrNullFromRow(element); break;
                                        case "IsAvatarApproved": user.IsAvatarApproved = GetBoolFromRow(element); break;
                                        case "AvatarSubmittedAt": user.AvatarSubmittedAt = GetDateTimeFromRow(element); break;
                                        case "PendingEmail": user.PendingEmail = GetStringOrNullFromRow(element); break;
                                        case "PendingUsername": user.PendingUsername = GetStringOrNullFromRow(element); break;
                                        case "IsEmailChangeApproved": user.IsEmailChangeApproved = GetBoolFromRow(element); break;
                                        case "IsUsernameChangeApproved": user.IsUsernameChangeApproved = GetBoolFromRow(element); break;
                                        case "VerificationCode": user.VerificationCode = GetStringOrNullFromRow(element); break;
                                        case "VerificationCodeExpiry": user.VerificationCodeExpiry = GetDateTimeFromRow(element); break;
                                        case "LoginToken": user.LoginToken = GetStringOrNullFromRow(element); break;
                                        case "LoginTokenExpiry": user.LoginTokenExpiry = GetDateTimeFromRow(element); break;
                                        case "IsRestricted": user.IsRestricted = GetBoolFromRow(element); break;
                                        case "RestrictionReason": user.RestrictionReason = GetStringOrNullFromRow(element); break;
                                        case "RealName": user.RealName = GetStringOrNullFromRow(element); break;
                                        case "Tag": user.Tag = GetStringOrNullFromRow(element); break;
                                        case "AdminNote": user.AdminNote = GetStringOrNullFromRow(element); break;
                                    }
                                }
                                users.Add(user);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析用户列表 JSON 失败: {ex.Message}");
            }
            return users;
        }

        // ============================================================
        // 其他解析方法（保持不变）
        // ============================================================

        private List<Blog> ParseBlogListFromJson(string json)
        {
            var blogs = new List<Blog>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];

                                if (row.ValueKind != JsonValueKind.Array)
                                    continue;

                                var blog = new Blog();

                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    switch (colName)
                                    {
                                        case "Id": blog.Id = GetIntFromRow(element); break;
                                        case "Title": blog.Title = GetStringFromRow(element); break;
                                        case "Content": blog.Content = GetStringFromRow(element); break;
                                        case "Summary": blog.Summary = GetStringFromRow(element); break;
                                        case "PublishDate": blog.PublishDate = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                        case "CoverImageUrl": blog.CoverImageUrl = GetStringOrNullFromRow(element); break;
                                        case "LikeCount": blog.LikeCount = GetIntFromRow(element); break;
                                    }
                                }
                                blogs.Add(blog);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析博客列表 JSON 失败: {ex.Message}");
            }
            return blogs;
        }

        private Blog? ParseBlogFromJson(string json)
        {
            var blogs = ParseBlogListFromJson(json);
            return blogs.FirstOrDefault();
        }

        private List<Message> ParseMessageListFromJson(string json)
        {
            var messages = new List<Message>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];

                                if (row.ValueKind != JsonValueKind.Array)
                                    continue;

                                var msg = new Message();

                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    switch (colName)
                                    {
                                        case "Id": msg.Id = GetIntFromRow(element); break;
                                        case "UserId": msg.UserId = GetIntFromRow(element); break;
                                        case "VisitorName": msg.VisitorName = GetStringFromRow(element); break;
                                        case "Email": msg.Email = GetStringFromRow(element); break;
                                        case "Content": msg.Content = GetStringFromRow(element); break;
                                        case "CreateTime": msg.CreateTime = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                        case "IsApproved": msg.IsApproved = GetBoolFromRow(element); break;
                                        case "LikeCount": msg.LikeCount = GetIntFromRow(element); break;
                                        case "AdminReply": msg.AdminReply = GetStringOrNullFromRow(element); break;
                                        case "AdminReplyTime": msg.AdminReplyTime = GetDateTimeFromRow(element); break;
                                        case "ReportCount": msg.ReportCount = GetIntFromRow(element); break;
                                        case "IsReported": msg.IsReported = GetBoolFromRow(element); break;
                                    }
                                }
                                messages.Add(msg);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析留言列表 JSON 失败: {ex.Message}");
            }
            return messages;
        }

        private Message? ParseMessageFromJson(string json)
        {
            var messages = ParseMessageListFromJson(json);
            return messages.FirstOrDefault();
        }

        private List<ContactRequest> ParseContactRequestListFromJson(string json)
        {
            var requests = new List<ContactRequest>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];

                                if (row.ValueKind != JsonValueKind.Array)
                                    continue;

                                var req = new ContactRequest();

                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    switch (colName)
                                    {
                                        case "Id": req.Id = GetIntFromRow(element); break;
                                        case "Platform": req.Platform = GetStringFromRow(element); break;
                                        case "AuthorizationCode": req.AuthorizationCode = GetStringFromRow(element); break;
                                        case "HowKnowMe": req.HowKnowMe = GetStringFromRow(element); break;
                                        case "Identity": req.Identity = GetStringFromRow(element); break;
                                        case "Relationship": req.Relationship = GetStringFromRow(element); break;
                                        case "Remarks": req.Remarks = GetStringFromRow(element); break;
                                        case "UserId": req.UserId = GetIntFromRow(element); break;
                                        case "Username": req.Username = GetStringFromRow(element); break;
                                        case "UserEmail": req.UserEmail = GetStringFromRow(element); break;
                                        case "RequestTime": req.RequestTime = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                        case "IsApproved": req.IsApproved = GetBoolFromRow(element); break;
                                        case "IsUsed": req.IsUsed = GetBoolFromRow(element); break;
                                        case "UsedTime": req.UsedTime = GetDateTimeFromRow(element); break;
                                        case "UsedBy": req.UsedBy = GetStringOrNullFromRow(element); break;
                                    }
                                }
                                requests.Add(req);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析授权码列表 JSON 失败: {ex.Message}");
            }
            return requests;
        }

        private ContactRequest? ParseContactRequestFromJson(string json)
        {
            var requests = ParseContactRequestListFromJson(json);
            return requests.FirstOrDefault();
        }

        private List<AboutMe> ParseAboutMeListFromJson(string json)
        {
            var sections = new List<AboutMe>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];

                                if (row.ValueKind != JsonValueKind.Array)
                                    continue;

                                var section = new AboutMe();

                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    switch (colName)
                                    {
                                        case "Id": section.Id = GetIntFromRow(element); break;
                                        case "SectionKey": section.SectionKey = GetStringFromRow(element); break;
                                        case "Title": section.Title = GetStringFromRow(element); break;
                                        case "Content": section.Content = GetStringFromRow(element); break;
                                        case "Icon": section.Icon = GetStringOrNullFromRow(element); break;
                                        case "SortOrder": section.SortOrder = GetIntFromRow(element); break;
                                        case "UpdatedAt": section.UpdatedAt = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                    }
                                }
                                sections.Add(section);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析 AboutMe 列表 JSON 失败: {ex.Message}");
            }
            return sections;
        }

        private List<Notification> ParseNotificationListFromJson(string json)
        {
            var notifications = new List<Notification>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];

                                if (row.ValueKind != JsonValueKind.Array)
                                    continue;

                                var notification = new Notification();

                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    switch (colName)
                                    {
                                        case "Id": notification.Id = GetIntFromRow(element); break;
                                        case "UserId": notification.UserId = GetIntFromRow(element); break;
                                        case "Title": notification.Title = GetStringFromRow(element); break;
                                        case "Message": notification.Message = GetStringFromRow(element); break;
                                        case "Type": notification.Type = GetStringFromRow(element); break;
                                        case "IsRead": notification.IsRead = GetBoolFromRow(element); break;
                                        case "CreatedAt": notification.CreatedAt = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                        case "FeatureKey": notification.FeatureKey = GetStringFromRow(element); break;
                                        case "ActionUrl": notification.ActionUrl = GetStringFromRow(element); break;
                                        case "ActionLabel": notification.ActionLabel = GetStringFromRow(element); break;
                                        case "AttachmentsJson": notification.Attachments = DeserializeNotificationAttachments(GetStringFromRow(element)); break;
                                    }
                                }
                                notifications.Add(notification);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析通知列表 JSON 失败: {ex.Message}");
            }
            return notifications;
        }

        private static string? SerializeNotificationAttachments(List<NotificationAttachment>? attachments)
        {
            if (attachments == null || attachments.Count == 0) return null;
            return JsonSerializer.Serialize(attachments, _notificationAttachmentJson);
        }

        private static List<NotificationAttachment> DeserializeNotificationAttachments(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new List<NotificationAttachment>();
            try
            {
                return JsonSerializer.Deserialize<List<NotificationAttachment>>(json, _notificationAttachmentJson)
                    ?? new List<NotificationAttachment>();
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析通知附件失败: {ex.Message}");
                return new List<NotificationAttachment>();
            }
        }

        private SiteVersion? ParseSiteVersion(string json)
        {
            var list = ParseSiteVersionList(json);
            return list.FirstOrDefault();
        }

        private List<SiteVersion> ParseSiteVersionList(string json)
        {
            var list = new List<SiteVersion>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];
                                if (row.ValueKind != JsonValueKind.Array) continue;

                                var v = new SiteVersion();
                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    switch (colName)
                                    {
                                        case "Id": v.Id = GetIntFromRow(element); break;
                                        case "Version": v.Version = GetStringFromRow(element); break;
                                        case "Title": v.Title = GetStringFromRow(element); break;
                                        case "Notes": v.Notes = GetStringFromRow(element); break;
                                        case "NotifyStatus": v.NotifyStatus = GetStringFromRow(element); break;
                                        case "ReleaseDate": v.ReleaseDate = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                        case "NotifiedAt": v.NotifiedAt = GetDateTimeFromRow(element); break;
                                        case "CreatedAt": v.CreatedAt = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                    }
                                }
                                list.Add(v);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析版本列表 JSON 失败: {ex.Message}");
            }
            return list;
        }

        private List<BankQuestion> ParseBankQuestionList(string json)
        {
            var list = new List<BankQuestion>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];
                                if (row.ValueKind != JsonValueKind.Array) continue;

                                var q = new BankQuestion();

                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    if (element.ValueKind == JsonValueKind.Object && element.TryGetProperty("value", out var v))
                                    {
                                        if (colName == "Id")
                                        {
                                            if (v.ValueKind == JsonValueKind.String)
                                            {
                                                q.Id = int.TryParse(v.GetString(), out var id) ? id : 0;
                                            }
                                            else if (v.ValueKind == JsonValueKind.Number)
                                            {
                                                q.Id = v.GetInt32();
                                            }
                                            else
                                            {
                                                q.Id = 0;
                                            }
                                        }
                                        else if (colName == "Question")
                                        {
                                            q.Question = v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";
                                        }
                                        else if (colName == "Answer")
                                        {
                                            q.Answer = v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";
                                        }
                                        else if (colName == "Pinyin")
                                        {
                                            q.Pinyin = v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";
                                        }
                                        else if (colName == "Hint")
                                        {
                                            q.Hint = v.ValueKind == JsonValueKind.String ? v.GetString() : null;
                                        }
                                        else if (colName == "Difficulty")
                                        {
                                            q.Difficulty = v.ValueKind == JsonValueKind.Number ? v.GetInt32() : 1;
                                        }
                                        else if (colName == "Category")
                                        {
                                            q.Category = v.ValueKind == JsonValueKind.String ? v.GetString() ?? "综合" : "综合";
                                        }
                                        else if (colName == "IsActive")
                                        {
                                            q.IsActive = v.ValueKind == JsonValueKind.Number ? v.GetInt32() == 1 : true;
                                        }
                                        else if (colName == "UseCount")
                                        {
                                            q.UseCount = v.ValueKind == JsonValueKind.Number ? v.GetInt32() : 0;
                                        }
                                        else if (colName == "CreatedAt")
                                        {
                                            q.CreatedAt = v.ValueKind == JsonValueKind.String ? DateTime.Parse(v.GetString() ?? "") : DateTime.Now;
                                        }
                                    }
                                }
                                list.Add(q);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析题库 JSON 失败: {ex.Message}");
            }
            return list;
        }

        private BankQuestion? ParseBankQuestion(string json)
        {
            var list = ParseBankQuestionList(json);
            return list.FirstOrDefault();
        }

        private UserGameStats? ParseUserGameStats(string json)
        {
            var list = ParseUserGameStatsList(json);
            return list.FirstOrDefault();
        }

        private List<UserGameStats> ParseUserGameStatsList(string json)
        {
            var list = new List<UserGameStats>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];
                                if (row.ValueKind != JsonValueKind.Array) continue;

                                var stats = new UserGameStats();
                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    switch (colName)
                                    {
                                        case "Id": stats.Id = GetIntFromRow(element); break;
                                        case "UserId": stats.UserId = GetIntFromRow(element); break;
                                        case "TotalPoints": stats.TotalPoints = GetIntFromRow(element); break;
                                        case "MaxCombo": stats.MaxCombo = GetIntFromRow(element); break;
                                        case "MaxLevel": stats.MaxLevel = GetIntFromRow(element); break;
                                        case "GamesPlayed": stats.GamesPlayed = GetIntFromRow(element); break;
                                        case "UpdatedAt": stats.UpdatedAt = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                    }
                                }
                                list.Add(stats);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"解析游戏统计失败: {ex.Message}");
            }
            return list;
        }

        private VerifyGameStat? ParseVerifyGameStat(string json)
        {
            var list = ParseVerifyGameStatList(json);
            return list.FirstOrDefault();
        }

        private List<VerifyGameStat> ParseVerifyGameStatList(string json)
        {
            var list = new List<VerifyGameStat>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];
                                if (row.ValueKind != JsonValueKind.Array) continue;

                                var stat = new VerifyGameStat();
                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    switch (colName)
                                    {
                                        case "Id": stat.Id = GetIntFromRow(element); break;
                                        case "UserId": stat.UserId = GetIntFromRow(element); break;
                                        case "TotalScore": stat.TotalScore = GetIntFromRow(element); break;
                                        case "MaxCombo": stat.MaxCombo = GetIntFromRow(element); break;
                                        case "MaxLevel": stat.MaxLevel = GetIntFromRow(element); break;
                                        case "GamesPlayed": stat.GamesPlayed = GetIntFromRow(element); break;
                                        case "UpdatedAt": stat.UpdatedAt = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                    }
                                }
                                list.Add(stat);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析验证大闯关统计 JSON 失败: {ex.Message}");
            }
            return list;
        }

        private ResourceRequest? ParseResourceRequest(string json)
        {
            var list = ParseResourceRequestList(json);
            return list.FirstOrDefault();
        }

        private List<ResourceRequest> ParseResourceRequestList(string json)
        {
            var list = new List<ResourceRequest>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];
                                if (row.ValueKind != JsonValueKind.Array) continue;

                                var req = new ResourceRequest();

                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    switch (colName)
                                    {
                                        case "Id": req.Id = GetIntFromRow(element); break;
                                        case "UserId": req.UserId = GetIntFromRow(element); break;
                                        case "UserName": req.UserName = GetStringFromRow(element); break;
                                        case "UserEmail": req.UserEmail = GetStringFromRow(element); break;
                                        case "PersonName": req.PersonName = GetStringFromRow(element); break;
                                        case "Platform1": req.Platform1 = GetStringFromRow(element); break;
                                        case "Platform2": req.Platform2 = GetStringFromRow(element); break;
                                        case "PlatformOther": req.PlatformOther = GetStringOrNullFromRow(element); break;
                                        case "CharacterName": req.CharacterName = GetStringFromRow(element); break;
                                        case "ResourceType": req.ResourceType = GetStringFromRow(element); break;
                                        case "CharacterSetting": req.CharacterSetting = GetStringFromRow(element); break;
                                        case "NovelPreference": req.NovelPreference = GetStringFromRow(element); break;
                                        case "ComicPreference": req.ComicPreference = GetStringFromRow(element); break;
                                        case "ImagePreference": req.ImagePreference = GetStringFromRow(element); break;
                                        case "VerifyPlatform": req.VerifyPlatform = GetStringFromRow(element); break;
                                        case "VerifyAccountId": req.VerifyAccountId = GetStringFromRow(element); break;
                                        case "IsFollowVerified": req.IsFollowVerified = GetBoolFromRow(element); break;
                                        case "FollowVerifiedAt": req.FollowVerifiedAt = GetDateTimeFromRow(element); break;
                                        case "FollowVerifyError": req.FollowVerifyError = GetStringOrNullFromRow(element); break;
                                        case "VerifyStatus": req.VerifyStatus = GetStringFromRow(element); break;
                                        case "AgreeToBLContent": req.AgreeToBLContent = GetBoolFromRow(element); break;
                                        case "AgreeToTerms": req.AgreeToTerms = GetBoolFromRow(element); break;
                                        case "Description": req.Description = GetStringFromRow(element); break;
                                        case "ResourceName": req.ResourceName = GetStringFromRow(element); break;
                                        case "RefundOption": req.RefundOption = GetStringFromRow(element); break;
                                        case "RefundAmount":
                                            var amt = GetValueFromRow(element);
                                            if (amt is JsonElement je && je.ValueKind == JsonValueKind.Number)
                                                req.RefundAmount = (decimal)je.GetDouble();
                                            break;
                                        case "RefundDeadline": req.RefundDeadline = GetDateTimeFromRow(element); break;
                                        case "FileUrl": req.FileUrl = GetStringFromRow(element); break;
                                        case "OrderId": req.OrderId = GetStringFromRow(element); break;
                                        case "Amount":
                                            var amt2 = GetValueFromRow(element);
                                            if (amt2 is JsonElement je2 && je2.ValueKind == JsonValueKind.Number)
                                                req.Amount = (decimal)je2.GetDouble();
                                            else
                                                req.Amount = 2.00m;
                                            break;
                                        case "PaymentMethod": req.PaymentMethod = GetStringFromRow(element); break;
                                        case "IsPaid": req.IsPaid = GetBoolFromRow(element); break;
                                        case "PaidAt": req.PaidAt = GetDateTimeFromRow(element); break;
                                        case "PaidNote": req.PaidNote = GetStringOrNullFromRow(element); break;
                                        case "AdminPaidBy": req.AdminPaidBy = GetStringOrNullFromRow(element); break;
                                        case "Status": req.Status = GetStringFromRow(element); break;
                                        case "CreatedAt": req.CreatedAt = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                        case "ProcessedAt": req.ProcessedAt = GetDateTimeFromRow(element); break;
                                        case "FoundTypes": req.FoundTypes = GetStringFromRow(element); break;
                                        case "NotFoundTypes": req.NotFoundTypes = GetStringFromRow(element); break;
                                        case "AdminNote": req.AdminNote = GetStringFromRow(element); break;
                                        case "AdminName": req.AdminName = GetStringFromRow(element); break;
                                    }
                                }
                                list.Add(req);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析 ResourceRequest JSON 失败: {ex.Message}");
            }
            return list;
        }

        private GameSession? ParseGameSession(string json)
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var row = rows[0];
                            var cols = result.GetProperty("cols");

                            if (row.ValueKind != JsonValueKind.Array)
                                return null;

                            var session = new GameSession();

                            for (int i = 0; i < cols.GetArrayLength(); i++)
                            {
                                var colName = cols[i].GetProperty("name").GetString();
                                var element = row[i];

                                switch (colName)
                                {
                                    case "Id": session.Id = GetIntFromRow(element); break;
                                    case "UserId": session.UserId = GetIntFromRow(element); break;
                                    case "SessionId": session.SessionId = GetStringFromRow(element); break;
                                    case "StartTime": session.StartTime = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                    case "EndTime": session.EndTime = GetDateTimeFromRow(element); break;
                                    case "TotalScore": session.TotalScore = GetIntFromRow(element); break;
                                    case "FinalScore": session.FinalScore = GetIntFromRow(element); break;
                                    case "PassedCount": session.PassedCount = GetIntFromRow(element); break;
                                    case "MaxCombo": session.MaxCombo = GetIntFromRow(element); break;
                                    case "CheatCount": session.CheatCount = GetIntFromRow(element); break;
                                    case "MicEnabled": session.MicEnabled = GetBoolFromRow(element); break;
                                    case "CamEnabled": session.CamEnabled = GetBoolFromRow(element); break;
                                    case "PenaltyMic": session.PenaltyMic = GetIntFromRow(element); break;
                                    case "PenaltyCam": session.PenaltyCam = GetIntFromRow(element); break;
                                    case "IsCompleted": session.IsCompleted = GetBoolFromRow(element); break;
                                    case "Status": session.Status = GetStringFromRow(element); break;
                                }
                            }
                            return session;
                        }
                    }
                }
                return null;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析 GameSession JSON 失败: {ex.Message}");
                return null;
            }
        }

        private List<GameAnswerLog> ParseGameAnswerLogs(string json)
        {
            var list = new List<GameAnswerLog>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                if (root.TryGetProperty("results", out var results) && results.GetArrayLength() > 0)
                {
                    var firstResult = results[0];
                    if (firstResult.TryGetProperty("response", out var response) &&
                        response.TryGetProperty("result", out var result))
                    {
                        if (result.TryGetProperty("rows", out var rows) && rows.GetArrayLength() > 0)
                        {
                            var cols = result.GetProperty("cols");

                            for (int r = 0; r < rows.GetArrayLength(); r++)
                            {
                                var row = rows[r];
                                if (row.ValueKind != JsonValueKind.Array) continue;

                                var log = new GameAnswerLog();

                                for (int i = 0; i < cols.GetArrayLength(); i++)
                                {
                                    var colName = cols[i].GetProperty("name").GetString();
                                    var element = row[i];

                                    switch (colName)
                                    {
                                        case "Id": log.Id = GetIntFromRow(element); break;
                                        case "SessionId": log.SessionId = GetStringFromRow(element); break;
                                        case "UserId": log.UserId = GetIntFromRow(element); break;
                                        case "Level": log.Level = GetIntFromRow(element); break;
                                        case "QuestionType": log.QuestionType = GetStringFromRow(element); break;
                                        case "StartTime": log.StartTime = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                        case "SubmitTime": log.SubmitTime = GetDateTimeFromRow(element) ?? DateTime.Now; break;
                                        case "ElapsedSeconds":
                                            var val = GetValueFromRow(element);
                                            if (val is JsonElement je && je.ValueKind == JsonValueKind.Number)
                                                log.ElapsedSeconds = je.GetDouble();
                                            else if (val is JsonElement je2 && je2.ValueKind == JsonValueKind.String)
                                                if (double.TryParse(je2.GetString(), out var parsedValue))
                                                {
                                                    log.ElapsedSeconds = parsedValue;
                                                }
                                            break;
                                        case "IsCorrect": log.IsCorrect = GetBoolFromRow(element); break;
                                        case "IsTimeout": log.IsTimeout = GetBoolFromRow(element); break;
                                        case "CheatDetected": log.CheatDetected = GetBoolFromRow(element); break;
                                        case "CheatReason": log.CheatReason = GetStringOrNullFromRow(element); break;
                                        case "PointsEarned": log.PointsEarned = GetIntFromRow(element); break;
                                        case "PenaltyApplied": log.PenaltyApplied = GetIntFromRow(element); break;
                                    }
                                }
                                list.Add(log);
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"⚠️ 解析 GameAnswerLog 列表 JSON 失败: {ex.Message}");
            }
            return list;
        }

        // ============================================================
        // 工具方法
        // ============================================================

        private string GenerateLoginToken()
        {
            var bytes = new byte[32];
            using (var rng = System.Security.Cryptography.RandomNumberGenerator.Create())
            {
                rng.GetBytes(bytes);
            }
            var token = Convert.ToBase64String(bytes)
                .Replace("+", "")
                .Replace("/", "")
                .Replace("=", "");

            if (token.Length < 32)
            {
                token = token.PadRight(32, '0');
            }
            return token.Substring(0, 32);
        }

        private string EscapeSql(string value)
        {
            if (string.IsNullOrEmpty(value)) return "";
            return value.Replace("'", "''");
        }

        private double GetDoubleFromRow(JsonElement element)
        {
            try
            {
                var val = GetValueFromRow(element);
                if (val is JsonElement je)
                {
                    if (je.ValueKind == JsonValueKind.Null) return 0;
                    if (je.ValueKind == JsonValueKind.Number) return je.GetDouble();
                    if (je.ValueKind == JsonValueKind.String)
                    {
                        var str = je.GetString();
                        if (double.TryParse(str, out var result))
                            return result;
                        return 0;
                    }
                    return 0;
                }
                var strVal = val?.ToString();
                if (double.TryParse(strVal, out var result2))
                    return result2;
                return 0;
            }
            catch { return 0; }
        }
        
    }
}
