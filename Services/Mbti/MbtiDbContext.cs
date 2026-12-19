using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    /// <summary>
    /// 心象 EIDOLON 独立 SQLite 数据库上下文。
    /// 与站点既有 PersonalSite.db / Turso 账号数据隔离，避免迁移冲突。
    /// </summary>
    public class MbtiDbContext : DbContext
    {
        public MbtiDbContext(DbContextOptions<MbtiDbContext> options) : base(options) { }

        public DbSet<MbtiSettings> MbtiSettings { get; set; }
        public DbSet<MbtiSession> MbtiSessions { get; set; }
        public DbSet<MbtiAnswer> MbtiAnswers { get; set; }
        public DbSet<MbtiProfile> MbtiProfiles { get; set; }
        public DbSet<MbtiTitleAward> MbtiTitleAwards { get; set; }
        public DbSet<MbtiUserQuota> MbtiUserQuotas { get; set; }
        public DbSet<MbtiConsent> MbtiConsents { get; set; }
        public DbSet<MbtiAiLog> MbtiAiLogs { get; set; }
        public DbSet<MbtiLocalAccount> MbtiLocalAccounts { get; set; }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<MbtiSettings>(e =>
            {
                e.ToTable("MbtiSettings");
                e.HasKey(x => x.Id);
            });

            modelBuilder.Entity<MbtiSession>(e =>
            {
                e.ToTable("MbtiSessions");
                e.HasKey(x => x.Id);
                e.HasIndex(x => x.PublicId).IsUnique();
                e.HasIndex(x => x.UserId);
                e.HasIndex(x => x.StartedAtUtc);
                e.Property(x => x.EstimatedCost).HasPrecision(18, 6);
            });

            modelBuilder.Entity<MbtiAnswer>(e =>
            {
                e.ToTable("MbtiAnswers");
                e.HasKey(x => x.Id);
                e.HasIndex(x => x.SessionId);
                e.HasIndex(x => new { x.SessionId, x.Sequence }).IsUnique();
                e.Property(x => x.Weight).HasPrecision(8, 4);
            });

            modelBuilder.Entity<MbtiProfile>(e =>
            {
                e.ToTable("MbtiProfiles");
                e.HasKey(x => x.UserId);
                e.HasIndex(x => x.Visibility);
            });

            modelBuilder.Entity<MbtiTitleAward>(e =>
            {
                e.ToTable("MbtiTitleAwards");
                e.HasKey(x => x.Id);
                e.HasIndex(x => x.UserId);
                e.HasIndex(x => x.SessionId);
            });

            modelBuilder.Entity<MbtiUserQuota>(e =>
            {
                e.ToTable("MbtiUserQuotas");
                e.HasKey(x => x.UserId);
            });

            modelBuilder.Entity<MbtiConsent>(e =>
            {
                e.ToTable("MbtiConsents");
                e.HasKey(x => x.Id);
                e.HasIndex(x => x.UserId);
            });

            modelBuilder.Entity<MbtiAiLog>(e =>
            {
                e.ToTable("MbtiAiLogs");
                e.HasKey(x => x.Id);
                e.HasIndex(x => x.SessionId);
                e.HasIndex(x => x.CreatedAtUtc);
                e.Property(x => x.EstimatedCost).HasPrecision(18, 6);
            });

            modelBuilder.Entity<MbtiLocalAccount>(e =>
            {
                e.ToTable("MbtiLocalAccounts");
                e.HasKey(x => x.Id);
                e.HasIndex(x => x.Username).IsUnique();
                e.HasIndex(x => x.Email).IsUnique();
            });
        }
    }
}
