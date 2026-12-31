using System.Collections.Concurrent;
using System.Data;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.PackSort.Data;
using MyPersonalWebsite.PackSort.Hubs;
using MyPersonalWebsite.PackSort.Models;
using MyPersonalWebsite.PackSort.Services.Devices;

namespace MyPersonalWebsite.PackSort.Services;

/// <summary>
/// 智能包装分拣模拟 · 核心状态机（单例）。
/// 一局（Session）在内存中运行，所有变更都在 session 锁内串行完成；
/// SQLite 仅用于结算落库与历史战绩查询；SignalR 负责把最新 State 推给同组双端，
/// REST state 轮询作为兜底，保证双端实时一致。
/// </summary>
public sealed class PackSortService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IHubContext<PackSortHub> _hub;
    private readonly PackSortDeviceRegistry _devices;
    private readonly ILogger<PackSortService> _logger;

    private readonly ConcurrentDictionary<string, Session> _sessions = new();
    private readonly ConcurrentDictionary<string, string> _roomIndex = new();
    private readonly ConcurrentDictionary<string, ScannerConn> _connections = new();
    private readonly Dictionary<string, int> _scannerConns = new();
    private readonly object _connLock = new();
    private readonly object _dbLock = new();

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    private const int MaxEvents = 200;
    private const int MaxActionCache = 400;
    private static readonly TimeSpan ScannerSeenWindow = TimeSpan.FromSeconds(9);

    public PackSortService(
        IServiceScopeFactory scopeFactory,
        IHubContext<PackSortHub> hub,
        PackSortDeviceRegistry devices,
        ILogger<PackSortService> logger)
    {
        _scopeFactory = scopeFactory;
        _hub = hub;
        _devices = devices;
        _logger = logger;
    }

    public static string GroupName(string sessionId) => "packsort:" + sessionId;

    // ============================================================
    //  R4 契约常量 / helper：物料模式 goods、限时模式
    // ============================================================
    public const int TimedLimitMinutes5 = 5;
    public const int TimedLimitMinutes10 = 10;
    private static readonly string[] GoodsForbiddenPrefixes = { "PSORD:", "PSSPEC:", "PSLABEL:", "PSNUM:" };
    private const string GoodsSkuPrefix = "PSSKU:";

    /// <summary>R4 限时模式目标单数：basic 24 / advanced 30 / master 36（不计时单数仍为 ordersPerRound + OrderOffset，4–12）。</summary>
    public static int TimedOrderTarget(string? difficultyCode) => PackSortCatalog.NormalizeDifficulty(difficultyCode) switch
    {
        "advanced" => 30,
        "master" => 36,
        _ => 24
    };

    /// <summary>限时时长仅允许 0（不限时）/ 5 / 10 分钟。</summary>
    public static bool IsValidTimeLimit(int minutes) => minutes is 0 or TimedLimitMinutes5 or TimedLimitMinutes10;

    /// <summary>goods 模式文案净化：任何输出给前端的文本都不出现 PSORD:/PSSPEC:/PSLABEL:/PSNUM: 原始码前缀。</summary>
    private static string SanitizeGoodsText(string? text)
    {
        if (string.IsNullOrEmpty(text)) return text ?? "";
        foreach (var prefix in GoodsForbiddenPrefixes)
            text = text.Replace(prefix, "", StringComparison.Ordinal);
        return text;
    }

    // ============================================================
    //  内部模型
    // ============================================================
    private sealed class Session
    {
        public string Id = "";
        public string RoomCode = "";
        public string ScannerKey = "";
        public int UserId;
        public string Username = "";
        public string Status = "Lobby";
        public string Difficulty = "basic";
        public string MaterialMode = "digital";
        public DateTime CreatedAtUtc;
        public DateTime? ConnectedAtUtc;
        public DateTime? FinishedAtUtc;
        // —— R4 限时模式 ——
        public int TimeLimitMinutes;
        public bool TimedOut;
        public DateTime? DeadlineUtc;
        public PackSortSettings Settings = new();
        public List<PackSortOrder> Orders = new();
        public List<PackSortEvent> Events = new();
        public int NextSeq;
        public int Revision;
        public DateTime? ScannerSeenAtUtc;
        public decimal Earned, Deducted, EventBonus, Net;
        public int CompletedOrders, PenaltyCount, WrongScans, SuccessActions, DurationSeconds;
        public string Grade = "";
        // —— AI 调度 · 突发事件 ——
        public int CleanStreak;
        public int EventCount;
        public List<PackSortIncidentPlanItem> IncidentPlan = new();
        public List<PackSortIncident> Incidents = new();
        public Dictionary<string, CachedAction> ActionCache = new();
    }

    private sealed class CachedAction
    {
        public bool Ok;
        public string Outcome = "info";
        public string Message = "";
        public List<PackSortEvent> Events = new();
    }

    private sealed record ScannerConn(string SessionId, string Role);

    private sealed class ActOutcome
    {
        public bool Ok;
        public string Outcome = "info";
        public string Message = "";
        public List<PackSortEvent> Events = new();
    }

    // ============================================================
    //  初始化（建库 / 默认配置 / 清理上次异常中断的对局）
    // ============================================================
    public async Task InitializeAsync()
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<PackSortDbContext>();
            lock (_dbLock)
            {
                db.Database.EnsureCreated();
                EnsureSettingsColumns(db);
                EnsureSessionColumns(db);
                if (!db.Settings.Any())
                {
                    db.Settings.Add(new PackSortSettings());
                    db.SaveChanges();
                }
                var stale = db.Sessions.Where(x => x.Status == "Lobby" || x.Status == "Playing").ToList();
                if (stale.Count > 0)
                {
                    foreach (var x in stale) x.Status = "Abandoned";
                    db.SaveChanges();
                }
            }
            _logger.LogInformation("PackSort 数据库已就绪（App_Data/packsort.db）");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "PackSort 数据库初始化失败");
        }
        await Task.CompletedTask;
    }

    /// <summary>轻量 SQLite 迁移：为旧库补上新增规格（BAG / DOC / CRATE / MEGA）的计件价格列。</summary>
    private static void EnsureSettingsColumns(PackSortDbContext db)
    {
        var conn = db.Database.GetDbConnection();
        var shouldClose = conn.State != ConnectionState.Open;
        if (shouldClose) conn.Open();
        try
        {
            var cols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using (var cmd = conn.CreateCommand())
            {
                cmd.CommandText = "PRAGMA table_info(\"PackSortSettings\")";
                using var reader = cmd.ExecuteReader();
                while (reader.Read()) cols.Add(reader.GetString(1));
            }
            foreach (var (name, defaultValue) in new[]
            {
                ("PieceRateXS", "4.0"), ("PieceRateXXL", "12.0"),
                ("PieceRateBAG", "4.5"), ("PieceRateDOC", "5.5"),
                ("PieceRateCRATE", "14.0"), ("PieceRateMEGA", "16.0"),
                ("PieceRatePADDED", "4.8"), ("PieceRateTUBE", "5.2"),
                ("PieceRateCOOL", "11.0"), ("PieceRateHAZ", "13.0"),
                ("PieceRateGIFT", "10.0"), ("PieceRateLUX", "15.0")
            })
            {
                if (cols.Contains(name)) continue;
                using var alter = conn.CreateCommand();
                alter.CommandText = $"ALTER TABLE \"PackSortSettings\" ADD COLUMN \"{name}\" TEXT NOT NULL DEFAULT '{defaultValue}'";
                alter.ExecuteNonQuery();
            }
        }
        finally
        {
            if (shouldClose) conn.Close();
        }
    }

    /// <summary>轻量 SQLite 迁移：为旧库补上难度、物料模式与事件奖励列。</summary>
    private static void EnsureSessionColumns(PackSortDbContext db)
    {
        var conn = db.Database.GetDbConnection();
        var shouldClose = conn.State != ConnectionState.Open;
        if (shouldClose) conn.Open();
        try
        {
            var cols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using (var cmd = conn.CreateCommand())
            {
                cmd.CommandText = "PRAGMA table_info(\"PackSortSessions\")";
                using var reader = cmd.ExecuteReader();
                while (reader.Read()) cols.Add(reader.GetString(1));
            }
            foreach (var (name, ddl) in new[]
            {
                ("Difficulty", "TEXT NOT NULL DEFAULT 'basic'"),
                ("MaterialMode", "TEXT NOT NULL DEFAULT 'digital'"),
                ("EventBonus", "TEXT NOT NULL DEFAULT '0'"),
                ("EventCount", "INTEGER NOT NULL DEFAULT 0"),
                ("TimeLimitMinutes", "INTEGER NOT NULL DEFAULT 0"),
                ("TimedOut", "INTEGER NOT NULL DEFAULT 0"),
                ("DeadlineUtc", "TEXT NULL")
            })
            {
                if (cols.Contains(name)) continue;
                using var alter = conn.CreateCommand();
                alter.CommandText = $"ALTER TABLE \"PackSortSessions\" ADD COLUMN \"{name}\" {ddl}";
                alter.ExecuteNonQuery();
            }
        }
        finally
        {
            if (shouldClose) conn.Close();
        }
    }

    // ============================================================
    //  设置读写
    // ============================================================
    public PackSortSettings LoadSettings()
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<PackSortDbContext>();
            lock (_dbLock)
            {
                var s = db.Settings.AsNoTracking().FirstOrDefault();
                if (s == null) return new PackSortSettings();
                s.Id = 1;
                return s;
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "PackSort 读取设置失败，使用默认设置");
            return new PackSortSettings();
        }
    }

    public PackSortSettings UpdateSettings(int userId, bool isAdmin, string username, PackSortSettingsUpdateRequest input)
    {
        if (!isAdmin) throw new UnauthorizedAccessException("仅管理员可以修改计费规则");
        // 必填校验：缺字段 / null 一律拒绝，绝不静默回退为 0。
        var rXS = RequireMoney(input.PieceRateXS, "XS 迷你号计件价格", 0m, 999m);
        var rS = RequireMoney(input.PieceRateS, "S 小号计件价格", 0m, 999m);
        var rM = RequireMoney(input.PieceRateM, "M 中号计件价格", 0m, 999m);
        var rL = RequireMoney(input.PieceRateL, "L 大号计件价格", 0m, 999m);
        var rXL = RequireMoney(input.PieceRateXL, "XL 加大号计件价格", 0m, 999m);
        var rXXL = RequireMoney(input.PieceRateXXL, "XXL 超大号计件价格", 0m, 999m);
        var rBAG = RequireMoney(input.PieceRateBAG, "BAG 软包计件价格", 0m, 999m);
        var rDOC = RequireMoney(input.PieceRateDOC, "DOC 文件封计件价格", 0m, 999m);
        var rCRATE = RequireMoney(input.PieceRateCRATE, "CRATE 加固木箱计件价格", 0m, 999m);
        var rMEGA = RequireMoney(input.PieceRateMEGA, "MEGA 巨无霸托盘箱计件价格", 0m, 999m);
        var rPADDED = RequireMoney(input.PieceRatePADDED, "PADDED 气泡信封计件价格", 0m, 999m);
        var rTUBE = RequireMoney(input.PieceRateTUBE, "TUBE 圆筒计件价格", 0m, 999m);
        var rCOOL = RequireMoney(input.PieceRateCOOL, "COOL 冷链保温箱计件价格", 0m, 999m);
        var rHAZ = RequireMoney(input.PieceRateHAZ, "HAZ 危品专用箱计件价格", 0m, 999m);
        var rGIFT = RequireMoney(input.PieceRateGIFT, "GIFT 礼品礼盒计件价格", 0m, 999m);
        var rLUX = RequireMoney(input.PieceRateLUX, "LUX 贵重品保险箱计件价格", 0m, 999m);
        var rPCode = RequireMoney(input.PenaltyWrongCode, "扫错码扣款", 0m, 999m);
        var rPSpec = RequireMoney(input.PenaltyWrongSpec, "错规格扣款", 0m, 999m);
        var rPLabel = RequireMoney(input.PenaltyWrongLabel, "错标签扣款", 0m, 999m);
        var rPOrder = RequireMoney(input.PenaltyWrongOrder, "错订单扣款", 0m, 999m);
        var rPQty = RequireMoney(input.PenaltyWrongQty, "数字确认错误扣款", 0m, 999m);
        if (!input.OrdersPerRound.HasValue)
            throw new ArgumentException("缺少每局订单数（ordersPerRound），请填写 4–8 之间的整数");
        var ordersPerRound = input.OrdersPerRound.Value;
        if (ordersPerRound < 4 || ordersPerRound > 8)
            throw new ArgumentException("每局订单数必须在 4–8 之间");

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PackSortDbContext>();
        lock (_dbLock)
        {
            var s = db.Settings.FirstOrDefault();
            if (s == null)
            {
                s = new PackSortSettings { Id = 1 };
                db.Settings.Add(s);
            }
            s.PieceRateXS = rXS;
            s.PieceRateS = rS;
            s.PieceRateM = rM;
            s.PieceRateL = rL;
            s.PieceRateXL = rXL;
            s.PieceRateXXL = rXXL;
            s.PieceRateBAG = rBAG;
            s.PieceRateDOC = rDOC;
            s.PieceRateCRATE = rCRATE;
            s.PieceRateMEGA = rMEGA;
            s.PieceRatePADDED = rPADDED;
            s.PieceRateTUBE = rTUBE;
            s.PieceRateCOOL = rCOOL;
            s.PieceRateHAZ = rHAZ;
            s.PieceRateGIFT = rGIFT;
            s.PieceRateLUX = rLUX;
            s.PenaltyWrongCode = rPCode;
            s.PenaltyWrongSpec = rPSpec;
            s.PenaltyWrongLabel = rPLabel;
            s.PenaltyWrongOrder = rPOrder;
            s.PenaltyWrongQty = rPQty;
            s.OrdersPerRound = ordersPerRound;
            s.UpdatedAtUtc = DateTime.UtcNow;
            s.UpdatedBy = string.IsNullOrWhiteSpace(username) ? "管理员" : username;
            db.SaveChanges();
            return s;
        }
    }

    public PackSortSettings ResetSettings(string username)
    {
        var defaults = new PackSortSettings();
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PackSortDbContext>();
        lock (_dbLock)
        {
            var s = db.Settings.FirstOrDefault();
            if (s == null)
            {
                s = new PackSortSettings { Id = 1 };
                db.Settings.Add(s);
            }
            s.PieceRateXS = defaults.PieceRateXS;
            s.PieceRateS = defaults.PieceRateS;
            s.PieceRateM = defaults.PieceRateM;
            s.PieceRateL = defaults.PieceRateL;
            s.PieceRateXL = defaults.PieceRateXL;
            s.PieceRateXXL = defaults.PieceRateXXL;
            s.PieceRateBAG = defaults.PieceRateBAG;
            s.PieceRateDOC = defaults.PieceRateDOC;
            s.PieceRateCRATE = defaults.PieceRateCRATE;
            s.PieceRateMEGA = defaults.PieceRateMEGA;
            s.PieceRatePADDED = defaults.PieceRatePADDED;
            s.PieceRateTUBE = defaults.PieceRateTUBE;
            s.PieceRateCOOL = defaults.PieceRateCOOL;
            s.PieceRateHAZ = defaults.PieceRateHAZ;
            s.PieceRateGIFT = defaults.PieceRateGIFT;
            s.PieceRateLUX = defaults.PieceRateLUX;
            s.PenaltyWrongCode = defaults.PenaltyWrongCode;
            s.PenaltyWrongSpec = defaults.PenaltyWrongSpec;
            s.PenaltyWrongLabel = defaults.PenaltyWrongLabel;
            s.PenaltyWrongOrder = defaults.PenaltyWrongOrder;
            s.PenaltyWrongQty = defaults.PenaltyWrongQty;
            s.OrdersPerRound = defaults.OrdersPerRound;
            s.UpdatedAtUtc = DateTime.UtcNow;
            s.UpdatedBy = string.IsNullOrWhiteSpace(username) ? "管理员" : username;
            db.SaveChanges();
            return s;
        }
    }

    private static decimal RequireMoney(decimal? value, string name, decimal min, decimal max)
    {
        if (!value.HasValue) throw new ArgumentException($"缺少{name}（{name}为必填项，请刷新页面后重试）");
        var v = Math.Round(value.Value, 2);
        if (v < min || v > max) throw new ArgumentException($"{name}必须在 {min:0}–{max:0} 元之间");
        if (decimal.Round(value.Value, 2) != value.Value) throw new ArgumentException($"{name}最多保留两位小数");
        return v;
    }

    // ============================================================
    //  对局创建 / 查询 / 放弃
    // ============================================================
    public PackSortStateDto CreateSession(int userId, string username, bool isAdmin = false, string? difficulty = null, string? materialMode = null, int timeLimitMinutes = 0)
    {
        if (!PackSortCatalog.IsKnownDifficulty(difficulty))
            throw new ArgumentException("未知的班次难度。");
        if (!PackSortCatalog.IsKnownMaterialMode(materialMode))
            throw new ArgumentException("未知的物料模式。");
        if (!IsValidTimeLimit(timeLimitMinutes))
            throw new ArgumentException("限时时长仅支持 5 分钟或 10 分钟（或 0 表示不限时）。");
        var def = PackSortCatalog.Difficulty(difficulty);
        if (!IsDifficultyUnlocked(userId, isAdmin, def.Code))
            throw new UnauthorizedAccessException(def.Code == "advanced"
                ? "进阶班尚未解锁：请先完成基础班的任意一局。"
                : "大师班尚未解锁：请先完成进阶班的任意一局。");
        var settings = LoadSettings();
        string room;
        do { room = NewRoomCode(); } while (_roomIndex.ContainsKey(room));
        var now = DateTime.UtcNow;
        var s = new Session
        {
            Id = Guid.NewGuid().ToString("N"),
            RoomCode = room,
            ScannerKey = NewScannerKey(),
            UserId = userId,
            Username = username,
            Status = "Lobby",
            Difficulty = def.Code,
            MaterialMode = PackSortCatalog.NormalizeMaterialMode(materialMode),
            TimeLimitMinutes = timeLimitMinutes,
            TimedOut = false,
            DeadlineUtc = null,
            CreatedAtUtc = now,
            Settings = settings.Clone()
        };
        _sessions[s.Id] = s;
        _roomIndex[room] = s.Id;
        lock (s) { return BuildStateLocked(s); }
    }

    public string GetScanPath(string sessionId)
    {
        if (!_sessions.TryGetValue(sessionId, out var s)) return "";
        return $"/PackSort/Scan/{s.RoomCode}?k={s.ScannerKey}";
    }

    public PackSortStateDto? GetState(string sessionId, int? userId, string? key)
    {
        if (!_sessions.TryGetValue(sessionId, out var s)) return null;
        var isOwner = userId.HasValue && userId.Value == s.UserId;
        var isScanner = !string.IsNullOrEmpty(key) && string.Equals(key, s.ScannerKey, StringComparison.Ordinal);
        if (!isOwner && !isScanner) return null;
        // R4：先惰性结算所有已到期的限时对局（含本局），保证返回的是最终已结算 state。
        EnsureTimedDeadlinesLocked(DateTime.UtcNow);
        PackSortStateDto state;
        bool settledHere;
        lock (s)
        {
            var now = DateTime.UtcNow;
            if (isScanner) s.ScannerSeenAtUtc = now;
            settledHere = SettleTimedOutLocked(s, now);
            state = BuildStateLocked(s);
        }
        if (settledHere) _ = BroadcastAsync(sessionId, state);
        return state;
    }

    public PackSortStateDto? AbandonSession(string sessionId, int userId)
    {
        if (!_sessions.TryGetValue(sessionId, out var s) || s.UserId != userId) return null;
        EnsureTimedDeadlinesLocked(DateTime.UtcNow);
        PackSortStateDto state;
        lock (s)
        {
            var now = DateTime.UtcNow;
            // 到点后先按限时超时结算；已结算的对局不再被放弃。
            SettleTimedOutLocked(s, now);
            if (s.Status == "Lobby" || s.Status == "Playing")
            {
                s.Status = "Abandoned";
                s.FinishedAtUtc = now;
                s.Revision++;
                AppendEventLocked(s, "abandoned", "info", "本局已放弃", "玩家结束了本次包装任务，未产生结算。", null, null, null);
                PersistLocked(s);
            }
            state = BuildStateLocked(s);
        }
        _ = BroadcastAsync(sessionId, state);
        return state;
    }

    // ============================================================
    //  扫码端连接（首次连接即开始自动接单）
    // ============================================================
    public PackSortStateDto? JoinAsScanner(string roomCode, string key)
    {
        roomCode = (roomCode ?? "").Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(roomCode) || string.IsNullOrEmpty(key)) return null;
        if (!_roomIndex.TryGetValue(roomCode, out var sid) || !_sessions.TryGetValue(sid, out var s)) return null;
        if (!string.Equals(key, s.ScannerKey, StringComparison.Ordinal)) return null;

        EnsureTimedDeadlinesLocked(DateTime.UtcNow);
        PackSortStateDto state;
        lock (s)
        {
            if (s.Status == "Abandoned") return null;
            var now = DateTime.UtcNow;
            s.ScannerSeenAtUtc = now;
            SettleTimedOutLocked(s, now);
            var changed = false;
            if (s.Status == "Lobby")
            {
                StartRoundLocked(s, now);
                changed = true;
            }
            else if (s.Status == "Playing")
            {
                s.Revision++;
                changed = true;
            }
            state = BuildStateLocked(s);
            if (changed) PersistLockedIfPlayingOrFinished(s);
        }
        _ = BroadcastAsync(sid, state);
        return state;
    }

    // ============================================================
    //  R4 限时：到期惰性结算
    // ============================================================
    /// <summary>
    /// 扫描所有内存中的对局：若为限时对局、正在 Playing 且 DeadlineUtc &lt;= now，则执行超时结算。
    /// 幂等；结算后立即持久化并广播 StateUpdated。所有 load / serve state 的入口都先调用本方法。
    /// </summary>
    public int EnsureTimedDeadlinesLocked(DateTime now)
    {
        // R4：支持测试/运维直接用 sqlite 把库里的 DeadlineUtc 改到过去来强制到期。
        // 每次 sweep 先从 DB 对账「Playing 且限时」的对局：仅当库里的 DeadlineUtc 比内存更早时采用（把内存 deadline 提前）。
        if (_sessions.Values.Any(s => s.TimeLimitMinutes > 0 && s.Status == "Playing" && s.DeadlineUtc.HasValue))
        {
            try
            {
                List<(string Id, DateTime? DeadlineUtc)> rows;
                using (var scope = _scopeFactory.CreateScope())
                {
                    var db = scope.ServiceProvider.GetRequiredService<PackSortDbContext>();
                    lock (_dbLock)
                    {
                        rows = db.Sessions.AsNoTracking()
                            .Where(x => x.TimeLimitMinutes > 0 && x.Status == "Playing" && x.DeadlineUtc != null)
                            .Select(x => new { x.Id, x.DeadlineUtc })
                            .ToList()
                            .Select(x => (x.Id, x.DeadlineUtc))
                            .ToList();
                    }
                }
                foreach (var (id, dbDeadline) in rows)
                {
                    if (!dbDeadline.HasValue) continue;
                    if (!_sessions.TryGetValue(id, out var s)) continue;
                    if (s.TimeLimitMinutes <= 0) continue;
                    var dbUtc = DateTime.SpecifyKind(dbDeadline.Value, DateTimeKind.Utc);
                    lock (s)
                    {
                        if (s.Status == "Playing" && s.DeadlineUtc.HasValue && dbUtc < s.DeadlineUtc.Value)
                            s.DeadlineUtc = dbUtc;
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "PackSort 限时对账读取 DB 失败（忽略，按内存 deadline 继续）");
            }
        }

        var settled = new List<(string SessionId, PackSortStateDto State)>();
        foreach (var s in _sessions.Values)
        {
            if (s.TimeLimitMinutes <= 0 || s.Status != "Playing" || !s.DeadlineUtc.HasValue) continue;
            if (s.DeadlineUtc.Value > now) continue;
            lock (s)
            {
                if (SettleTimedOutLocked(s, now))
                    settled.Add((s.Id, BuildStateLocked(s)));
            }
        }
        foreach (var (sid, state) in settled)
            _ = BroadcastAsync(sid, state);
        return settled.Count;
    }

    /// <summary>
    /// 限时到期结算（必须在 session 锁内调用）。只有「限时 + Playing + deadline 已到」才生效，返回是否本次完成结算。
    /// 口径：未完成订单 Status=Expired / Stage=expired（不再计件、不扣款、不可操作）；仍 active 的事件置 failed 并追加 event_fail（奖励 0）；
    /// Finished + TimedOut=true + FinishedAtUtc=DeadlineUtc + DurationSeconds=TimeLimitMinutes*60；重算汇总后持久化。
    /// </summary>
    private bool SettleTimedOutLocked(Session s, DateTime now)
    {
        if (s.TimeLimitMinutes <= 0 || s.Status != "Playing" || !s.DeadlineUtc.HasValue) return false;
        var deadline = s.DeadlineUtc.Value;
        if (deadline > now) return false;

        // 1) 未完成订单：统一作废为 Expired / Stage=expired；已完成订单保持 Completed / done。
        foreach (var o in s.Orders)
        {
            if (o.Status == "Completed") continue;
            o.Status = "Expired";
            o.Stage = "expired";
        }

        // 2) 仍处于 active 的 AI 事件：失败，不给奖励，追加 event_fail（amount 0）。
        foreach (var inc in s.Incidents.Where(i => i.Status == "active").ToList())
        {
            inc.Status = "failed";
            inc.ResolvedAtUtc = now;
            inc.Awarded = 0m;
            inc.ResultMessage = $"限时结束，事件未完成：订单 #{inc.Seq:00}「{inc.OrderName}」未在 {s.TimeLimitMinutes} 分钟限时内完成，事件奖励 ¥{inc.Bonus:0.00} 作废。";
            s.EventCount++;
            AppendEventLocked(s, "event_fail", "error", "AI 事件未达成 · 限时结束",
                $"限时结束，订单 #{inc.Seq:00}「{inc.OrderName}」的 AI 事件未完成，事件奖励 ¥{inc.Bonus:0.00} 作废。",
                inc.Seq, inc.Type, inc.OrderId, null, 0m);
        }

        // 3) 沿用正常结算口径重算汇总（与 History / Overview / Leaderboard 一致）。
        s.Earned = Math.Round(s.Orders.Where(o => o.Status == "Completed").Sum(o => o.PieceAmount), 2);
        s.EventBonus = Math.Round(s.Incidents.Where(i => i.Status == "success").Sum(i => i.Awarded), 2);
        s.Deducted = Math.Round(s.Orders.Sum(o => o.PenaltyAmount), 2);
        s.Net = Math.Round(s.Earned + s.EventBonus - s.Deducted, 2);
        s.CompletedOrders = s.Orders.Count(o => o.Status == "Completed");
        s.CleanStreak = 0;
        s.Status = "Finished";
        s.TimedOut = true;
        s.FinishedAtUtc = deadline;
        s.DurationSeconds = s.TimeLimitMinutes * 60;
        s.Grade = ComputeGrade(s);
        s.Revision++;
        AppendEventLocked(s, "settled", "info", "限时结束 · 超时结算",
            $"限时 {s.TimeLimitMinutes} 分钟已到，完成 {s.CompletedOrders}/{s.Orders.Count} 单；计件 ¥{s.Earned:0.00} + 事件奖励 ¥{s.EventBonus:0.00} − 扣款 ¥{s.Deducted:0.00}，本局净收入 ¥{s.Net:0.00}，评级 {s.Grade}。未完成订单已作废，不再计件。",
            null, "timed_out", null, null, s.Net);
        PersistLocked(s);
        return true;
    }

    private void StartRoundLocked(Session s, DateTime now)
    {
        s.ConnectedAtUtc = now;
        s.Status = "Playing";
        s.Orders = GenerateOrders(s.Settings, s.Difficulty, s.TimeLimitMinutes);
        s.IncidentPlan = BuildIncidentPlan(s.Orders.Count, s.Difficulty);
        s.Incidents = new List<PackSortIncident>();
        s.EventBonus = 0m;
        s.EventCount = 0;
        s.CleanStreak = 0;
        // R4 限时：扫码端成功连接、开始发单时起算；不限时对局无 deadline。
        s.TimedOut = false;
        s.DeadlineUtc = s.TimeLimitMinutes > 0 ? now.AddMinutes(s.TimeLimitMinutes) : null;
        s.Revision++;
        AppendEventLocked(s, "connected", "success", "扫码端已连接",
            $"{s.RoomCode} 实时通道已建立 · 已自动接取 {s.Orders.Count} 张包装订单与快递单",
            null, "connected", null);
        // 第 1 单在开场即激活；若事件计划落在第 1 单则立即触发（当前排期从第 2 单起）。
        var first = ActiveOrderLocked(s);
        if (first != null) TriggerEventsForOrderLocked(s, first, now);
    }

    private static List<PackSortOrder> GenerateOrders(PackSortSettings settings, string difficulty = "basic", int timeLimitMinutes = 0)
    {
        var def = PackSortCatalog.Difficulty(difficulty);
        var tierSpecs = PackSortCatalog.SpecsFor(def.Code);
        var tierItems = PackSortCatalog.ItemsFor(def.Code);

        List<string> chosen;
        if (timeLimitMinutes > 0)
        {
            // R4 限时模式：从本难度全量货品池随机打乱后取前 N 单（basic 24 / advanced 30 / master 36），保证同局 SKU 不重复。
            var pool = tierItems.Select(i => i.Sku).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            Shuffle(pool);
            var target = Math.Min(TimedOrderTarget(def.Code), pool.Count);
            chosen = pool.Take(target).ToList();
        }
        else
        {
            // 不计时：沿用 R1–R3 的 ordersPerRound + offset（4–12）与规格桶逻辑，行为不变。
            var count = Math.Clamp(settings.OrdersPerRound + def.OrderOffset, 4, 12);

            // 每个“规格桶”确保对应箱型至少出现一次；订单数多于桶数时，从本难度的其余商品中补齐。
            var buckets = def.Buckets.OrderBy(_ => Random.Shared.Next()).ToList();
            chosen = new List<string>();
            foreach (var b in buckets)
            {
                if (chosen.Count >= count) break;
                chosen.Add(b[Random.Shared.Next(b.Length)]);
            }
            if (chosen.Count < count)
            {
                var rest = tierItems.Select(i => i.Sku).Where(k => !chosen.Contains(k)).ToList();
                Shuffle(rest);
                var needed = count - chosen.Count;
                for (var i = 0; i < needed && i < rest.Count; i++) chosen.Add(rest[i]);
            }
            Shuffle(chosen);
        }

        var orders = new List<PackSortOrder>();
        for (var i = 0; i < chosen.Count; i++)
        {
            var item = PackSortCatalog.Item(chosen[i])!;
            var spec = PackSortCatalog.Recommend(item.DimsCm, item.WeightKg, tierSpecs, item.PackCode);
            var seq = i + 1;
            var orderNo = $"PS-{RandomToken(4)}-{seq:00}";
            var fields = new List<PackSortNumericField>();
            if (item.NumericKind != "none")
            {
                fields.Add(new PackSortNumericField
                {
                    Key = "qty",
                    Label = "包装数量",
                    Hint = "本单合计几件商品",
                    Value = item.Qty.ToString(),
                    MaxLength = 1
                });
                switch (item.NumericKind)
                {
                    case "qty_box":
                        fields.Add(new PackSortNumericField
                        {
                            Key = "box",
                            Label = "箱号",
                            Hint = "所用纸箱的编号（1–9）",
                            Value = Random.Shared.Next(1, 10).ToString(),
                            MaxLength = 1
                        });
                        break;
                    case "qty_serial":
                        fields.Add(new PackSortNumericField
                        {
                            Key = "serial",
                            Label = "序号",
                            Hint = "本单在本局中的顺序号（两位数）",
                            Value = seq.ToString("00"),
                            MaxLength = 2
                        });
                        break;
                    case "qty_confirm":
                        var confirmMax = def.ConfirmDigits >= 3 ? 1000 : 100;
                        var confirmMin = def.ConfirmDigits >= 3 ? 100 : 10;
                        fields.Add(new PackSortNumericField
                        {
                            Key = "confirm",
                            Label = "订单确认码",
                            Hint = def.ConfirmDigits >= 3 ? "订单确认码（三位数）" : "订单确认码（两位数）",
                            Value = Random.Shared.Next(confirmMin, confirmMax).ToString(),
                            MaxLength = def.ConfirmDigits >= 3 ? 3 : 2
                        });
                        break;
                }
                if (def.ExtraNumericFields >= 1)
                {
                    fields.Add(new PackSortNumericField
                    {
                        Key = "batch",
                        Label = "批次号",
                        Hint = "本单所属批次（1–9）",
                        Value = Random.Shared.Next(1, 10).ToString(),
                        MaxLength = 1
                    });
                }
                if (def.ExtraNumericFields >= 2)
                {
                    fields.Add(new PackSortNumericField
                    {
                        Key = "line",
                        Label = "流水号",
                        Hint = "本单流水号（三位数）",
                        Value = Random.Shared.Next(100, 1000).ToString(),
                        MaxLength = 3
                    });
                }
            }
            orders.Add(new PackSortOrder
            {
                Id = "o" + seq,
                Seq = seq,
                OrderNo = orderNo,
                Barcode = "PSORD:" + orderNo,
                Sku = item.Sku,
                Name = item.Name,
                NameEn = item.NameEn,
                Image = item.Image,
                DimsCm = item.DimsCm,
                WeightKg = item.WeightKg,
                Spec = spec.Code,
                Labels = item.Labels.ToList(),
                NumericKind = item.NumericKind,
                NumericFields = fields,
                PieceAmount = Math.Round(settings.PieceRateFor(spec.Code), 2),
                Status = seq == 1 ? "Active" : "Queued",
                Stage = "awaiting_order",
                SpecReason = BuildSpecReason(item, spec),
                StartedAtUtc = seq == 1 ? DateTime.UtcNow : null
            });
        }
        return orders;
    }

    private static string BuildSpecReason(PackSortItemDef item, PackSortSpecDef spec)
    {
        if (!string.IsNullOrEmpty(item.PackCode))
            return $"物品「{item.Name}」需使用专用包装「{spec.Name}」（{spec.Code} · {spec.DimText} · 限重 {spec.MaxWeightKg:0.#} kg），请直接扫描该包装规格条码。";
        var dims = string.Join(" × ", item.DimsCm);
        return $"物品三边 {dims} cm 各留 1 cm 缓冲，{spec.Name}（{spec.Code} · {spec.DimText}）是能装下它的最小标准箱型；重量 {item.WeightKg:0.00} kg ≤ 限重 {spec.MaxWeightKg:0.#} kg。";
    }

    private static void Shuffle<T>(IList<T> list)
    {
        for (var i = list.Count - 1; i > 0; i--)
        {
            var j = Random.Shared.Next(i + 1);
            (list[i], list[j]) = (list[j], list[i]);
        }
    }

    // ============================================================
    //  AI 调度 · 突发事件（rush 加急件 / bulletin 临时新规 / audit VIP 巡检）
    // ============================================================
    private static readonly string[] IncidentPattern = { "bulletin", "rush", "audit", "bulletin", "rush" };

    private static int IncidentCountFor(string difficultyCode) => difficultyCode switch
    {
        "advanced" => 4,
        "master" => 5,
        _ => 2
    };

    /// <summary>把突发事件均匀铺在整局订单上（不落在第 1 单），类型按 临时新规→加急件→VIP巡检 轮换。</summary>
    private static List<PackSortIncidentPlanItem> BuildIncidentPlan(int orderCount, string difficultyCode)
    {
        var k = Math.Min(IncidentCountFor(difficultyCode), Math.Max(0, orderCount - 1));
        var plan = new List<PackSortIncidentPlanItem>();
        var used = new HashSet<int>();
        for (var i = 0; i < k; i++)
        {
            var seq = (int)Math.Round((i + 1) * (orderCount + 1.0) / (k + 1));
            seq = Math.Clamp(seq, 2, orderCount);
            while (!used.Add(seq))
            {
                seq = seq < orderCount ? seq + 1 : 2;
            }
            plan.Add(new PackSortIncidentPlanItem { Seq = seq, Type = IncidentPattern[i % IncidentPattern.Length], Triggered = false });
        }
        return plan.OrderBy(p => p.Seq).ToList();
    }

    private static decimal AiIntensityFor(Session s) => Math.Round(1.0m + 0.10m * Math.Max(0, s.CleanStreak), 2);

    private static string AiModeFor(decimal intensity) => intensity >= 1.55m ? "极限调度" : intensity >= 1.25m ? "动态加压" : "稳健调度";

    private static decimal IncidentBaseBonus(string type) => type switch
    {
        "rush" => 1.5m,
        "audit" => 2.5m,
        _ => 2.0m
    };

    private static string IncidentTitle(string type) => type switch
    {
        "rush" => "AI 事件 · 加急件",
        "audit" => "AI 事件 · VIP 巡检",
        _ => "AI 事件 · 临时新规"
    };

    private static string IncidentTone(string type) => type switch
    {
        "rush" => "red",
        "audit" => "violet",
        _ => "amber"
    };

    private static string IncidentIcon(string type) => type switch
    {
        "rush" => "bi-stopwatch",
        "audit" => "bi-shield-check",
        _ => "bi-megaphone"
    };

    private static PackSortIncident? ActiveIncidentLocked(Session s)
        => s.Incidents.FirstOrDefault(i => i.Status == "active");

    private static string IncidentAlertMessage(Session s, PackSortIncident inc)
    {
        return inc.Type switch
        {
            "rush" => $"AI 调度把订单 #{inc.Seq:00}「{inc.OrderName}」标记为加急件：须在 {inc.DeadlineSeconds} 秒内完成，超时奖励作废；准时完成可获 ¥{inc.Bonus:0.00} 事件奖励。",
            "audit" => $"AI 调度启动 VIP 巡检：接下来连续 2 单零失误完成，可获 ¥{inc.Bonus:0.00} 事件奖励；期间任一违规将导致巡检失败。",
            _ => $"AI 调度临时加规：订单 #{inc.Seq:00}「{inc.OrderName}」须额外加贴「{inc.ExtraLabelName}」标签，完成本单可获 ¥{inc.Bonus:0.00} 事件奖励。"
        };
    }

    private static string IncidentResultMessage(PackSortIncident inc)
    {
        if (inc.ResultMessage != null) return inc.ResultMessage;
        return inc.Type switch
        {
            "rush" => $"加急件 · 订单 #{inc.Seq:00}「{inc.OrderName}」限时 {inc.DeadlineSeconds} 秒，准时完成可获 ¥{inc.Bonus:0.00} 事件奖励。",
            "audit" => $"VIP 巡检进行中：接下来连续 2 单零失误完成可获 ¥{inc.Bonus:0.00} 事件奖励；任一违规将导致失败。",
            _ => $"临时新规：订单 #{inc.Seq:00}「{inc.OrderName}」须加贴「{inc.ExtraLabelName}」标签，完成可获 ¥{inc.Bonus:0.00} 事件奖励。"
        };
    }

    private void TriggerEventsForOrderLocked(Session s, PackSortOrder order, DateTime now)
    {
        if (s.Incidents == null) s.Incidents = new List<PackSortIncident>();
        if (s.IncidentPlan == null) s.IncidentPlan = new List<PackSortIncidentPlanItem>();
        foreach (var p in s.IncidentPlan.Where(p => !p.Triggered && p.Seq == order.Seq).ToList())
        {
            p.Triggered = true;
            var intensity = AiIntensityFor(s);
            var mode = AiModeFor(intensity);
            if (p.Type == "audit") s.CleanStreak = 0; // 巡检开始，从当前单重新计数
            var def = PackSortCatalog.Difficulty(s.Difficulty);
            var inc = new PackSortIncident
            {
                Id = $"ev-{order.Seq:00}-{p.Type}",
                Seq = order.Seq,
                Type = p.Type,
                Status = "active",
                OrderId = order.Id,
                OrderNo = order.OrderNo,
                OrderName = order.Name,
                Bonus = Math.Round(IncidentBaseBonus(p.Type) * intensity, 2),
                Intensity = intensity,
                AiMode = mode,
                CreatedAtUtc = now
            };
            if (p.Type == "bulletin")
            {
                var pool = def.LabelIds.Where(id => !order.Labels.Contains(id)).ToList();
                if (pool.Count == 0) pool = new List<string> { "FRAGILE" };
                var extraId = pool[Random.Shared.Next(pool.Count)];
                var extraDef = PackSortCatalog.Label(extraId);
                inc.ExtraLabelId = extraId;
                inc.ExtraLabelName = extraDef?.Name ?? extraId;
                if (!order.Labels.Contains(extraId)) order.Labels.Add(extraId);
                if (!order.ExtraLabels.Contains(extraId)) order.ExtraLabels.Add(extraId);
            }
            else if (p.Type == "rush")
            {
                inc.DeadlineSeconds = s.Difficulty switch { "master" => 45, "advanced" => 50, _ => 55 };
                inc.DeadlineUtc = now.AddSeconds(inc.DeadlineSeconds);
            }
            s.Incidents.Add(inc);
            var ev = AppendEventLocked(s, "event_alert", "warning", IncidentTitle(inc.Type),
                IncidentAlertMessage(s, inc), order.Seq, inc.Type, order.Id, null, 0);
            ev.Amount = 0m;
        }
    }

    private void AwardIncidentLocked(Session s, PackSortIncident inc, PackSortOrder order, DateTime now, string message)
    {
        inc.Status = "success";
        inc.ResolvedAtUtc = now;
        inc.Awarded = inc.Bonus;
        inc.ResultMessage = message;
        s.EventBonus = Math.Round(s.EventBonus + inc.Bonus, 2);
        s.EventCount++;
        s.Net = Math.Round(s.Earned + s.EventBonus - s.Deducted, 2);
        AppendEventLocked(s, "event_bonus", "success", "AI 事件奖励 · 已发放", message,
            order.Seq, inc.Type, order.Id, null, inc.Bonus);
    }

    private void FailIncidentLocked(Session s, PackSortIncident inc, PackSortOrder order, DateTime now, string message)
    {
        inc.Status = "failed";
        inc.ResolvedAtUtc = now;
        inc.Awarded = 0m;
        inc.ResultMessage = message;
        s.EventCount++;
        AppendEventLocked(s, "event_fail", "error", "AI 事件未达成 · 奖励作废", message,
            order.Seq, inc.Type, order.Id, null, 0);
    }

    /// <summary>订单完成时结算与其相关的事件（bulletin 加贴成功 / rush 是否准时 / audit 连续零失误进度）。</summary>
    private void ResolveIncidentsForCompletedOrderLocked(Session s, PackSortOrder order, DateTime now)
    {
        foreach (var inc in s.Incidents.Where(i => i.Status == "active").ToList())
        {
            if (inc.Type == "bulletin" && inc.OrderId == order.Id)
            {
                AwardIncidentLocked(s, inc, order, now,
                    $"临时新规已执行：订单 #{inc.Seq:00} 已加贴「{inc.ExtraLabelName}」标签并完成包装，事件奖励 ¥{inc.Bonus:0.00} 已发放。");
            }
            else if (inc.Type == "rush" && inc.OrderId == order.Id)
            {
                if (inc.DeadlineUtc.HasValue && now <= inc.DeadlineUtc.Value)
                {
                    AwardIncidentLocked(s, inc, order, now,
                        $"加急件准时完成：订单 #{inc.Seq:00}「{inc.OrderName}」在 {inc.DeadlineSeconds} 秒限时内完成，事件奖励 ¥{inc.Bonus:0.00} 已发放。");
                }
                else
                {
                    FailIncidentLocked(s, inc, order, now,
                        $"加急件超时：订单 #{inc.Seq:00}「{inc.OrderName}」未能在 {inc.DeadlineSeconds} 秒内完成，事件奖励作废。");
                }
            }
            else if (inc.Type == "audit")
            {
                if (s.CleanStreak >= 2)
                {
                    AwardIncidentLocked(s, inc, order, now,
                        $"VIP 巡检通过：连续 2 单零失误完成，事件奖励 ¥{inc.Bonus:0.00} 已发放。");
                }
            }
        }
    }

    // ============================================================
    //  核心动作：扫码 / 数字确认
    // ============================================================
    public PackSortActionResponse? Act(string sessionId, int? userId, PackSortActionRequest req)
    {
        if (!_sessions.TryGetValue(sessionId, out var s)) return null;
        var isOwner = userId.HasValue && userId.Value == s.UserId;
        var isScanner = !string.IsNullOrEmpty(req.Key) && string.Equals(req.Key, s.ScannerKey, StringComparison.Ordinal);
        if (!isOwner && !isScanner) return null;

        // R4：到点后先结算，迟到动作只会拿到已结算 state（不扣款、不加分）。
        EnsureTimedDeadlinesLocked(DateTime.UtcNow);
        PackSortActionResponse response;
        PackSortStateDto state;
        var settledInAct = false;
        lock (s)
        {
            var now = DateTime.UtcNow;
            if (isScanner) s.ScannerSeenAtUtc = now;
            if (SettleTimedOutLocked(s, now)) settledInAct = true;
            var actionId = (req.ActionId ?? "").Trim();
            if (actionId.Length > 96) actionId = actionId[..96];

            if (actionId.Length > 0 && s.ActionCache.TryGetValue(actionId, out var cached))
            {
                state = BuildStateLocked(s);
                var cachedEvents = cached.Events.Select(ToEventDto).ToList();
                var cachedResp = new PackSortActionResponse
                {
                    Ok = cached.Ok,
                    Outcome = cached.Outcome,
                    Message = cached.Message,
                    Duplicate = true,
                    Events = cachedEvents,
                    Event = cachedEvents.LastOrDefault(),
                    State = state
                };
                if (s.MaterialMode == "goods") SanitizeActionForGoods(cachedResp);
                if (settledInAct) _ = BroadcastAsync(sessionId, state);
                return cachedResp;
            }

            ActOutcome outcome;
            if (s.Status != "Playing")
            {
                var msg = s.Status == "Finished"
                    ? (s.TimedOut ? "本局已到时限并完成结算，迟到操作不再计分或扣款。" : "本局已结算完成，如需继续请开始新的一局。")
                    : s.Status == "Abandoned" ? "本局已放弃，请重新开始。"
                    : "扫码端尚未完成连接，请稍候。";
                outcome = new ActOutcome { Ok = true, Outcome = "ignored", Message = msg };
            }
            else
            {
                var type = (req.Type ?? "").Trim().ToLowerInvariant();
                if (type == "numeric")
                {
                    // 数字输入与确认只允许扫码端弹出的九宫格完成；显示端仅展示要求值。
                    outcome = !isScanner
                        ? new ActOutcome
                        {
                            Ok = false,
                            Outcome = "forbidden",
                            Message = "数字确认请使用扫码端弹出的数字九宫格完成，显示端仅展示要求值。"
                        }
                        : HandleNumericLocked(s, req.Values, now);
                }
                else if (type == "scan")
                    outcome = HandleScanLocked(s, req.RawCode, now);
                else
                    outcome = new ActOutcome { Ok = false, Outcome = "ignored", Message = "未知的操作类型。" };

                if (outcome.Outcome != "ignored" && outcome.Outcome != "forbidden")
                {
                    s.Revision++;
                    PersistLockedIfPlayingOrFinished(s);
                }
                if (actionId.Length > 0 && outcome.Outcome != "forbidden")
                {
                    if (s.ActionCache.Count >= MaxActionCache)
                    {
                        var firstKey = s.ActionCache.Keys.FirstOrDefault();
                        if (firstKey != null) s.ActionCache.Remove(firstKey);
                    }
                    s.ActionCache[actionId] = new CachedAction
                    {
                        Ok = outcome.Ok,
                        Outcome = outcome.Outcome,
                        Message = outcome.Message,
                        Events = outcome.Events.ToList()
                    };
                }
            }

            state = BuildStateLocked(s);
            var evDtos = outcome.Events.Select(ToEventDto).ToList();
            response = new PackSortActionResponse
            {
                Ok = outcome.Ok,
                Outcome = outcome.Outcome,
                Message = outcome.Message,
                Duplicate = false,
                Events = evDtos,
                Event = evDtos.LastOrDefault(),
                State = state
            };
            if (s.MaterialMode == "goods") SanitizeActionForGoods(response);
        }

        if (settledInAct) _ = BroadcastAsync(sessionId, state);
        if (response.Outcome != "ignored" && response.Outcome != "forbidden")
            _ = BroadcastAsync(sessionId, state);
        return response;
    }

    /// <summary>goods 模式：action 响应（含回放的 actionId 缓存）里的文案统一净化，确保不出现 PSORD:/PSSPEC:/PSLABEL:/PSNUM: 原始码。</summary>
    private static void SanitizeActionForGoods(PackSortActionResponse resp)
    {
        resp.Message = SanitizeGoodsText(resp.Message);
        foreach (var e in resp.Events)
        {
            e.Title = SanitizeGoodsText(e.Title);
            e.Message = SanitizeGoodsText(e.Message);
        }
        if (resp.Event != null)
        {
            resp.Event.Title = SanitizeGoodsText(resp.Event.Title);
            resp.Event.Message = SanitizeGoodsText(resp.Event.Message);
        }
    }

    private static bool HasKnownCodePrefix(string raw) =>
        raw.StartsWith("PSORD:", StringComparison.Ordinal)
        || raw.StartsWith("PSSPEC:", StringComparison.Ordinal)
        || raw.StartsWith("PSLABEL:", StringComparison.Ordinal)
        || raw.StartsWith("PSNUM:", StringComparison.Ordinal);

    private ActOutcome HandleScanLocked(Session s, string? rawInput, DateTime now)
    {
        var raw = (rawInput ?? "").Trim();
        var active = ActiveOrderLocked(s);
        var isGoods = s.MaterialMode == "goods";
        if (raw.Length == 0)
            return Ignore("没有识别到条码内容，请重新扫描。");
        if (raw.Length > 96) raw = raw[..96];

        var st = s.Settings;

        // ---------- R4 goods 模式：商品条码 PSSKU:<sku> 作为接单动作（等价于订单条码） ----------
        // 非 goods 模式收到 PSSKU 一律按错码/忽略处理，不改变原有 digital/physical 行为。
        if (raw.StartsWith(GoodsSkuPrefix, StringComparison.Ordinal))
        {
            if (isGoods) return HandleGoodsSkuScanLocked(s, active, raw, now);
            if (active == null) return Ignore("当前没有待包装的订单，请稍候。");
            return Penalty(s, active, "wrong_code", "扫错条码 · 扣款",
                "当前物料模式不支持商品条码，请核对后重新扫描当前订单条码。", st.PenaltyWrongCode);
        }

        if (active == null)
            return Ignore("当前没有待包装的订单，请稍候。");

        // 数字确认码：由扫码端在数字输入区本地填入，这里仅做无扣款提示
        if (raw.StartsWith("PSNUM:", StringComparison.Ordinal))
        {
            var digit = raw["PSNUM:".Length..];
            if (digit.Length == 1 && digit[0] >= '0' && digit[0] <= '9')
                return Ignore("数字确认码已识别，请在数字输入区填写后点击「确认数字」。");
        }

        // ---------- R4 goods 模式：保留人工输入（plain 文本依次匹配 orderNo，再匹配 sku；仅 goods 匹配 sku） ----------
        if (isGoods && !HasKnownCodePrefix(raw))
        {
            var byOrderNo = s.Orders.FirstOrDefault(o => string.Equals(o.OrderNo, raw, StringComparison.OrdinalIgnoreCase));
            if (byOrderNo != null)
            {
                // goods 下输入当前订单号 ≡ 扫当前订单商品条码（走同一状态机：接单 + 自动规格/标签）。
                if (ReferenceEquals(byOrderNo, active))
                    return HandleGoodsSkuScanLocked(s, active, GoodsSkuPrefix + active.Sku, now);
                if (byOrderNo.Status == "Completed")
                    return Ignore("该订单已完成包装，无需重复扫码。");
                return Penalty(s, active, "wrong_order", "扫错订单 · 扣款",
                    $"当前工位应处理订单 {active.OrderNo}，输入的不是当前订单，请核对后重新扫描当前订单商品条码。", st.PenaltyWrongOrder);
            }
            else if (s.Orders.Any(o => string.Equals(o.Sku, raw, StringComparison.OrdinalIgnoreCase)))
            {
                return HandleGoodsSkuScanLocked(s, active, GoodsSkuPrefix + raw, now);
            }
        }

        // ---------- 1) 订单条码 ----------
        if (raw.StartsWith("PSORD:", StringComparison.Ordinal))
        {
            if (raw == active.Barcode)
            {
                // goods 模式：订单条码/订单号入口统一并入 PSSKU 状态机（接单 + 自动规格/标签 + 数字或完成）。
                if (isGoods)
                    return HandleGoodsSkuScanLocked(s, active, GoodsSkuPrefix + active.Sku, now);
                if (active.Stage == "awaiting_order")
                {
                    active.Stage = "awaiting_spec";
                    active.StartedAtUtc ??= now;
                    s.SuccessActions++;
                    var ev = AppendEventLocked(s, "order_ok", "success", "订单条码已识别",
                        $"{active.OrderNo} · {active.Name} 已进入包装工位，请核对系统推荐的包装规格与标签要求。",
                        active.Seq, null, active.Id);
                    return Success("订单已识别，请扫描对应的包装规格条码。", ev);
                }
                return Ignore(isGoods ? "该订单已接单，无需重复操作。" : "该订单条码已扫描，无需重复操作。");
            }
            var other = s.Orders.FirstOrDefault(o => o.Barcode == raw);
            if (other != null && other.Status == "Completed")
                return Ignore("该订单已完成包装，无需重复扫码。");
            if (other != null)
            {
                // goods 模式不泄露其他订单信息。
                var msg = isGoods
                    ? $"当前工位应处理订单 {active.OrderNo}，扫描的订单条码不属于当前订单，请核对后重新扫描当前订单。"
                    : $"当前工位应处理 {active.OrderNo}（{active.Name}），却扫描了 {other.OrderNo}（{other.Name}）的订单条码。";
                return Penalty(s, active, "wrong_order", "扫错订单 · 扣款", msg, st.PenaltyWrongOrder);
            }
            return Penalty(s, active, "wrong_order", "扫错订单 · 扣款",
                isGoods
                    ? "识别到非本局的订单条码，请核对后重新扫描当前订单。"
                    : $"识别到非本局的订单条码 {raw}，请核对订单列表后重新扫描当前订单。", st.PenaltyWrongOrder);
        }

        // ---------- 2) 包装规格条码 ----------
        if (raw.StartsWith("PSSPEC:", StringComparison.Ordinal))
        {
            var code = raw["PSSPEC:".Length..];
            var chosen = PackSortCatalog.Specs.FirstOrDefault(x => x.Code == code);
            var required = PackSortCatalog.Spec(active.Spec);
            if (active.Stage == "awaiting_order")
                return Penalty(s, active, "wrong_code", "操作顺序有误 · 扣款",
                    $"请先扫描当前订单条码 {active.OrderNo}，再扫描包装规格。", st.PenaltyWrongCode);
            if (active.Stage == "awaiting_spec")
            {
                if (chosen != null && chosen.Code == active.Spec)
                {
                    active.Stage = active.Labels.Count > 0 ? "awaiting_labels"
                        : active.NumericFields.Count > 0 ? "awaiting_numeric" : "done";
                    s.SuccessActions++;
                    var ev = AppendEventLocked(s, "spec_ok", "success", "包装规格确认",
                        $"已选用 {required.Name} {required.Code}（{required.DimText} · {required.Material}），箱型与物品尺寸、重量匹配正确。",
                        active.Seq, "spec", active.Id);
                    if (active.Stage == "done")
                    {
                        CompleteOrderLocked(s, active, now);
                        return Success("包装规格确认，本单包装完成。", ev);
                    }
                    var next = active.Stage == "awaiting_labels"
                        ? $"请依次扫描 {active.Labels.Count} 张所需标签。"
                        : "请根据订单要求完成数字确认。";
                    return Success("包装规格确认通过，" + next, ev);
                }
                var got = chosen != null ? $"{chosen.Name} {chosen.Code}（{chosen.DimText}）" : $"未知规格「{code}」";
                return Penalty(s, active, "wrong_spec", "包装规格错误 · 扣款",
                    $"本单物品「{active.Name}」应使用 {required.Name} {required.Code}（{required.DimText}），误扫为 {got}。",
                    st.PenaltyWrongSpec);
            }
            if (chosen != null && chosen.Code == active.Spec)
                return Ignore("该包装规格已确认，无需重复扫描。");
            return Penalty(s, active, "wrong_spec", "包装规格错误 · 扣款",
                $"本单已确认使用 {required.Name} {required.Code}，当前无需再扫描其他包装规格。", st.PenaltyWrongSpec);
        }

        // ---------- 3) 标签条码 ----------
        if (raw.StartsWith("PSLABEL:", StringComparison.Ordinal))
        {
            var labelId = raw["PSLABEL:".Length..];
            var chosen = PackSortCatalog.Label(labelId);
            if (active.Stage == "awaiting_order")
                return Penalty(s, active, "wrong_code", "操作顺序有误 · 扣款",
                    $"请先扫描当前订单条码 {active.OrderNo}，再按「规格 → 标签 → 数字」的顺序完成包装。", st.PenaltyWrongCode);
            if (active.Stage == "awaiting_spec")
            {
                if (chosen != null && active.Labels.Contains(labelId))
                    return Penalty(s, active, "wrong_code", "操作顺序有误 · 扣款",
                        $"请先扫描本单的包装规格 {active.Spec}，再扫描标签条码。", st.PenaltyWrongCode);
                return Penalty(s, active, "wrong_label", "标签错误 · 扣款",
                    chosen != null
                        ? $"本单物品「{active.Name}」无需「{chosen.Name}」标签，请重新核对物品属性与标签要求。"
                        : "识别到未注册的标签条码，请核对标签贴纸。", st.PenaltyWrongLabel);
            }
            if (active.Stage == "awaiting_labels")
            {
                if (chosen == null)
                    return Penalty(s, active, "wrong_label", "标签错误 · 扣款", "识别到未注册的标签条码，请核对标签贴纸。", st.PenaltyWrongLabel);
                if (!active.Labels.Contains(labelId))
                    return Penalty(s, active, "wrong_label", "标签错误 · 扣款",
                        $"本单物品「{active.Name}」无需「{chosen.Name}」标签，请重新核对物品属性与标签要求。", st.PenaltyWrongLabel);
                if (active.AcceptedLabels.Contains(labelId))
                    return Ignore($"「{chosen.Name}」标签已确认，无需重复扫描。");
                active.AcceptedLabels.Add(labelId);
                s.SuccessActions++;
                var accepted = active.AcceptedLabels.Count;
                var total = active.Labels.Count;
                var ev = AppendEventLocked(s, "label_ok", "success", "标签已确认",
                    accepted >= total
                        ? $"「{chosen.Name}」标签已确认，所需 {total} 张标签全部完成。"
                        : $"「{chosen.Name}」标签已确认（{accepted}/{total}），还差 {total - accepted} 张。",
                    active.Seq, "label", active.Id, labelId);
                    if (accepted >= total)
                    {
                        if (active.NumericFields.Count > 0)
                        {
                            active.Stage = "awaiting_numeric";
                            return Success("全部标签已确认，请在数字输入区填写并确认订单数字。", ev);
                        }
                        CompleteOrderLocked(s, active, now);
                        var allEvents = s.Events.SkipWhile(e => !ReferenceEquals(e, ev)).ToList();
                        return Success(allEvents.Last().Type == "settled"
                            ? "全部标签已确认，本单完成，全部订单已结束。"
                            : "全部标签已确认，本单包装完成，计件已入账。", allEvents.ToArray());
                    }
                return Success($"标签已确认（{accepted}/{total}），请继续扫描其余标签。", ev);
            }
            // awaiting_numeric
            if (chosen != null && active.AcceptedLabels.Contains(labelId))
                return Ignore("该标签已确认，无需重复扫描。");
            if (chosen != null && !active.Labels.Contains(labelId))
                return Penalty(s, active, "wrong_label", "标签错误 · 扣款",
                    $"本单物品「{active.Name}」无需「{chosen.Name}」标签。", st.PenaltyWrongLabel);
            return Penalty(s, active, "wrong_code", "操作顺序有误 · 扣款",
                "全部标签已确认，当前阶段请在数字输入区填写并确认订单数字。", st.PenaltyWrongCode);
        }

        // ---------- 4) 其他未知条码 ----------
        return active.Stage switch
        {
            "awaiting_order" => Penalty(s, active, "wrong_code", "操作顺序有误 · 扣款",
                isGoods
                    ? $"当前工位首先需要扫描订单 {active.OrderNo} 的商品条码，请核对后重新扫描。"
                    : $"当前工位首先需要扫描订单条码 {active.OrderNo}，请核对后重新扫描。", st.PenaltyWrongCode),
            "awaiting_spec" => Penalty(s, active, "wrong_code", "扫错条码 · 扣款",
                isGoods
                    ? $"当前需要扫描包装规格条码（PSSPEC:…），识别到的「{SanitizeGoodsText(raw)}」不属于可用物料。"
                    : $"当前需要扫描包装规格条码（PSSPEC:…），识别到的「{raw}」不属于可用物料。", st.PenaltyWrongCode),
            "awaiting_labels" => Penalty(s, active, "wrong_code", "扫错条码 · 扣款",
                $"当前需要扫描本单所需的标签条码，识别到的「{(isGoods ? SanitizeGoodsText(raw) : raw)}」不属于可用物料。", st.PenaltyWrongCode),
            _ => Penalty(s, active, "wrong_code", "扫错条码 · 扣款",
                $"当前为数字确认阶段，无需扫描「{(isGoods ? SanitizeGoodsText(raw) : raw)}」，请在数字输入区填写并确认。", st.PenaltyWrongCode)
        };
    }

    /// <summary>
    /// R4 goods 模式：商品条码 PSSKU:&lt;sku&gt; 是唯一动作（等价于「订单条码 + 规格 + 全部标签」三步合一）。
    /// 状态机：awaiting_order →（扫当前订单的 PSSKU）→ 自动通过推荐规格、自动确认全部所需标签（含临时新规追加的加贴标签）
    ///         → 有数字项：awaiting_numeric（扫码端九宫格提交后完成）；无数字项：直接 CompleteOrderLocked。
    /// - 无进行中订单：匹配本局 Status=="Queued" 且 Sku==sku 的订单（同 SKU 多张取 Seq 最小）并接单；找不到 → 按错码扣款（文案不泄露别单信息）。
    /// - 已有 active order：SKU 相同 → 接单/推进/幂等提示，不扣款；不同 → 按「扫错订单」扣款（文案不泄露别单信息）。
    /// - 仍保留 PSSPEC:/PSLABEL:/数字九宫格 的兼容判定；实体物料卡在 goods 下不再是必需步骤。
    /// </summary>
    private ActOutcome HandleGoodsSkuScanLocked(Session s, PackSortOrder? active, string raw, DateTime now)
    {
        var sku = raw[GoodsSkuPrefix.Length..].Trim();
        var st = s.Settings;
        if (active == null)
        {
            var queued = s.Orders
                .Where(o => o.Status == "Queued" && string.Equals(o.Sku, sku, StringComparison.OrdinalIgnoreCase))
                .OrderBy(o => o.Seq)
                .FirstOrDefault();
            if (queued == null)
            {
                var anyQueued = s.Orders.Where(o => o.Status == "Queued").OrderBy(o => o.Seq).FirstOrDefault();
                if (anyQueued == null) return Ignore("当前没有待包装的订单，请稍候。");
                return Penalty(s, anyQueued, "wrong_code", "扫错条码 · 扣款",
                    "未匹配到本局待接订单的商品条码，请核对后重新扫描。", st.PenaltyWrongCode);
            }
            queued.Status = "Active";
            queued.Stage = "awaiting_order";
            queued.StartedAtUtc ??= now;
            active = queued;
        }

        var sameSku = string.Equals(active.Sku, sku, StringComparison.OrdinalIgnoreCase);
        if (!sameSku)
        {
            return Penalty(s, active, "wrong_order", "扫错订单 · 扣款",
                $"当前工位应处理订单 {active.OrderNo}，扫描的商品条码与当前订单不一致，请核对后重新扫描当前订单商品条码。",
                st.PenaltyWrongOrder);
        }

        // 已经在数字确认阶段 / 本单已处理完：重复扫同一商品码只提示，不扣款、不推进。
        if (active.Stage == "awaiting_numeric")
            return Ignore("该订单的商品条码已识别，规格与标签已自动核对通过，请在数字输入区填写并确认订单数字。");
        if (active.Stage == "done")
            return Ignore("该订单已处理完成，无需重复扫描。");

        PackSortEvent? firstEv = null;
        void Remember(PackSortEvent ev)
        {
            if (firstEv == null) firstEv = ev;
        }
        List<PackSortEvent> SinceFirst()
            => firstEv != null
                ? s.Events.SkipWhile(e => !ReferenceEquals(e, firstEv)).ToList()
                : new List<PackSortEvent>();

        // 1) 接单：商品条码即订单条码（awaiting_order → awaiting_spec）
        if (active.Stage == "awaiting_order")
        {
            active.Stage = "awaiting_spec";
            active.StartedAtUtc ??= now;
            s.SuccessActions++;
            Remember(AppendEventLocked(s, "order_ok", "success", "订单条码已识别",
                $"{active.OrderNo} · {active.Name} 已进入包装工位，请核对系统推荐的包装规格与标签要求。",
                active.Seq, null, active.Id));
        }

        // 2) goods 模式：商品条码是唯一动作 —— 自动核对系统推荐规格
        if (active.Stage == "awaiting_spec")
        {
            var spec = PackSortCatalog.Spec(active.Spec);
            active.Stage = "awaiting_labels";
            s.SuccessActions++;
            Remember(AppendEventLocked(s, "spec_ok", "success", "包装规格确认",
                $"已选用 {spec.Name} {spec.Code}（{spec.DimText} · {spec.Material}），箱型与物品尺寸、重量匹配正确。",
                active.Seq, "spec", active.Id));
        }

        // 3) 自动确认本单全部所需标签（含临时新规追加的加贴标签，ExtraLabels 已在 order.Labels 中）
        if (active.Stage == "awaiting_labels")
        {
            foreach (var labelId in active.Labels.ToList())
            {
                if (active.AcceptedLabels.Contains(labelId)) continue;
                active.AcceptedLabels.Add(labelId);
                s.SuccessActions++;
                var ld = PackSortCatalog.Label(labelId);
                var acceptedN = active.AcceptedLabels.Count;
                var total = active.Labels.Count;
                Remember(AppendEventLocked(s, "label_ok", "success", "标签已确认",
                    acceptedN >= total
                        ? $"「{ld?.Name ?? labelId}」标签已确认，所需 {total} 张标签全部完成。"
                        : $"「{ld?.Name ?? labelId}」标签已确认（{acceptedN}/{total}），还差 {total - acceptedN} 张。",
                    active.Seq, "label", active.Id, labelId));
            }
            active.Stage = active.NumericFields.Count > 0 ? "awaiting_numeric" : "done";
        }

        // 4) 无数字项 → 直接完成本单；有数字项 → 停在 awaiting_numeric 等扫码端九宫格提交
        if (active.Stage == "done")
        {
            CompleteOrderLocked(s, active, now);
            var events = SinceFirst();
            if (events.Count == 0 && s.Events.Count > 0) events.Add(s.Events[^1]);
            var last = events[^1];
            var msg = last.Type == "settled"
                ? "商品条码已识别，规格与标签自动核对通过，本单包装完成，全部订单已结束。"
                : "商品条码已识别，规格与标签自动核对通过，本单包装完成，计件已入账。";
            return Success(msg, events.ToArray());
        }

        return Success("商品条码已识别，规格与标签已自动核对通过，请在数字输入区填写并确认订单数字。",
            SinceFirst().ToArray());
    }

    private ActOutcome HandleNumericLocked(Session s, Dictionary<string, string?>? values, DateTime now)
    {
        var active = ActiveOrderLocked(s);
        if (active == null) return Ignore("当前没有待包装的订单，请稍候。");
        var st = s.Settings;
        if (active.Stage != "awaiting_numeric" || active.NumericFields.Count == 0)
        {
            var where = active.Stage switch
            {
                "awaiting_order" => "请先扫描当前订单条码",
                "awaiting_spec" => "请先扫描正确的包装规格条码",
                "awaiting_labels" => "请先完成所需标签的扫描",
                _ => "当前阶段无需数字确认"
            };
            return Penalty(s, active, "wrong_qty", "数字确认错误 · 扣款",
                $"{where}，再填写数字确认。本次提交未生效。", st.PenaltyWrongQty);
        }

        var submitted = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (values != null)
        {
            foreach (var kv in values) submitted[kv.Key] = (kv.Value ?? "").Trim();
        }

        var wrongParts = new List<string>();
        foreach (var f in active.NumericFields)
        {
            submitted.TryGetValue(f.Key, out var got);
            got ??= "";
            if (got.Length == 0)
            {
                wrongParts.Add($"{f.Label}未填写（应为 {f.Value}）");
                continue;
            }
            if (!NumbersEqual(got, f.Value))
                wrongParts.Add($"{f.Label}填成了 {got}（应为 {f.Value}）");
        }
        if (wrongParts.Count > 0)
        {
            return Penalty(s, active, "wrong_qty", "数字确认错误 · 扣款",
                $"提交的数字与订单要求不一致：{string.Join("；", wrongParts)}。请重新核对后再次确认。", st.PenaltyWrongQty);
        }

        // 全部数字正确 → 完成本单
        active.Stage = "done";
        s.SuccessActions++;
        CompleteOrderLocked(s, active, now);
        var last = s.Events[^1];
        // 返回从 order_completed 开始到末尾的全部事件（可能含 event_bonus / event_fail / event_alert / settled）。
        var fromIdx = s.Events.FindLastIndex(e => e.Type == "order_completed");
        if (fromIdx < 0) fromIdx = Math.Max(0, s.Events.Count - 1);
        var tail = s.Events.Skip(fromIdx).ToList();
        return Success(last.Type == "settled"
            ? $"数字确认通过，本单完成，全部订单已结束。{last.Message}"
            : "数字确认通过，本单包装完成，计件已入账。", tail.ToArray());
    }

    private static bool NumbersEqual(string a, string b)
    {
        if (string.Equals(a, b, StringComparison.Ordinal)) return true;
        if (long.TryParse(a, out var x) && long.TryParse(b, out var y)) return x == y;
        return false;
    }

    /// <summary>包装完成：计件入账、推进到下一单或全局结算。</summary>
    private void CompleteOrderLocked(Session s, PackSortOrder order, DateTime now)
    {
        order.Status = "Completed";
        order.Stage = "done";
        order.CompletedAtUtc = now;
        s.CompletedOrders++;
        s.Earned = Math.Round(s.Earned + order.PieceAmount, 2);
        s.CleanStreak = order.PenaltyCount == 0 ? s.CleanStreak + 1 : 0;
        s.Net = Math.Round(s.Earned + s.EventBonus - s.Deducted, 2);

        var spec = PackSortCatalog.Spec(order.Spec);
        var labelNames = order.Labels.Select(id => PackSortCatalog.Label(id)?.Name ?? id).ToList();
        var parts = new List<string> { $"{spec.Name} {spec.Code} 箱型" };
        if (labelNames.Count > 0) parts.Add($"{labelNames.Count} 项标签");
        if (order.NumericFields.Count > 0) parts.Add("数字确认");
        else parts.Add("免数字确认");
        var ev = AppendEventLocked(s, "order_completed", "success", "包装完成 · 计件入账",
            $"{order.OrderNo} · {order.Name} 已通过{string.Join(" / ", parts)}，计件 +¥{order.PieceAmount:0.00}。",
            order.Seq, "complete", order.Id);
        ev.Amount = order.PieceAmount;

        // 结算与本单相关的 AI 突发事件奖励（bulletin 加贴 / rush 加急 / audit 连续零失误）。
        ResolveIncidentsForCompletedOrderLocked(s, order, now);

        var next = s.Orders.FirstOrDefault(o => o.Status == "Queued");
        if (next != null)
        {
            next.Status = "Active";
            next.Stage = "awaiting_order";
            next.StartedAtUtc = now;
            TriggerEventsForOrderLocked(s, next, now);
            return;
        }

        // 全部订单完成 → 结算
        s.Status = "Finished";
        s.FinishedAtUtc = now;
        var begin = s.ConnectedAtUtc ?? now;
        s.DurationSeconds = Math.Max(1, (int)Math.Floor((now - begin).TotalSeconds));
        s.Grade = ComputeGrade(s);
        s.Net = Math.Round(s.Earned + s.EventBonus - s.Deducted, 2);
        AppendEventLocked(s, "settled", "success", "全部订单完成 · 结算完成",
            $"{s.CompletedOrders}/{s.Orders.Count} 单全部合规完成，计件 ¥{s.Earned:0.00} + 事件奖励 ¥{s.EventBonus:0.00} − 扣款 ¥{s.Deducted:0.00}，本局净收入 ¥{s.Net:0.00}，评级 {s.Grade}。",
            null, "settled", null, null, s.Net);
    }

    private static string ComputeGrade(Session s)
    {
        if (s.WrongScans == 0) return "S";
        var denom = s.SuccessActions + s.WrongScans;
        var acc = denom == 0 ? 1.0 : (double)s.SuccessActions / denom;
        if (acc >= 0.90) return "A";
        if (acc >= 0.75) return "B";
        return "C";
    }

    private ActOutcome Penalty(Session s, PackSortOrder order, string kind, string title, string message, decimal amount)
    {
        var multiplier = PackSortCatalog.Difficulty(s.Difficulty).PenaltyMultiplier;
        amount = Math.Round(Math.Max(0m, amount) * multiplier, 2);
        s.Deducted = Math.Round(s.Deducted + amount, 2);
        s.CleanStreak = 0;
        s.Net = Math.Round(s.Earned + s.EventBonus - s.Deducted, 2);
        s.PenaltyCount++;
        s.WrongScans++;
        order.PenaltyCount++;
        order.WrongScans++;
        order.PenaltyAmount = Math.Round(order.PenaltyAmount + amount, 2);
        var ev = AppendEventLocked(s, "deducted", "error", title, message, order.Seq, kind, order.Id, null, -amount);
        var events = new List<PackSortEvent> { ev };
        // VIP 巡检期间出现任何违规，巡检立即失败（奖励作废）。
        foreach (var audit in s.Incidents.Where(i => i.Status == "active" && i.Type == "audit").ToList())
        {
            FailIncidentLocked(s, audit, order, DateTime.UtcNow,
                $"VIP 巡检未通过：订单 #{order.Seq:00}「{order.Name}」出现违规操作，事件奖励 ¥{audit.Bonus:0.00} 作废。");
            events.Add(s.Events[^1]);
        }
        return new ActOutcome
        {
            Ok = false,
            Outcome = "error",
            Message = message,
            Events = events
        };
    }

    private static ActOutcome Success(string message, params PackSortEvent[] events) => new()
    {
        Ok = true,
        Outcome = "success",
        Message = message,
        Events = events.ToList()
    };

    private static ActOutcome Ignore(string message) => new()
    {
        Ok = true,
        Outcome = "ignored",
        Message = message,
        Events = new List<PackSortEvent>()
    };

    private PackSortEvent AppendEventLocked(Session s, string type, string outcome, string title, string message,
        int? orderSeq, string? kind, string? orderId, string? labelId = null, decimal amount = 0)
    {
        var ev = new PackSortEvent
        {
            Seq = ++s.NextSeq,
            AtUtc = DateTime.UtcNow,
            Type = type,
            Outcome = outcome,
            Kind = kind,
            Title = title,
            Message = message,
            Amount = amount,
            OrderId = orderId
        };
        s.Events.Add(ev);
        if (s.Events.Count > MaxEvents) s.Events.RemoveRange(0, s.Events.Count - MaxEvents);
        return ev;
    }

    private static PackSortOrder? ActiveOrderLocked(Session s)
        => s.Orders.FirstOrDefault(o => o.Status == "Active") ?? s.Orders.FirstOrDefault(o => o.Status == "Queued" && o.Stage != "done");

    // ============================================================
    //  SignalR 连接登记 / 在线状态
    // ============================================================
    public bool CanJoin(string sessionId, string role, int? userId, string? key)
    {
        if (!_sessions.TryGetValue(sessionId, out var s)) return false;
        EnsureTimedDeadlinesLocked(DateTime.UtcNow);
        if (role == "display") return userId.HasValue && userId.Value == s.UserId;
        if (role == "scanner")
            return (!string.IsNullOrEmpty(key) && string.Equals(key, s.ScannerKey, StringComparison.Ordinal))
                   || (userId.HasValue && userId.Value == s.UserId);
        return false;
    }

    public void RegisterConnection(string connectionId, string sessionId, string role)
    {
        _connections[connectionId] = new ScannerConn(sessionId, role);
        if (role == "scanner")
        {
            lock (_connLock)
            {
                _scannerConns[sessionId] = _scannerConns.GetValueOrDefault(sessionId) + 1;
            }
        }
    }

    /// <summary>返回需要广播离线状态的 sessionId（最后一个扫码连接断开时）。</summary>
    public string? UnregisterConnection(string connectionId)
    {
        if (!_connections.TryRemove(connectionId, out var conn)) return null;
        if (conn.Role != "scanner") return null;
        lock (_connLock)
        {
            var count = Math.Max(0, _scannerConns.GetValueOrDefault(conn.SessionId) - 1);
            _scannerConns[conn.SessionId] = count;
            if (count == 0) return conn.SessionId;
            return null;
        }
    }

    public PackSortStateDto? TouchAndGetForHub(string sessionId, string role)
    {
        if (!_sessions.TryGetValue(sessionId, out var s)) return null;
        PackSortStateDto state;
        bool settledHere;
        lock (s)
        {
            var now = DateTime.UtcNow;
            if (role == "scanner") s.ScannerSeenAtUtc = now;
            settledHere = SettleTimedOutLocked(s, now);
            state = BuildStateLocked(s);
        }
        if (settledHere) _ = BroadcastAsync(sessionId, state);
        return state;
    }

    public PackSortStateDto? GetStateForPush(string sessionId)
    {
        if (!_sessions.TryGetValue(sessionId, out var s)) return null;
        PackSortStateDto state;
        bool settledHere;
        lock (s)
        {
            var now = DateTime.UtcNow;
            settledHere = SettleTimedOutLocked(s, now);
            state = BuildStateLocked(s);
        }
        if (settledHere) _ = BroadcastAsync(sessionId, state);
        return state;
    }

    public async Task BroadcastAsync(string sessionId, PackSortStateDto state)
    {
        try
        {
            await _hub.Clients.Group(GroupName(sessionId)).SendAsync("StateUpdated", state);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "PackSort 广播失败（轮询兜底仍可用） session={SessionId}", sessionId);
        }
    }

    // ============================================================
    //  DTO 构建
    // ============================================================
    private PackSortStateDto BuildStateLocked(Session s)
    {
        var now = DateTime.UtcNow;
        int scannerConns;
        lock (_connLock) scannerConns = _scannerConns.GetValueOrDefault(s.Id);
        var recentSeen = s.ScannerSeenAtUtc.HasValue && (now - s.ScannerSeenAtUtc.Value) <= ScannerSeenWindow;
        var scannerOnline = s.ConnectedAtUtc.HasValue && (scannerConns > 0 || recentSeen || s.Status == "Finished" && s.ScannerSeenAtUtc.HasValue);

        var def = PackSortCatalog.Difficulty(s.Difficulty);
        var finishedSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var active = ActiveOrderLocked(s);
        var isGoods = s.MaterialMode == "goods";
        var hideRecommendation = !def.ShowRecommendation;
        var orders = s.Orders.Select(o => ToOrderDto(o, hideRecommendation && o.Status != "Completed", s.MaterialMode)).ToList();
        // R4 goods 模式：state 中的事件文案同样净化，确保不出现 PSORD:/PSSPEC:/PSLABEL:/PSNUM: 原始码。
        var events = s.Events.Select(ToEventDto).ToList();
        if (isGoods)
        {
            foreach (var e in events)
            {
                e.Title = SanitizeGoodsText(e.Title);
                e.Message = SanitizeGoodsText(e.Message);
            }
        }
        // R4 goods 模式：每个订单条码方案统一剥离；标签定义与全量标签同样清除原始码与条码图。
        if (isGoods)
        {
            foreach (var l in orders.SelectMany(o => o.LabelDefs))
            {
                l.RawCode = "";
                l.BarcodeUrl = "";
            }
        }
        var allLabels = PackSortCatalog.LabelsFor(def.Code).Select(l => ToLabelDto(l)).ToList();
        if (isGoods)
        {
            foreach (var l in allLabels)
            {
                l.RawCode = "";
                l.BarcodeUrl = "";
            }
        }
        var successAll = s.SuccessActions;
        var wrongAll = s.WrongScans;
        var acc = successAll + wrongAll == 0 ? 100 : (int)Math.Round(successAll * 100.0 / (successAll + wrongAll));
        var elapsed = s.Status switch
        {
            "Playing" => Math.Max(0, (int)Math.Floor((now - (s.ConnectedAtUtc ?? now)).TotalSeconds)),
            "Finished" => s.DurationSeconds,
            _ => 0
        };
        var intensity = AiIntensityFor(s);
        var activeIncident = s.Incidents
            .Where(i => i.Status == "active")
            .OrderByDescending(i => i.OrderId == active?.Id)
            .ThenByDescending(i => i.CreatedAtUtc)
            .FirstOrDefault();
        var nextIncidentSeq = s.IncidentPlan.Where(p => !p.Triggered).OrderBy(p => p.Seq).Select(p => (int?)p.Seq).FirstOrDefault();

        return new PackSortStateDto
        {
            Id = s.Id,
            RoomCode = s.RoomCode,
            ScanPath = $"/PackSort/Scan/{s.RoomCode}?k={s.ScannerKey}",
            Username = s.Username,
            Status = s.Status,
            Difficulty = def.Code,
            DifficultyInfo = ToDifficultyDto(def, true, finishedSet, s.Settings.OrdersPerRound),
            MaterialMode = s.MaterialMode,
            CleanStreak = s.CleanStreak,
            AiIntensity = intensity,
            AiMode = AiModeFor(intensity),
            PlannedIncidentCount = s.IncidentPlan.Count > 0 ? s.IncidentPlan.Count : IncidentCountFor(def.Code),
            NextEventOrderSeq = nextIncidentSeq,
            ActiveIncident = activeIncident != null ? ToIncidentDto(activeIncident) : null,
            Incidents = s.Incidents.Select(ToIncidentDto).ToList(),
            CreatedAtUtc = Iso(s.CreatedAtUtc),
            ConnectedAtUtc = s.ConnectedAtUtc.HasValue ? Iso(s.ConnectedAtUtc.Value) : null,
            FinishedAtUtc = s.FinishedAtUtc.HasValue ? Iso(s.FinishedAtUtc.Value) : null,
            ServerNowUtc = Iso(now),
            // R4 限时：Lobby 期预告限时目标单数；进入 Playing/Finished 后以实际生成订单数为准。
            TotalOrders = s.Status == "Lobby"
                ? (s.TimeLimitMinutes > 0 ? TimedOrderTarget(def.Code) : Math.Clamp(s.Settings.OrdersPerRound + def.OrderOffset, 4, 12))
                : s.Orders.Count,
            CompletedOrders = s.CompletedOrders,
            Earned = Math.Round(s.Earned, 2),
            Deducted = Math.Round(s.Deducted, 2),
            EventBonus = Math.Round(s.EventBonus, 2),
            EventCount = s.EventCount,
            Net = Math.Round(s.Net, 2),
            PenaltyCount = s.PenaltyCount,
            WrongScans = s.WrongScans,
            SuccessActions = s.SuccessActions,
            DurationSeconds = s.DurationSeconds,
            ElapsedSeconds = elapsed,
            AccuracyPct = acc,
            Grade = s.Grade,
            ScannerOnline = scannerOnline,
            Revision = s.Revision,
            ActiveOrderId = active?.Id,
            // R4 限时字段
            TimeLimitMinutes = s.TimeLimitMinutes,
            IsTimed = s.TimeLimitMinutes > 0,
            TimedOut = s.TimedOut,
            DeadlineUtc = s.DeadlineUtc.HasValue ? Iso(s.DeadlineUtc.Value) : null,
            RemainingSeconds = s.Status == "Playing" && s.DeadlineUtc.HasValue
                ? Math.Max(0, (int)Math.Ceiling((s.DeadlineUtc.Value - now).TotalSeconds))
                : 0,
            // R4 goods 字段：仅 goods 模式下发商品条码；其它模式为空。
            GoodsBarcode = isGoods && active != null ? GoodsSkuPrefix + active.Sku : "",
            GoodsBarcodeUrl = isGoods && active != null ? BarcodeUrl(GoodsSkuPrefix + active.Sku, 3, 160) : null,
            Settings = s.Settings.Clone(),
            Orders = orders,
            Events = events,
            Specs = PackSortCatalog.SpecsFor(def.Code),
            AllLabels = allLabels,
            AllDigits = isGoods ? new List<string>() : PackSortNumericCatalog.AllowedDigits.ToList()
        };
    }

    public static PackSortOrderDto ToOrderDto(PackSortOrder o, bool hideRecommendation = false, string materialMode = "digital")
    {
        var isGoods = materialMode == "goods";
        var spec = PackSortCatalog.Spec(o.Spec);
        var labelDefs = o.Labels.Select(id => PackSortCatalog.Label(id)).Where(l => l != null).Select(l => ToLabelDto(l!)).ToList();
        if (isGoods)
        {
            // R4 goods 模式：只保留商品条码（PSSKU:<sku>），其余码全部剥离；数字期望值保留（显示端只读展示/扫码端数字确认用）。
            foreach (var l in labelDefs)
            {
                l.RawCode = "";
                l.BarcodeUrl = "";
            }
        }
        var dims = string.Join(" × ", o.DimsCm);
        return new PackSortOrderDto
        {
            Id = o.Id,
            Seq = o.Seq,
            OrderNo = o.OrderNo,
            Barcode = isGoods ? "" : o.Barcode,
            BarcodeUrl = isGoods ? "" : BarcodeUrl(o.Barcode, 3, 160),
            GoodsBarcode = isGoods ? GoodsSkuPrefix + o.Sku : "",
            GoodsBarcodeUrl = isGoods ? BarcodeUrl(GoodsSkuPrefix + o.Sku, 3, 160) : null,
            Sku = o.Sku,
            Name = o.Name,
            NameEn = o.NameEn,
            Image = o.Image,
            DimsCm = o.DimsCm,
            DimText = dims + " cm",
            WeightKg = o.WeightKg,
            WeightText = o.WeightKg.ToString("0.00") + " kg",
            Spec = hideRecommendation ? "" : spec.Code,
            SpecName = hideRecommendation ? "" : spec.Name,
            SpecEn = hideRecommendation ? "" : spec.NameEn,
            SpecDims = hideRecommendation ? "" : spec.DimText,
            SpecMaxWeight = hideRecommendation ? "" : spec.MaxWeightKg.ToString("0.#") + " kg",
            SpecReason = hideRecommendation
                ? ""
                : (string.IsNullOrEmpty(o.SpecReason)
                    ? $"物品三边 {dims} cm 各留 1 cm 缓冲，{spec.Name}（{spec.Code} · {spec.DimText}）是能装下它的最小标准箱型；重量 {o.WeightKg:0.00} kg ≤ 限重 {spec.MaxWeightKg:0.#} kg。"
                    : o.SpecReason),
            Labels = o.Labels.ToList(),
            ExtraLabels = o.ExtraLabels.ToList(),
            NumericKind = o.NumericKind,
            NumericKindLabel = PackSortNumericCatalog.ShortKind(o.NumericKind),
            NumericFields = o.NumericFields.Select(f => new PackSortNumericFieldDto
            {
                Key = f.Key,
                Label = f.Label,
                Hint = f.Hint,
                Value = f.Value,
                MaxLength = f.MaxLength
            }).ToList(),
            PieceAmount = o.PieceAmount,
            Status = o.Status,
            Stage = o.Stage,
            AcceptedLabels = o.AcceptedLabels.ToList(),
            PenaltyCount = o.PenaltyCount,
            PenaltyAmount = o.PenaltyAmount,
            WrongScans = o.WrongScans,
            RequiredSpecBarcode = (hideRecommendation || isGoods) ? "" : "PSSPEC:" + o.Spec,
            RequiredSpecBarcodeUrl = (hideRecommendation || isGoods) ? null : BarcodeUrl("PSSPEC:" + o.Spec, 2, 110),
            LabelDefs = labelDefs,
            StartedAtUtc = o.StartedAtUtc,
            CompletedAtUtc = o.CompletedAtUtc
        };
    }

    public static PackSortLabelDto ToLabelDto(PackSortLabelDef l) => new()
    {
        Id = l.Id,
        Name = l.Name,
        NameEn = l.NameEn,
        Icon = l.Icon,
        Tone = l.Tone,
        Hint = l.Hint,
        RawCode = l.RawCode,
        BarcodeUrl = BarcodeUrl(l.RawCode, 2, 110)
    };

    public static string BarcodeUrl(string raw, int mw = 2, int h = 140)
        => $"/PackSort/Barcode?text={Uri.EscapeDataString(raw)}&mw={mw}&h={h}";

    public static PackSortIncidentDto ToIncidentDto(PackSortIncident i)
    {
        var active = i.Status == "active";
        var title = i.Type switch
        {
            "rush" => "加急件 · 限时冲刺",
            "audit" => "VIP 巡检 · 零失误挑战",
            _ => "临时新规 · 加贴标签"
        };
        var message = active
            ? i.Type switch
            {
                "rush" => $"AI 调度将订单 #{i.Seq:00}「{i.OrderName}」标记为加急件：须在 {i.DeadlineSeconds} 秒内完成，超时奖励作废；准时完成可获 ¥{i.Bonus:0.00} 事件奖励。",
                "audit" => $"VIP 巡检进行中：接下来连续 2 单零失误完成，可获 ¥{i.Bonus:0.00} 事件奖励；期间任一违规将导致巡检失败。",
                _ => $"AI 调度临时加规：订单 #{i.Seq:00}「{i.OrderName}」须加贴「{i.ExtraLabelName}」标签，完成本单可获 ¥{i.Bonus:0.00} 事件奖励。"
            }
            : (i.ResultMessage ?? "");
        return new PackSortIncidentDto
        {
            Id = i.Id,
            Seq = i.Seq,
            Type = i.Type,
            Status = i.Status,
            Title = title,
            Message = message,
            Icon = IncidentIcon(i.Type),
            Tone = IncidentTone(i.Type),
            OrderId = i.OrderId,
            OrderNo = i.OrderNo,
            OrderName = i.OrderName,
            DeadlineUtc = i.DeadlineUtc.HasValue ? Iso(i.DeadlineUtc.Value) : null,
            DeadlineSeconds = i.DeadlineSeconds,
            ExtraLabelId = i.ExtraLabelId,
            ExtraLabelName = i.ExtraLabelName,
            Bonus = i.Bonus,
            Awarded = i.Awarded,
            Intensity = i.Intensity,
            AiMode = i.AiMode,
            ResultMessage = i.ResultMessage,
            CreatedAtUtc = Iso(i.CreatedAtUtc),
            ResolvedAtUtc = i.ResolvedAtUtc.HasValue ? Iso(i.ResolvedAtUtc.Value) : null
        };
    }

    public static PackSortEventDto ToEventDto(PackSortEvent e) => new()
    {
        Seq = e.Seq,
        AtUtc = e.AtUtc,
        Type = e.Type,
        Outcome = e.Outcome,
        Kind = e.Kind,
        Title = e.Title,
        Message = e.Message,
        Amount = e.Amount,
        OrderId = e.OrderId
    };

    private static string Iso(DateTime dt) => DateTime.SpecifyKind(dt, DateTimeKind.Utc).ToString("o");

    // ============================================================
    //  历史战绩 / 总览
    // ============================================================
    private HashSet<string> LoadFinishedDifficulties(int userId)
    {
        var result = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<PackSortDbContext>();
            lock (_dbLock)
            {
                var codes = db.Sessions.AsNoTracking()
                    .Where(x => x.UserId == userId && x.Status == "Finished")
                    .Select(x => x.Difficulty)
                    .ToList();
                foreach (var c in codes) result.Add(PackSortCatalog.NormalizeDifficulty(c));
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "PackSort 读取难度解锁状态失败");
        }
        return result;
    }

    private bool IsDifficultyUnlocked(int userId, bool isAdmin, string difficultyCode)
    {
        if (isAdmin || difficultyCode == "basic") return true;
        var finished = LoadFinishedDifficulties(userId);
        return difficultyCode == "advanced" ? finished.Contains("basic")
            : difficultyCode == "master" && finished.Contains("advanced");
    }

    private static PackSortDifficultyDto ToDifficultyDto(PackSortDifficultyDef d, bool isAdmin, HashSet<string> finished, int ordersPerRound)
    {
        var completed = finished.Contains(d.Code);
        var unlocked = isAdmin || d.Code == "basic"
            || (d.Code == "advanced" && finished.Contains("basic"))
            || (d.Code == "master" && finished.Contains("advanced"));
        return new PackSortDifficultyDto
        {
            Code = d.Code,
            Name = d.Name,
            NameEn = d.NameEn,
            Tagline = d.Tagline,
            Description = d.Description,
            Tone = d.Tone,
            OrderOffset = d.OrderOffset,
            OrderCount = Math.Clamp(ordersPerRound + d.OrderOffset, 4, 12),
            // R4 限时：basic 24 / advanced 30 / master 36（不计时单数仍由 OrderCount 下发）。
            TimedOrderTarget = TimedOrderTarget(d.Code),
            SpecCount = d.SpecCodes.Length,
            LabelCount = d.LabelIds.Length,
            ItemCount = d.ItemSkus.Length,
            ShowRecommendation = d.ShowRecommendation,
            PenaltyMultiplier = d.PenaltyMultiplier,
            ConfirmDigits = d.ConfirmDigits,
            ExtraNumericFields = d.ExtraNumericFields,
            Unlocked = unlocked,
            Completed = completed,
            UnlockHint = unlocked ? "" : d.Code switch
            {
                "advanced" => "完成基础班任意一局后解锁",
                "master" => "完成进阶班任意一局后解锁",
                _ => ""
            }
        };
    }

    public PackSortOverviewDto GetOverview(int userId, string username, bool isAdmin)
    {
        // R4：读取 overview 前先对账到期的限时对局，保证历史/统计/活跃状态一致。
        EnsureTimedDeadlinesLocked(DateTime.UtcNow);
        var settings = LoadSettings();
        var rounds = new List<PackSortSessionEntity>();
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<PackSortDbContext>();
            lock (_dbLock)
            {
                rounds = db.Sessions.AsNoTracking()
                    .Where(x => x.UserId == userId && x.Status == "Finished")
                    .ToList();
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "PackSort 读取历史战绩失败");
        }
        rounds = rounds.OrderByDescending(r => r.FinishedAtUtc ?? DateTime.MinValue).ToList();
        var totalSuccess = rounds.Sum(r => r.SuccessActions);
        var totalWrong = rounds.Sum(r => r.WrongScans);
        var gradeRank = new Dictionary<string, int> { ["S"] = 5, ["A"] = 4, ["B"] = 3, ["C"] = 2 };
        var bestGrade = rounds.Select(r => r.Grade).Where(g => gradeRank.ContainsKey(g))
            .OrderByDescending(g => gradeRank[g]).FirstOrDefault() ?? "—";
        var finishedCodes = rounds.Select(r => PackSortCatalog.NormalizeDifficulty(r.Difficulty))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        string? activeId = null;
        string? activeStatus = null;
        string? activeDifficulty = null;
        string? activeMaterialMode = null;
        var activeTimeLimitMinutes = 0;
        foreach (var s in _sessions.Values)
        {
            if (s.UserId != userId || s.Status == "Abandoned") continue;
            if (activeId == null || s.CreatedAtUtc > (_sessions.TryGetValue(activeId, out var old) ? old.CreatedAtUtc : DateTime.MinValue))
            {
                activeId = s.Id;
                activeStatus = s.Status;
                activeDifficulty = s.Difficulty;
                activeMaterialMode = s.MaterialMode;
                activeTimeLimitMinutes = s.TimeLimitMinutes;
            }
        }

        return new PackSortOverviewDto
        {
            UserId = userId,
            Username = username,
            IsAdmin = isAdmin,
            Settings = settings,
            TotalRounds = rounds.Count,
            TotalPieces = rounds.Sum(r => r.CompletedOrders),
            TotalEarned = rounds.Sum(r => r.Earned),
            TotalDeducted = rounds.Sum(r => r.Deducted),
            TotalEventBonus = rounds.Sum(r => r.EventBonus),
            TotalEventCount = rounds.Sum(r => r.EventCount),
            TotalNet = rounds.Sum(r => r.Net),
            BestNet = rounds.Count > 0 ? rounds.Max(r => r.Net) : 0m,
            AvgNet = rounds.Count > 0 ? (decimal)Math.Round(rounds.Average(r => (double)r.Net), 2) : 0m,
            AvgAccuracyPct = totalSuccess + totalWrong == 0 ? 100 : (int)Math.Round(totalSuccess * 100.0 / (totalSuccess + totalWrong)),
            TotalPenalties = rounds.Sum(r => r.PenaltyCount),
            BestGrade = bestGrade,
            ActiveSessionId = activeId,
            ActiveSessionStatus = activeStatus,
            ActiveSessionDifficulty = activeDifficulty,
            ActiveSessionMaterialMode = activeMaterialMode,
            ActiveSessionTimeLimitMinutes = activeTimeLimitMinutes,
            Difficulties = PackSortCatalog.Difficulties.Select(d => ToDifficultyDto(d, isAdmin, finishedCodes, settings.OrdersPerRound)).ToList(),
            RecentRounds = rounds.Take(10).Select(r => new PackSortHistoryRoundDto
            {
                Id = r.Id,
                Difficulty = PackSortCatalog.NormalizeDifficulty(r.Difficulty),
                DifficultyName = PackSortCatalog.Difficulty(r.Difficulty).Name,
                FinishedAtUtc = Iso(r.FinishedAtUtc ?? DateTime.UtcNow),
                CompletedOrders = r.CompletedOrders,
                TotalOrders = r.TotalOrders,
                Net = r.Net,
                Earned = r.Earned,
                Deducted = r.Deducted,
                EventBonus = r.EventBonus,
                EventCount = r.EventCount,
                MaterialMode = string.IsNullOrEmpty(r.MaterialMode) ? "digital" : r.MaterialMode,
                PenaltyCount = r.PenaltyCount,
                DurationSeconds = r.DurationSeconds,
                Grade = r.Grade,
                TimeLimitMinutes = r.TimeLimitMinutes,
                TimedOut = r.TimedOut
            }).ToList(),
            Devices = _devices.All.Select(d => new PackSortDeviceDto
            {
                Id = d.Id,
                Name = d.Name,
                Kind = d.Kind,
                Description = d.Description,
                Status = d.IsReady ? "ready" : "offline",
                Mode = d.Mode
            }).ToList()
        };
    }

    // ============================================================
    //  R4 限时排行榜
    // ============================================================
    /// <summary>
    /// 限时排行榜：仅统计 Status=="Finished" 且 TimeLimitMinutes==timeLimit 且 CompletedOrders&gt;=1 的对局（含超时结算）。
    /// 先 sweep 到期对局；排序：Net 降序 → CompletedOrders 降序 → WrongScans 升序 → FinishedAtUtc 升序 → Id 升序。
    /// </summary>
    public PackSortLeaderboardDto GetLeaderboard(int userId, string username, int timeLimit, string difficulty = "all", int limit = 10)
    {
        if (!IsValidTimeLimit(timeLimit) || timeLimit == 0)
            throw new ArgumentException("限时排行榜仅支持 5 分钟或 10 分钟（timeLimit=5 或 10）。");
        var diff = string.IsNullOrWhiteSpace(difficulty) ? "all" : difficulty.Trim().ToLowerInvariant();
        if (diff != "all" && diff != "basic" && diff != "advanced" && diff != "master")
            throw new ArgumentException("难度筛选仅支持 all、basic、advanced、master。");
        limit = Math.Clamp(limit, 1, 50);

        EnsureTimedDeadlinesLocked(DateTime.UtcNow);

        var result = new PackSortLeaderboardDto
        {
            TimeLimit = timeLimit,
            Difficulty = diff,
            Total = 0,
            MyRank = 0,
            Rule = PackSortLeaderboardRule.Text,
            Rows = new List<PackSortLeaderboardRowDto>()
        };
        try
        {
            List<PackSortSessionEntity> all;
            using (var scope = _scopeFactory.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<PackSortDbContext>();
                lock (_dbLock)
                {
                    all = db.Sessions.AsNoTracking()
                        .Where(x => x.Status == "Finished" && x.TimeLimitMinutes == timeLimit && x.CompletedOrders >= 1)
                        .ToList();
                }
            }
            var rows = all
                .Where(r => diff == "all" || string.Equals(PackSortCatalog.NormalizeDifficulty(r.Difficulty), diff, StringComparison.OrdinalIgnoreCase))
                .OrderByDescending(r => r.Net)
                .ThenByDescending(r => r.CompletedOrders)
                .ThenBy(r => r.WrongScans)
                .ThenBy(r => r.FinishedAtUtc ?? DateTime.MaxValue)
                .ThenBy(r => r.Id, StringComparer.Ordinal)
                .ToList();
            var meIdx = rows.FindIndex(r => string.Equals(r.Username ?? "", username ?? "", StringComparison.OrdinalIgnoreCase));
            result.Total = rows.Count;
            result.MyRank = meIdx >= 0 ? meIdx + 1 : 0;
            result.Rows = rows.Take(limit).Select((r, i) =>
            {
                var success = r.SuccessActions;
                var wrong = r.WrongScans;
                var dCode = PackSortCatalog.NormalizeDifficulty(r.Difficulty);
                return new PackSortLeaderboardRowDto
                {
                    Rank = i + 1,
                    SessionId = r.Id,
                    Player = r.Username ?? "",
                    IsMe = string.Equals(r.Username ?? "", username ?? "", StringComparison.OrdinalIgnoreCase),
                    Difficulty = dCode,
                    DifficultyName = PackSortCatalog.Difficulty(dCode).Name,
                    MaterialMode = string.IsNullOrEmpty(r.MaterialMode) ? "digital" : PackSortCatalog.NormalizeMaterialMode(r.MaterialMode),
                    TimeLimitMinutes = r.TimeLimitMinutes,
                    CompletedOrders = r.CompletedOrders,
                    TotalOrders = r.TotalOrders,
                    Net = Math.Round(r.Net, 2),
                    Earned = Math.Round(r.Earned, 2),
                    EventBonus = Math.Round(r.EventBonus, 2),
                    Deducted = Math.Round(r.Deducted, 2),
                    WrongScans = wrong,
                    AccuracyPct = success + wrong == 0 ? 100 : (int)Math.Round(success * 100.0 / (success + wrong)),
                    Grade = r.Grade ?? "",
                    DurationSeconds = r.DurationSeconds,
                    TimedOut = r.TimedOut,
                    FinishedAtUtc = Iso(r.FinishedAtUtc ?? DateTime.UtcNow)
                };
            }).ToList();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "PackSort 读取限时排行榜失败 timeLimit={TimeLimit} difficulty={Difficulty}", timeLimit, diff);
        }
        return result;
    }

    // ============================================================
    //  持久化
    // ============================================================
    private void PersistLockedIfPlayingOrFinished(Session s)
    {
        PersistLocked(s);
    }

    private void PersistLocked(Session s)
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<PackSortDbContext>();
            lock (_dbLock)
            {
                var e = db.Sessions.FirstOrDefault(x => x.Id == s.Id);
                if (e == null)
                {
                    e = new PackSortSessionEntity { Id = s.Id };
                    db.Sessions.Add(e);
                }
                e.UserId = s.UserId;
                e.Username = s.Username;
                e.RoomCode = s.RoomCode;
                e.ScannerKey = s.ScannerKey;
                e.Status = s.Status;
                e.Difficulty = PackSortCatalog.NormalizeDifficulty(s.Difficulty);
                e.MaterialMode = PackSortCatalog.NormalizeMaterialMode(s.MaterialMode);
                e.CreatedAtUtc = s.CreatedAtUtc;
                e.ConnectedAtUtc = s.ConnectedAtUtc;
                e.FinishedAtUtc = s.FinishedAtUtc;
                e.TotalOrders = s.Orders.Count;
                e.CompletedOrders = s.CompletedOrders;
                e.Earned = s.Earned;
                e.Deducted = s.Deducted;
                e.EventBonus = s.EventBonus;
                e.EventCount = s.EventCount;
                e.Net = s.Net;
                e.PenaltyCount = s.PenaltyCount;
                e.WrongScans = s.WrongScans;
                e.SuccessActions = s.SuccessActions;
                e.DurationSeconds = s.DurationSeconds;
                e.Grade = s.Grade;
                e.TimeLimitMinutes = s.TimeLimitMinutes;
                e.TimedOut = s.TimedOut;
                e.DeadlineUtc = s.DeadlineUtc;
                e.OrdersJson = JsonSerializer.Serialize(s.Orders, JsonOpts);
                e.EventsJson = JsonSerializer.Serialize(s.Events, JsonOpts);
                e.SettingsJson = JsonSerializer.Serialize(s.Settings, JsonOpts);
                db.SaveChanges();
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "PackSort 持久化失败 session={SessionId}", s.Id);
        }
    }

    // ============================================================
    //  工具
    // ============================================================
    private static string NewRoomCode()
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        return new string(Enumerable.Range(0, 6).Select(_ => chars[Random.Shared.Next(chars.Length)]).ToArray());
    }

    private static string NewScannerKey() => Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();

    private static string RandomToken(int len)
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        return new string(Enumerable.Range(0, len).Select(_ => chars[Random.Shared.Next(chars.Length)]).ToArray());
    }
}
