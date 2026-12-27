using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.PackSort.Models;

namespace MyPersonalWebsite.PackSort.Data;

/// <summary>
/// 智能包装分拣模拟独立 SQLite 数据库（App_Data/packsort.db），
/// 不复用主站 PersonalSite.db，避免影响既有数据表。
/// </summary>
public class PackSortDbContext : DbContext
{
    public PackSortDbContext(DbContextOptions<PackSortDbContext> options) : base(options) { }

    public DbSet<PackSortSettings> Settings => Set<PackSortSettings>();
    public DbSet<PackSortSessionEntity> Sessions => Set<PackSortSessionEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.Entity<PackSortSettings>().ToTable("PackSortSettings");
        modelBuilder.Entity<PackSortSessionEntity>(e =>
        {
            e.ToTable("PackSortSessions");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.RoomCode).IsUnique();
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.Status);
        });
    }
}
