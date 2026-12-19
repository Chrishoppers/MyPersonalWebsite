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
        private readonly MbtiTursoSnapshotStore _snapshotStore;

        public MbtiDbContext(DbContextOptions<MbtiDbContext> options, MbtiTursoSnapshotStore snapshotStore) : base(options)
        {
            _snapshotStore = snapshotStore;
        }

        /// <summary>
        /// 每次人格星图数据写入成功后，把整个本地 SQLite 压缩快照上传到 Turso。
        /// 生产环境（Render 容器）本地磁盘是临时的：没有这层备份，重启 / 重新部署后
        /// 其他用户的测评记录会随容器一起消失，管理员只能看到当前容器生命周期内的记录。
        /// 上传失败只记录日志，不阻塞 / 回滚本地写入。
        /// </summary>
        public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        {
            var changed = await base.SaveChangesAsync(cancellationToken);
            if (changed > 0 && _snapshotStore.Enabled)
            {
                try
                {
                    await _snapshotStore.UploadAsync(Database.GetDbConnection().DataSource ?? "", cancellationToken);
                }
                catch
                {
                    // 云快照是持久化的增强层，任何异常都不应影响用户答题 / 管理员操作。
                }
            }
            return changed;
        }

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
