using Microsoft.EntityFrameworkCore;
using System;

namespace MyPersonalWebsite.Models
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options)
            : base(options)
        {
        }

        public DbSet<Blog> Blogs { get; set; }
        public DbSet<Project> Projects { get; set; }
        public DbSet<Message> Messages { get; set; }
        public DbSet<ContactRequest> ContactRequests { get; set; }
        public DbSet<User> Users { get; set; }
        public DbSet<UserRememberToken> UserRememberTokens { get; set; }
        public DbSet<AboutMe> AboutMeContents { get; set; }
        public DbSet<PasswordReset> PasswordResets { get; set; }
        public DbSet<BlogLike> BlogLikes { get; set; }
        public DbSet<MessageLike> MessageLikes { get; set; }
        public DbSet<Notification> Notifications { get; set; }
        public DbSet<RegistrationPass> RegistrationPasses { get; set; }
        public DbSet<EmailVerificationState> EmailVerificationStates { get; set; }
        public DbSet<SolverSettings> SolverSettings { get; set; }
        public DbSet<SolverUserPolicy> SolverUserPolicies { get; set; }
        public DbSet<SolverUsageRecord> SolverUsageRecords { get; set; }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            // ============================================================
            // 唯一索引：同一个用户对同一篇博客只能点赞一次
            // ============================================================
            modelBuilder.Entity<BlogLike>()
                .HasIndex(l => new { l.BlogId, l.UserId })
                .IsUnique();

            // ============================================================
            // 唯一索引：同一个用户对同一条留言只能点赞一次
            // ============================================================
            modelBuilder.Entity<MessageLike>()
                .HasIndex(l => new { l.MessageId, l.UserId })
                .IsUnique();

            // 管理端一次性扫码注册通行证：令牌唯一
            modelBuilder.Entity<RegistrationPass>()
                .HasIndex(p => p.Token)
                .IsUnique();

            // 邮箱验证码重发状态：每个邮箱一条记录
            modelBuilder.Entity<EmailVerificationState>()
                .HasIndex(s => s.Email)
                .IsUnique();

            // “记住我”持久登录：令牌摘要唯一，按用户批量撤销
            modelBuilder.Entity<UserRememberToken>()
                .HasIndex(t => t.TokenHash)
                .IsUnique();
            modelBuilder.Entity<UserRememberToken>()
                .HasIndex(t => t.UserId);

            // 智能拍题：每个用户只有一条个人策略，记录按用户/时间查询
            modelBuilder.Entity<SolverUserPolicy>()
                .HasIndex(p => p.UserId)
                .IsUnique();
            modelBuilder.Entity<SolverUsageRecord>()
                .HasIndex(r => new { r.UserId, r.CreatedAt });
            modelBuilder.Entity<SolverUsageRecord>()
                .HasIndex(r => r.CreatedAt);

            // ============================================================
            // 管理员种子数据
            // ============================================================
            modelBuilder.Entity<User>().HasData(
                new User
                {
                    Id = 1,
                    Username = "admin",
                    Email = "chris_hopper@qq.com",
                    PasswordHash = "AQAAAAIAAYagAAAAEJ4Zj6zVqZMjSx5k5r5WYg==",
                    IsEmailVerified = true,
                    IsAdmin = true,
                    IsBanned = false,
                    IsDeleted = false,
                    IsApproved = true,
                    IsAvatarApproved = true,
                    CreatedAt = new DateTime(2026, 7, 19, 0, 0, 0)
                }
            );

            // ============================================================
            // 示例博客数据
            // ============================================================
            modelBuilder.Entity<Blog>().HasData(
                new Blog
                {
                    Id = 1,
                    Title = "欢迎来到 Chris hopper 的技术空间",
                    Content = "<p>这是我的第一篇博客，欢迎大家！</p>",
                    Summary = "开篇之作",
                    PublishDate = new DateTime(2026, 7, 19, 10, 0, 0)
                }
            );

            // ============================================================
            // 示例项目数据
            // ============================================================
            modelBuilder.Entity<Project>().HasData(
                new Project
                {
                    Id = 1,
                    Name = "个人网站项目",
                    Description = "使用 ASP.NET Core 10.0 构建",
                    ImageUrl = "/images/project1.jpg",
                    ProjectUrl = "#",
                    TechStack = "ASP.NET Core 10.0, SQLite, Bootstrap 5"
                }
            );

            // ============================================================
            // AboutMe 种子数据
            // ============================================================
            modelBuilder.Entity<AboutMe>().HasData(
                new AboutMe 
                { 
                    Id = 1, 
                    SectionKey = "bio", 
                    Title = "🧑‍💻 关于我", 
                    Content = "你好！我是 Chris hopper，一个热爱技术的全栈开发者。\n目前专注于 ASP.NET Core 和现代 Web 开发。", 
                    Icon = "🧑‍💻", 
                    SortOrder = 1, 
                    UpdatedAt = new DateTime(2026, 7, 19, 0, 0, 0) 
                },
                new AboutMe 
                { 
                    Id = 2, 
                    SectionKey = "journey", 
                    Title = "🚀 学习之路", 
                    Content = "从高中开始接触编程，在技术的道路上不断探索和成长。\n我相信持续学习是保持竞争力的关键。", 
                    Icon = "🚀", 
                    SortOrder = 2, 
                    UpdatedAt = new DateTime(2026, 7, 19, 0, 0, 0) 
                },
                new AboutMe 
                { 
                    Id = 3, 
                    SectionKey = "goal", 
                    Title = "🎯 愿景", 
                    Content = "用技术解决问题，创造有价值的工具和内容。\n希望我的作品能对他人有所帮助。", 
                    Icon = "🎯", 
                    SortOrder = 3, 
                    UpdatedAt = new DateTime(2026, 7, 19, 0, 0, 0) 
                },
                new AboutMe 
                { 
                    Id = 4, 
                    SectionKey = "social", 
                    Title = "🔗 社交链接", 
                    Content = "github:https://github.com|twitter:https://twitter.com|linkedin:https://linkedin.com", 
                    Icon = "🔗", 
                    SortOrder = 4, 
                    UpdatedAt = new DateTime(2026, 7, 19, 0, 0, 0) 
                }
            );
        }
    }
}
