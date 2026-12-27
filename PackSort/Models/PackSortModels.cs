using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;

namespace MyPersonalWebsite.PackSort.Models;

// ============================================================
//  Aurora Warehouse · PACKFLOW — 数据模型与目录定义
// ============================================================

public class PackSortSettings
{
    [Key]
    public int Id { get; set; } = 1;

    /// <summary>各规格单件计酬（元）</summary>
    public decimal PieceRateXS { get; set; } = 4.00m;
    public decimal PieceRateS { get; set; } = 5.00m;
    public decimal PieceRateM { get; set; } = 6.00m;
    public decimal PieceRateL { get; set; } = 7.50m;
    public decimal PieceRateXL { get; set; } = 9.00m;
    public decimal PieceRateXXL { get; set; } = 12.00m;
    public decimal PieceRateBAG { get; set; } = 4.50m;
    public decimal PieceRateDOC { get; set; } = 5.50m;
    public decimal PieceRateCRATE { get; set; } = 14.00m;
    public decimal PieceRateMEGA { get; set; } = 16.00m;
    public decimal PieceRatePADDED { get; set; } = 4.80m;
    public decimal PieceRateTUBE { get; set; } = 5.20m;
    public decimal PieceRateCOOL { get; set; } = 11.00m;
    public decimal PieceRateHAZ { get; set; } = 13.00m;
    public decimal PieceRateGIFT { get; set; } = 10.00m;
    public decimal PieceRateLUX { get; set; } = 15.00m;

    /// <summary>各类违规扣款（元）</summary>
    public decimal PenaltyWrongCode { get; set; } = 1.00m;
    public decimal PenaltyWrongSpec { get; set; } = 2.00m;
    public decimal PenaltyWrongLabel { get; set; } = 1.50m;
    public decimal PenaltyWrongOrder { get; set; } = 2.00m;
    public decimal PenaltyWrongQty { get; set; } = 1.00m;

    /// <summary>每局订单数（4–8）</summary>
    public int OrdersPerRound { get; set; } = 6;

    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    public string UpdatedBy { get; set; } = "系统";

    public decimal PieceRateFor(string spec) => spec switch
    {
        "XS" => PieceRateXS,
        "S" => PieceRateS,
        "M" => PieceRateM,
        "L" => PieceRateL,
        "XL" => PieceRateXL,
        "XXL" => PieceRateXXL,
        "BAG" => PieceRateBAG,
        "DOC" => PieceRateDOC,
        "CRATE" => PieceRateCRATE,
        "MEGA" => PieceRateMEGA,
        "PADDED" => PieceRatePADDED,
        "TUBE" => PieceRateTUBE,
        "COOL" => PieceRateCOOL,
        "HAZ" => PieceRateHAZ,
        "GIFT" => PieceRateGIFT,
        "LUX" => PieceRateLUX,
        _ => PieceRateM
    };

    public PackSortSettings Clone() => new()
    {
        Id = Id,
        PieceRateXS = PieceRateXS,
        PieceRateS = PieceRateS,
        PieceRateM = PieceRateM,
        PieceRateL = PieceRateL,
        PieceRateXL = PieceRateXL,
        PieceRateXXL = PieceRateXXL,
        PieceRateBAG = PieceRateBAG,
        PieceRateDOC = PieceRateDOC,
        PieceRateCRATE = PieceRateCRATE,
        PieceRateMEGA = PieceRateMEGA,
        PieceRatePADDED = PieceRatePADDED,
        PieceRateTUBE = PieceRateTUBE,
        PieceRateCOOL = PieceRateCOOL,
        PieceRateHAZ = PieceRateHAZ,
        PieceRateGIFT = PieceRateGIFT,
        PieceRateLUX = PieceRateLUX,
        PenaltyWrongCode = PenaltyWrongCode,
        PenaltyWrongSpec = PenaltyWrongSpec,
        PenaltyWrongLabel = PenaltyWrongLabel,
        PenaltyWrongOrder = PenaltyWrongOrder,
        PenaltyWrongQty = PenaltyWrongQty,
        OrdersPerRound = OrdersPerRound,
        UpdatedAtUtc = UpdatedAtUtc,
        UpdatedBy = UpdatedBy
    };
}

public class PackSortSessionEntity
{
    [Key]
    [MaxLength(48)]
    public string Id { get; set; } = "";

    public int UserId { get; set; }
    [MaxLength(128)]
    public string Username { get; set; } = "";

    [MaxLength(16)]
    public string RoomCode { get; set; } = "";
    [MaxLength(96)]
    public string ScannerKey { get; set; } = "";

    /// <summary>Lobby / Playing / Finished / Abandoned</summary>
    [MaxLength(16)]
    public string Status { get; set; } = "Lobby";
    /// <summary>basic / advanced / master</summary>
    [MaxLength(16)]
    public string Difficulty { get; set; } = "basic";
    /// <summary>digital（屏幕扫码）/ physical（实体物料 · 显示端隐藏条码）</summary>
    [MaxLength(16)]
    public string MaterialMode { get; set; } = "digital";

    public DateTime CreatedAtUtc { get; set; }
    public DateTime? ConnectedAtUtc { get; set; }
    public DateTime? FinishedAtUtc { get; set; }

    public int TotalOrders { get; set; }
    public int CompletedOrders { get; set; }
    public decimal Earned { get; set; }
    public decimal Deducted { get; set; }
    public decimal EventBonus { get; set; }
    public decimal Net { get; set; }
    public int EventCount { get; set; }
    public int PenaltyCount { get; set; }
    public int WrongScans { get; set; }
    public int SuccessActions { get; set; }
    public int DurationSeconds { get; set; }
    [MaxLength(8)]
    public string Grade { get; set; } = "";

    public string OrdersJson { get; set; } = "[]";
    public string EventsJson { get; set; } = "[]";
    public string SettingsJson { get; set; } = "{}";
}

// ---------- 运行期模型（也用于持久化 JSON） ----------

public class PackSortNumericField
{
    public string Key { get; set; } = "";
    public string Label { get; set; } = "";
    public string Hint { get; set; } = "";
    public string Value { get; set; } = "";
    public int MaxLength { get; set; } = 2;
}

public class PackSortOrder
{
    public string Id { get; set; } = "";
    public int Seq { get; set; }
    public string OrderNo { get; set; } = "";
    public string Barcode { get; set; } = "";
    public string Sku { get; set; } = "";
    public string Name { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string Image { get; set; } = "";
    public int[] DimsCm { get; set; } = Array.Empty<int>();
    public double WeightKg { get; set; }
    public string Spec { get; set; } = "M";
    /// <summary>生成本单时确定的选箱理由（专用包装或标准尺寸推荐），避免后续重复推导。</summary>
    public string SpecReason { get; set; } = "";
    public List<string> Labels { get; set; } = new();
    /// <summary>突发事件（临时新规）追加的标签；实际所需标签 = Labels ∪ ExtraLabels。</summary>
    public List<string> ExtraLabels { get; set; } = new();
    public string NumericKind { get; set; } = "none";
    public List<PackSortNumericField> NumericFields { get; set; } = new();
    public decimal PieceAmount { get; set; }
    /// <summary>Queued / Active / Completed</summary>
    public string Status { get; set; } = "Queued";
    /// <summary>awaiting_order / awaiting_spec / awaiting_labels / awaiting_numeric / done</summary>
    public string Stage { get; set; } = "awaiting_order";
    public List<string> AcceptedLabels { get; set; } = new();
    public int PenaltyCount { get; set; }
    public decimal PenaltyAmount { get; set; }
    public int WrongScans { get; set; }
    public DateTime? StartedAtUtc { get; set; }
    public DateTime? CompletedAtUtc { get; set; }
}

public class PackSortEvent
{
    public int Seq { get; set; }
    public DateTime AtUtc { get; set; }
    /// <summary>connected / order_ok / spec_ok / label_ok / order_completed / deducted / settled / info</summary>
    public string Type { get; set; } = "info";
    /// <summary>success / error / info</summary>
    public string Outcome { get; set; } = "info";
    public string? Kind { get; set; }
    public string Title { get; set; } = "";
    public string Message { get; set; } = "";
    public decimal Amount { get; set; }
    public string? OrderId { get; set; }
}

// ---------- AI 调度 · 突发事件（第三轮） ----------

public class PackSortIncidentPlanItem
{
    public int Seq { get; set; }
    /// <summary>rush / bulletin / audit</summary>
    public string Type { get; set; } = "rush";
    public bool Triggered { get; set; }
}

public class PackSortIncident
{
    public string Id { get; set; } = "";
    public int Seq { get; set; }
    /// <summary>rush / bulletin / audit</summary>
    public string Type { get; set; } = "rush";
    /// <summary>active / success / failed</summary>
    public string Status { get; set; } = "active";
    public string OrderId { get; set; } = "";
    public string OrderNo { get; set; } = "";
    public string OrderName { get; set; } = "";
    public DateTime? DeadlineUtc { get; set; }
    public int DeadlineSeconds { get; set; }
    public string? ExtraLabelId { get; set; }
    public string? ExtraLabelName { get; set; }
    public decimal Bonus { get; set; }
    public decimal Awarded { get; set; }
    public decimal Intensity { get; set; } = 1m;
    public string AiMode { get; set; } = "稳健模式";
    public string? ResultMessage { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
}

public class PackSortIncidentDto
{
    public string Id { get; set; } = "";
    public int Seq { get; set; }
    public string Type { get; set; } = "rush";
    public string Status { get; set; } = "active";
    public string Title { get; set; } = "";
    public string Message { get; set; } = "";
    public string Icon { get; set; } = "";
    public string Tone { get; set; } = "amber";
    public string OrderId { get; set; } = "";
    public string OrderNo { get; set; } = "";
    public string OrderName { get; set; } = "";
    public string? DeadlineUtc { get; set; }
    public int DeadlineSeconds { get; set; }
    public string? ExtraLabelId { get; set; }
    public string? ExtraLabelName { get; set; }
    public decimal Bonus { get; set; }
    public decimal Awarded { get; set; }
    public decimal Intensity { get; set; } = 1m;
    public string AiMode { get; set; } = "稳健模式";
    public string? ResultMessage { get; set; }
    public string CreatedAtUtc { get; set; } = "";
    public string? ResolvedAtUtc { get; set; }
}

// ---------- 静态目录 ----------

public record PackSortSpecDef(
    string Code,
    string Name,
    string NameEn,
    string DimText,
    int[] DimsCm,
    double MaxWeightKg,
    string Material,
    string Tone,
    string Tagline,
    /// <summary>专用包装处理类型：空=标准瓦楞箱；padded/tube/cold/hazmat/gift/lux=仅由 PackCode 指定时使用。</summary>
    string Handling = "");

public record PackSortLabelDef(
    string Id,
    string Name,
    string NameEn,
    string Code,
    string RawCode,
    string Icon,
    string Tone,
    string Hint);

public record PackSortItemDef(
    string Sku,
    string Name,
    string NameEn,
    string Image,
    int[] DimsCm,
    double WeightKg,
    int Qty,
    string NumericKind,
    string[] Labels,
    string Blurb,
    /// <summary>专用包装代码（PADDED/TUBE/COOL/HAZ/GIFT/LUX）；空=按尺寸/限重智能判箱。</summary>
    string PackCode = "");

public record PackSortDifficultyDef(
    string Code,
    string Name,
    string NameEn,
    string Tagline,
    string Description,
    string Tone,
    int OrderOffset,
    bool ShowRecommendation,
    decimal PenaltyMultiplier,
    int ConfirmDigits,
    int ExtraNumericFields,
    string[] SpecCodes,
    string[] LabelIds,
    string[] ItemSkus,
    string[][] Buckets);

public static class PackSortCatalog
{
    public static readonly IReadOnlyList<PackSortSpecDef> Specs = new[]
    {
        new PackSortSpecDef("XS", "迷你号", "MINI", "16 × 14 × 9 cm", new[] { 16, 14, 9 }, 0.8, "三层瓦楞", "pink", "随身小件 · 轻巧防护"),
        new PackSortSpecDef("S", "小号", "SMALL", "22 × 16 × 10 cm", new[] { 22, 16, 10 }, 1.5, "三层瓦楞", "mint", "轻巧小件 · 标准防护"),
        new PackSortSpecDef("BAG", "软包", "MAILER", "35 × 28 × 6 cm", new[] { 35, 28, 6 }, 1.2, "共挤气泡膜", "cyan", "软包小件 · 轻便防潮"),
        new PackSortSpecDef("M", "中号", "MEDIUM", "30 × 20 × 15 cm", new[] { 30, 20, 15 }, 4.0, "三层瓦楞", "amber", "日常主力 · 通用箱型"),
        new PackSortSpecDef("DOC", "文件封", "DOCUMENT MAILER", "40 × 30 × 4 cm", new[] { 40, 30, 4 }, 1.0, "牛皮纸气泡信封", "amber", "文件证照 · 防折防潮"),
        new PackSortSpecDef("L", "大号", "LARGE", "40 × 30 × 20 cm", new[] { 40, 30, 20 }, 8.0, "五层加强瓦楞", "blue", "大件稳固 · 加强承重"),
        new PackSortSpecDef("XL", "加大号", "EXTRA LARGE", "60 × 40 × 30 cm", new[] { 60, 40, 30 }, 15.0, "五层加强瓦楞 + 护角", "violet", "超大重货 · 护角加固"),
        new PackSortSpecDef("XXL", "超大号", "JUMBO", "80 × 60 × 50 cm", new[] { 80, 60, 50 }, 25.0, "五层加强瓦楞 + 护角 + 打包带", "gold", "巨件重货 · 全面加固"),
        new PackSortSpecDef("CRATE", "加固木箱", "WOODEN CRATE", "70 × 50 × 40 cm", new[] { 70, 50, 40 }, 32.0, "实木框架 + 防震内衬 + 钢带", "gold", "精密重货 · 木箱加固"),
        new PackSortSpecDef("MEGA", "巨无霸托盘箱", "MEGA PALLET", "100 × 80 × 70 cm", new[] { 100, 80, 70 }, 40.0, "蜂窝板 + 托盘 + 缠绕膜", "red", "巨件重货 · 托盘加固"),
        // —— 第三轮新增：专用包装（仅由物品 PackCode 指定，不参与普通尺寸推荐） ——
        new PackSortSpecDef("PADDED", "气泡信封", "PADDED MAILER", "34 × 26 × 8 cm", new[] { 34, 26, 8 }, 1.0, "共挤气泡膜 + 防水层", "mint", "随身小件 · 贴身缓冲", "padded"),
        new PackSortSpecDef("TUBE", "圆筒", "POSTAL TUBE", "65 × 14 × 14 cm", new[] { 65, 14, 14 }, 1.2, "加厚牛皮纸筒 + 端盖", "amber", "卷装筒装 · 防折防压", "tube"),
        new PackSortSpecDef("COOL", "冷链保温箱", "COOL CHAIN BOX", "50 × 40 × 40 cm", new[] { 50, 40, 40 }, 12.0, "EPS 保温层 + 冰袋 + 铝箔", "cyan", "温控生鲜 · 全程冷链", "cold"),
        new PackSortSpecDef("HAZ", "危品专用箱", "HAZMAT BOX", "45 × 35 × 30 cm", new[] { 45, 35, 30 }, 10.0, "阻燃隔层 + 防漏吸附 + 危标", "red", "危险品类 · 隔离防护", "hazmat"),
        new PackSortSpecDef("GIFT", "礼品礼盒", "GIFT BOX", "38 × 28 × 18 cm", new[] { 38, 28, 18 }, 5.0, "硬质礼盒 + 缎带 + 缓冲内衬", "pink", "礼赠场景 · 体面呈现", "gift"),
        new PackSortSpecDef("LUX", "贵重品保险箱", "LUXURY VAULT", "45 × 35 × 25 cm", new[] { 45, 35, 25 }, 8.0, "防篡改箱体 + 锁扣 + 防震内衬", "violet", "高值典藏 · 防拆防震", "lux"),
    };

    public static readonly IReadOnlyList<PackSortLabelDef> Labels = new[]
    {
        new PackSortLabelDef("ELEC", "电子产品", "ELECTRONICS", "PSLABEL:ELEC", "PSLABEL:ELEC", "bi-cpu", "blue", "防潮防静电 · 请勿重压"),
        new PackSortLabelDef("FRAGILE", "轻拿轻放", "HANDLE WITH CARE", "PSLABEL:FRAGILE", "PSLABEL:FRAGILE", "bi-box-seam", "amber", "易碎物品 · 小心轻放"),
        new PackSortLabelDef("FLAMMABLE", "易燃易爆", "FLAMMABLE", "PSLABEL:FLAMMABLE", "PSLABEL:FLAMMABLE", "bi-fire", "red", "远离火源 · 单独存放"),
        new PackSortLabelDef("BATTERY", "内含电池", "CONTAINS BATTERY", "PSLABEL:BATTERY", "PSLABEL:BATTERY", "bi-battery-charging", "green", "锂电池 · 禁止刺穿"),
        new PackSortLabelDef("LIQUID", "液体物品", "LIQUID — KEEP UPRIGHT", "PSLABEL:LIQUID", "PSLABEL:LIQUID", "bi-droplet-half", "cyan", "防漏密封 · 请勿倒置"),
        new PackSortLabelDef("VALUABLE", "贵重物品", "VALUABLE — HIGH VALUE", "PSLABEL:VALUABLE", "PSLABEL:VALUABLE", "bi-gem", "violet", "高值货品 · 专人签收"),
        new PackSortLabelDef("HEAVY", "重物", "HEAVY — TEAM LIFT", "PSLABEL:HEAVY", "PSLABEL:HEAVY", "bi-box", "red", "重物搬运 · 小心承托"),
        new PackSortLabelDef("ORIENT", "此面向上", "THIS SIDE UP", "PSLABEL:ORIENT", "PSLABEL:ORIENT", "bi-arrow-up-square", "green", "此面向上 · 请勿倒置"),
        new PackSortLabelDef("COLD", "冷藏保鲜", "KEEP REFRIGERATED", "PSLABEL:COLD", "PSLABEL:COLD", "bi-snow", "cyan", "恒温冷链 · 及时入柜"),
        new PackSortLabelDef("DRY", "防潮保存", "KEEP DRY", "PSLABEL:DRY", "PSLABEL:DRY", "bi-umbrella", "blue", "防潮防湿 · 干燥存放"),
        new PackSortLabelDef("NOSTACK", "禁止堆叠", "DO NOT STACK", "PSLABEL:NOSTACK", "PSLABEL:NOSTACK", "bi-layers", "amber", "禁止叠压 · 单独平放"),
        new PackSortLabelDef("PRIORITY", "优先派送", "PRIORITY", "PSLABEL:PRIORITY", "PSLABEL:PRIORITY", "bi-lightning-charge", "violet", "时效优先 · 优先中转"),
        new PackSortLabelDef("SIGN", "需签收", "SIGNATURE REQUIRED", "PSLABEL:SIGN", "PSLABEL:SIGN", "bi-pen", "violet", "收件人签收 · 核验身份"),
        new PackSortLabelDef("SECURITY", "防拆封", "TAMPER EVIDENT", "PSLABEL:SECURITY", "PSLABEL:SECURITY", "bi-shield-lock", "red", "封条完整 · 防拆防调包"),
        new PackSortLabelDef("SHOCK", "防震", "SHOCK SENSITIVE", "PSLABEL:SHOCK", "PSLABEL:SHOCK", "bi-activity", "amber", "精密防震 · 避免抛掷"),
        new PackSortLabelDef("INSURE", "保价件", "INSURED", "PSLABEL:INSURE", "PSLABEL:INSURE", "bi-shield-check", "green", "高额保价 · 专人交接"),
        // —— 第三轮新增 8 类标签 ——
        new PackSortLabelDef("SUN", "避光防晒", "SUN PROTECTION", "PSLABEL:SUN", "PSLABEL:SUN", "bi-brightness-high", "gold", "避光保存 · 防晒防褪色"),
        new PackSortLabelDef("GIFT", "礼品包装", "GIFT WRAPPED", "PSLABEL:GIFT", "PSLABEL:GIFT", "bi-gift", "pink", "礼品包装 · 小心轻放"),
        new PackSortLabelDef("STATIC", "防静电", "ESD PROTECTED", "PSLABEL:STATIC", "PSLABEL:STATIC", "bi-lightning", "violet", "防静电 · 请勿裸手接触"),
        new PackSortLabelDef("FOOD", "食品级", "FOOD SAFE", "PSLABEL:FOOD", "PSLABEL:FOOD", "bi-egg-fried", "green", "食品接触 · 清洁防污"),
        new PackSortLabelDef("PERISH", "生鲜易腐", "PERISHABLE", "PSLABEL:PERISH", "PSLABEL:PERISH", "bi-thermometer-snow", "cyan", "生鲜易腐 · 限时配送"),
        new PackSortLabelDef("RETURN", "退货件", "RETURN ITEM", "PSLABEL:RETURN", "PSLABEL:RETURN", "bi-arrow-return-left", "amber", "退货件 · 单独核验"),
        new PackSortLabelDef("IDCHECK", "身份核验", "ID CHECK", "PSLABEL:IDCHECK", "PSLABEL:IDCHECK", "bi-person-badge", "blue", "高值交付 · 核验身份"),
        new PackSortLabelDef("HAZMAT", "危险品", "HAZARDOUS GOODS", "PSLABEL:HAZMAT", "PSLABEL:HAZMAT", "bi-exclamation-octagon", "red", "危险品类 · 隔离警示"),
    };

    public static readonly IReadOnlyList<PackSortItemDef> Items = new[]
    {
        new PackSortItemDef("earbuds", "无线降噪耳机", "Wireless ANC Earbuds", "/pack-sort/images/products/earbuds.jpg", new[] { 18, 15, 8 }, 0.42, 2, "qty_box", new[] { "ELEC", "BATTERY" }, "主动降噪 · 随行充电仓"),
        new PackSortItemDef("smartwatch", "智能手表", "Smart Watch", "/pack-sort/images/products/smartwatch.jpg", new[] { 12, 12, 8 }, 0.28, 1, "qty_confirm", new[] { "ELEC", "BATTERY", "VALUABLE" }, "全天候健康监测 · 运动表带"),
        new PackSortItemDef("speaker", "复古蓝牙音箱", "Retro Bluetooth Speaker", "/pack-sort/images/products/speaker.jpg", new[] { 26, 14, 12 }, 1.10, 1, "qty_confirm", new[] { "ELEC", "BATTERY", "FRAGILE" }, "胡桃木纹 · 内置可充电电池"),
        new PackSortItemDef("aroma", "香薰精油礼盒", "Aroma Essential Oil Gift Set", "/pack-sort/images/products/aroma.jpg", new[] { 24, 18, 9 }, 0.90, 2, "qty_box", new[] { "FLAMMABLE", "FRAGILE", "LIQUID", "GIFT" }, "高浓度植物精油 · 玻璃瓶装 · 礼赠场景"),
        new PackSortItemDef("gas", "户外卡式炉气罐", "Portable Camping Gas Canister", "/pack-sort/images/products/gas.jpg", new[] { 24, 16, 14 }, 0.80, 3, "qty_serial", new[] { "FLAMMABLE" }, "高压液化气 · 户外专用"),
        new PackSortItemDef("keyboard", "机械键盘", "Mechanical Keyboard", "/pack-sort/images/products/keyboard.jpg", new[] { 38, 16, 6 }, 1.20, 1, "qty_confirm", new[] { "ELEC", "FRAGILE" }, "紧凑配列 · 铝合金机身"),
        new PackSortItemDef("stove", "便携酒精炉套装", "Portable Alcohol Stove Set", "/pack-sort/images/products/stove.jpg", new[] { 32, 24, 18 }, 2.20, 1, "qty_confirm", new[] { "FLAMMABLE", "FRAGILE" }, "折叠炉架 + 燃料罐 · 户外炊具"),
        new PackSortItemDef("vase", "玻璃花瓶", "Amber Glass Vase", "/pack-sort/images/products/vase.jpg", new[] { 28, 20, 16 }, 1.40, 2, "qty_box", new[] { "FRAGILE", "VALUABLE", "ORIENT" }, "手工吹制琥珀玻璃 · 易碎高值品"),
        new PackSortItemDef("purifier", "空气净化器", "Air Purifier", "/pack-sort/images/products/purifier.jpg", new[] { 52, 34, 28 }, 8.50, 1, "qty_box", new[] { "ELEC", "FRAGILE", "HEAVY" }, "HEPA 滤芯 · 大空间循环"),
        new PackSortItemDef("table", "露营折叠桌椅套装", "Camping Table & Chairs Set", "/pack-sort/images/products/table.jpg", new[] { 78, 58, 48 }, 18.50, 1, "none", new[] { "FRAGILE", "HEAVY" }, "橡木纹折叠桌 + 双椅 · 大件户外套装"),
        new PackSortItemDef("jacket", "轻量冲锋衣", "Lightweight Shell Jacket", "/pack-sort/images/products/jacket.jpg", new[] { 32, 24, 5 }, 0.65, 1, "qty_box", new[] { "DRY", "ORIENT" }, "三层防水面料 · 可折叠收纳"),
        new PackSortItemDef("skincare", "植萃护肤套装", "Botanical Skincare Set", "/pack-sort/images/products/skincare.jpg", new[] { 22, 18, 12 }, 1.10, 2, "qty_box", new[] { "LIQUID", "FRAGILE", "DRY", "PRIORITY" }, "爽肤水 + 精华 + 面霜 · 玻璃瓶装"),
        new PackSortItemDef("seafood", "冰鲜海产礼盒", "Chilled Seafood Box", "/pack-sort/images/products/seafood.jpg", new[] { 38, 30, 24 }, 3.40, 1, "qty_confirm", new[] { "COLD", "FRAGILE", "PRIORITY", "ORIENT" }, "冰袋锁鲜 · 当日冷链直发"),
        new PackSortItemDef("mattress", "卷装记忆棉床垫", "Rolled Memory Foam Mattress", "/pack-sort/images/products/mattress.jpg", new[] { 95, 38, 36 }, 23.80, 1, "none", new[] { "HEAVY", "NOSTACK", "ORIENT" }, "真空卷装 · 高密度慢回弹"),
        new PackSortItemDef("documents", "机密合同文件", "Confidential Document Portfolio", "/pack-sort/images/products/documents.jpg", new[] { 36, 26, 3 }, 0.40, 1, "qty_confirm", new[] { "VALUABLE", "SIGN", "SECURITY", "DRY" }, "证照原件 · 防折防潮封存"),
        new PackSortItemDef("camera", "复古胶片相机套装", "Vintage Film Camera Kit", "/pack-sort/images/products/camera.jpg", new[] { 34, 26, 18 }, 2.60, 1, "qty_serial", new[] { "VALUABLE", "SIGN", "SHOCK", "INSURE", "RETURN" }, "旁轴胶片机 + 定焦镜头 · 客户退货件"),
        new PackSortItemDef("server", "机架式服务器", "Rackmount Server", "/pack-sort/images/products/server.jpg", new[] { 68, 46, 32 }, 26.80, 1, "qty_serial", new[] { "ELEC", "SECURITY", "SHOCK", "HEAVY", "NOSTACK" }, "双路至强 · 精密企业级设备"),
        new PackSortItemDef("poster", "限量艺术版画", "Limited Edition Art Print", "/pack-sort/images/products/poster.jpg", new[] { 62, 10, 10 }, 0.90, 1, "qty_confirm", new[] { "VALUABLE", "INSURE", "ORIENT", "FRAGILE" }, "艺术家签名版 · 卷装防折防潮", "TUBE"),
        // —— 第三轮新增 9 个 SKU（专用包装 + 更多品类） ——
        new PackSortItemDef("tablet", "平板电脑", "Tablet Computer", "/pack-sort/images/products/tablet.jpg", new[] { 26, 18, 6 }, 0.75, 1, "qty_confirm", new[] { "ELEC", "BATTERY", "FRAGILE" }, "11 英寸全面屏 · 含手写笔与保护套", "PADDED"),
        new PackSortItemDef("poster_roll", "限量艺术海报卷", "Rolled Art Print", "/pack-sort/images/products/poster_roll.jpg", new[] { 10, 10, 55 }, 0.65, 1, "qty_confirm", new[] { "FRAGILE", "VALUABLE", "SUN" }, "艺术家联名款 · 卷装防折防晒", "TUBE"),
        new PackSortItemDef("coffee", "精品咖啡豆礼盒", "Specialty Coffee Beans", "/pack-sort/images/products/coffee.jpg", new[] { 28, 20, 5 }, 0.80, 2, "qty_box", new[] { "FOOD", "DRY", "SUN" }, "单一产区浅烘 · 充氮锁鲜袋", "BAG"),
        new PackSortItemDef("ssd", "移动固态硬盘", "Portable SSD", "/pack-sort/images/products/ssd.jpg", new[] { 12, 8, 3 }, 0.12, 1, "qty_confirm", new[] { "ELEC", "FRAGILE", "STATIC" }, "2TB 高速读写 · 铝合金机身", "PADDED"),
        new PackSortItemDef("certificates", "资质证照文件", "Certified Documents", "/pack-sort/images/products/certificates.jpg", new[] { 34, 24, 3 }, 0.35, 1, "qty_confirm", new[] { "VALUABLE", "DRY", "PRIORITY" }, "证照原件 · 防折防潮时效件", "DOC"),
        new PackSortItemDef("icecream", "手工冰淇淋礼盒", "Artisan Ice Cream Gift Box", "/pack-sort/images/products/icecream.jpg", new[] { 34, 28, 20 }, 2.80, 2, "qty_confirm", new[] { "COLD", "PERISH", "FOOD", "ORIENT" }, "意式手工 Gelato · 干冰锁冷", "COOL"),
        new PackSortItemDef("ring", "星芒钻戒", "Starlight Diamond Ring", "/pack-sort/images/products/ring.jpg", new[] { 12, 12, 10 }, 0.08, 1, "qty_confirm", new[] { "VALUABLE", "IDCHECK", "SIGN", "SECURITY" }, "18K 金 · 主钻 1.2 克拉 · 礼盒装", "GIFT"),
        new PackSortItemDef("figure", "限量典藏手办", "Limited Collectible Figure", "/pack-sort/images/products/figure.jpg", new[] { 40, 28, 22 }, 2.20, 1, "qty_confirm", new[] { "VALUABLE", "IDCHECK", "SHOCK", "INSURE" }, "全球限量 500 体 · 编号收藏", "LUX"),
        new PackSortItemDef("powerstation", "户外储能电源", "Portable Power Station", "/pack-sort/images/products/powerstation.jpg", new[] { 38, 30, 28 }, 8.80, 1, "qty_serial", new[] { "BATTERY", "FLAMMABLE", "HAZMAT", "HEAVY" }, "2000Wh 大容量 · 磷酸铁锂电芯", "HAZ"),
    };

    public static readonly IReadOnlyList<PackSortDifficultyDef> Difficulties = new[]
    {
        new PackSortDifficultyDef(
            "basic", "基础班", "FOUNDATION", "入门带教 · 系统推荐箱型",
            "系统会标出推荐箱型与理由；新增气泡信封与圆筒，先把接单、判箱、贴标、数字确认的完整链路走顺，并迎接第一波 AI 突发事件。",
            "mint", 0, true, 1.00m, 2, 0,
            new[] { "XS", "S", "PADDED", "TUBE", "M", "L", "XL", "XXL" },
            new[] { "ELEC", "FRAGILE", "FLAMMABLE", "BATTERY", "LIQUID", "VALUABLE", "HEAVY", "ORIENT", "SUN", "GIFT" },
            new[] { "smartwatch", "earbuds", "tablet", "poster_roll", "speaker", "aroma", "gas", "keyboard", "stove", "vase", "purifier", "table" },
            new[]
            {
                new[] { "smartwatch" },
                new[] { "earbuds" },
                new[] { "tablet" },
                new[] { "poster_roll" },
                new[] { "speaker", "aroma", "gas" },
                new[] { "keyboard", "stove", "vase" },
                new[] { "purifier" },
                new[] { "table" },
            }),
        new PackSortDifficultyDef(
            "advanced", "进阶班", "ADVANCED", "自主判箱 · 更多物料",
            "推荐箱型下线，需要自己按尺寸、限重与专用包装判箱；新增软包、文件封、冷链箱与巨无霸，10 类新标签、更多数字项，并触发 4 次 AI 突发事件。",
            "amber", 2, false, 1.25m, 2, 1,
            new[] { "XS", "S", "PADDED", "TUBE", "BAG", "DOC", "M", "L", "XL", "XXL", "COOL", "MEGA" },
            new[] { "ELEC", "FRAGILE", "FLAMMABLE", "BATTERY", "LIQUID", "VALUABLE", "HEAVY", "ORIENT", "SUN", "GIFT", "COLD", "DRY", "NOSTACK", "PRIORITY", "STATIC", "FOOD" },
            new[] { "smartwatch", "earbuds", "ssd", "poster_roll", "jacket", "coffee", "certificates", "speaker", "aroma", "gas", "skincare", "keyboard", "stove", "vase", "purifier", "seafood", "table", "mattress", "tablet" },
            new[]
            {
                new[] { "smartwatch" },
                new[] { "earbuds" },
                new[] { "ssd" },
                new[] { "poster_roll" },
                new[] { "jacket", "coffee" },
                new[] { "certificates" },
                new[] { "speaker", "aroma", "gas", "skincare" },
                new[] { "keyboard", "stove", "vase" },
                new[] { "purifier" },
                new[] { "seafood" },
                new[] { "table" },
                new[] { "mattress" },
            }),
        new PackSortDifficultyDef(
            "master", "大师班", "MASTER", "盲判多码 · 突发连环",
            "在自主判箱之上再加加固木箱、危品专用箱、礼品礼盒与贵重品保险箱；16 种箱型、24 类标签、最多四项数字与三位确认码，一局十单、5 次 AI 突发事件。",
            "violet", 4, false, 1.50m, 3, 2,
            new[] { "XS", "S", "PADDED", "TUBE", "BAG", "DOC", "M", "L", "XL", "XXL", "COOL", "CRATE", "HAZ", "GIFT", "LUX", "MEGA" },
            new[] { "ELEC", "FRAGILE", "FLAMMABLE", "BATTERY", "LIQUID", "VALUABLE", "HEAVY", "ORIENT", "SUN", "GIFT", "COLD", "DRY", "NOSTACK", "PRIORITY", "STATIC", "FOOD", "SIGN", "SECURITY", "SHOCK", "INSURE", "PERISH", "RETURN", "IDCHECK", "HAZMAT" },
            new[] { "smartwatch", "earbuds", "ssd", "poster", "jacket", "coffee", "documents", "certificates", "speaker", "aroma", "gas", "skincare", "keyboard", "stove", "vase", "camera", "ring", "purifier", "seafood", "icecream", "table", "server", "figure", "powerstation", "mattress", "poster_roll", "tablet" },
            new[]
            {
                new[] { "smartwatch" },
                new[] { "earbuds" },
                new[] { "ssd" },
                new[] { "poster" },
                new[] { "jacket", "coffee" },
                new[] { "documents", "certificates" },
                new[] { "speaker", "aroma", "gas", "skincare" },
                new[] { "keyboard", "stove", "vase", "camera" },
                new[] { "ring" },
                new[] { "purifier" },
                new[] { "seafood", "icecream" },
                new[] { "table" },
                new[] { "server" },
                new[] { "figure" },
                new[] { "powerstation" },
                new[] { "mattress" },
            }),
    };

    public static bool IsKnownDifficulty(string? code)
        => (code ?? "").Trim().ToLowerInvariant() is "" or "basic" or "advanced" or "master";

    public static string NormalizeDifficulty(string? code)
        => (code ?? "").Trim().ToLowerInvariant() switch
        {
            "advanced" => "advanced",
            "master" => "master",
            _ => "basic"
        };

    public static bool IsKnownMaterialMode(string? mode)
    {
        var normalized = (mode ?? "").Trim().ToLowerInvariant();
        return normalized is "" or "digital" or "physical";
    }

    public static string NormalizeMaterialMode(string? mode)
        => (mode ?? "").Trim().ToLowerInvariant() == "physical" ? "physical" : "digital";

    public static PackSortDifficultyDef Difficulty(string? code)
    {
        var normalized = NormalizeDifficulty(code);
        return Difficulties.FirstOrDefault(d => d.Code == normalized) ?? Difficulties[0];
    }

    public static List<PackSortSpecDef> SpecsFor(string? difficulty)
        => Difficulty(difficulty).SpecCodes.Select(Spec).ToList();

    public static List<PackSortLabelDef> LabelsFor(string? difficulty)
        => Difficulty(difficulty).LabelIds.Select(Label).Where(l => l != null).Select(l => l!).ToList();

    public static List<PackSortItemDef> ItemsFor(string? difficulty)
        => Difficulty(difficulty).ItemSkus.Select(Item).Where(i => i != null).Select(i => i!).ToList();

    public static PackSortSpecDef Spec(string code) => Specs.FirstOrDefault(s => s.Code == code) ?? Specs[1];

    public static PackSortLabelDef? Label(string id) => Labels.FirstOrDefault(l => l.Id == id);

    public static PackSortItemDef? Item(string sku) => Items.FirstOrDefault(i => i.Sku == sku);

    /// <summary>
    /// 智能选箱：物品声明了专用包装（PackCode）时直接使用对应包装；
    /// 否则只在标准瓦楞箱中按“三边各预留 1 cm 缓冲 + 重量不超过限重”选最小可用箱型。
    /// 专用包装（气泡信封/圆筒/冷链/危品/礼盒/保险箱）不会进入普通尺寸匹配，避免小件被误配进圆筒。
    /// </summary>
    public static PackSortSpecDef Recommend(int[] dims, double weightKg, IReadOnlyList<PackSortSpecDef>? candidates = null, string? packCode = null)
    {
        var pool = candidates ?? Specs;
        if (!string.IsNullOrWhiteSpace(packCode))
        {
            var forced = pool.FirstOrDefault(s => string.Equals(s.Code, packCode, StringComparison.OrdinalIgnoreCase));
            if (forced != null) return forced;
        }
        var sorted = dims.OrderBy(d => d).ToArray();
        foreach (var spec in pool.Where(s => string.IsNullOrEmpty(s.Handling)))
        {
            var box = spec.DimsCm.OrderBy(d => d).ToArray();
            if (sorted[0] + 1 <= box[0] && sorted[1] + 1 <= box[1] && sorted[2] + 1 <= box[2] && weightKg <= spec.MaxWeightKg)
                return spec;
        }
        var standard = pool.Where(s => string.IsNullOrEmpty(s.Handling)).ToList();
        if (standard.Count > 0) return standard[^1];
        return pool.Count > 0 ? pool[^1] : Specs[^1];
    }
}

public static class PackSortNumericCatalog
{
    public static readonly string[] AllowedDigits = { "0", "1", "2", "3", "4", "5", "6", "7", "8", "9" };

    public static string RawCode(string digit) => "PSNUM:" + digit;

    public static string KindLabel(string kind) => kind switch
    {
        "qty_box" => "包装数量 + 箱号",
        "qty_serial" => "包装数量 + 序号",
        "qty_confirm" => "包装数量 + 订单确认码",
        "none" => "本单免数字确认",
        _ => "数字确认"
    };

    public static string ShortKind(string kind) => kind switch
    {
        "qty_box" => "数量 / 箱号",
        "qty_serial" => "数量 / 序号",
        "qty_confirm" => "数量 / 确认码",
        "none" => "免数字确认",
        _ => "数字确认"
    };
}

// ---------- 传输对象 ----------

public class PackSortNumericFieldDto
{
    public string Key { get; set; } = "";
    public string Label { get; set; } = "";
    public string Hint { get; set; } = "";
    public string Value { get; set; } = "";
    public int MaxLength { get; set; } = 2;
}

public class PackSortOrderDto
{
    public string Id { get; set; } = "";
    public int Seq { get; set; }
    public string OrderNo { get; set; } = "";
    public string Barcode { get; set; } = "";
    public string BarcodeUrl { get; set; } = "";
    public string Sku { get; set; } = "";
    public string Name { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string Image { get; set; } = "";
    public int[] DimsCm { get; set; } = Array.Empty<int>();
    public string DimText { get; set; } = "";
    public double WeightKg { get; set; }
    public string WeightText { get; set; } = "";
    public string Spec { get; set; } = "";
    public string SpecName { get; set; } = "";
    public string SpecEn { get; set; } = "";
    public string SpecDims { get; set; } = "";
    public string SpecMaxWeight { get; set; } = "";
    public string SpecReason { get; set; } = "";
    public List<string> Labels { get; set; } = new();
    /// <summary>由突发事件「临时新规」追加的标签（已包含在 Labels 中）。</summary>
    public List<string> ExtraLabels { get; set; } = new();
    public string NumericKind { get; set; } = "none";
    public string NumericKindLabel { get; set; } = "";
    public List<PackSortNumericFieldDto> NumericFields { get; set; } = new();
    public decimal PieceAmount { get; set; }
    public string Status { get; set; } = "Queued";
    public string Stage { get; set; } = "awaiting_order";
    public List<string> AcceptedLabels { get; set; } = new();
    public int PenaltyCount { get; set; }
    public decimal PenaltyAmount { get; set; }
    public int WrongScans { get; set; }
    public string RequiredSpecBarcode { get; set; } = "";
    public string? RequiredSpecBarcodeUrl { get; set; }
    public List<PackSortLabelDto> LabelDefs { get; set; } = new();
    public DateTime? StartedAtUtc { get; set; }
    public DateTime? CompletedAtUtc { get; set; }
}

public class PackSortLabelDto
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string Icon { get; set; } = "";
    public string Tone { get; set; } = "";
    public string Hint { get; set; } = "";
    public string RawCode { get; set; } = "";
    public string BarcodeUrl { get; set; } = "";
}

public class PackSortEventDto
{
    public int Seq { get; set; }
    public DateTime AtUtc { get; set; }
    public string Type { get; set; } = "info";
    public string Outcome { get; set; } = "info";
    public string? Kind { get; set; }
    public string Title { get; set; } = "";
    public string Message { get; set; } = "";
    public decimal Amount { get; set; }
    public string? OrderId { get; set; }
}

public class PackSortStateDto
{
    public string Id { get; set; } = "";
    public string RoomCode { get; set; } = "";
    /// <summary>扫码端相对路径（含随机设备密钥）；仅持有登录 Cookie 或该密钥的请求才能读到本状态。</summary>
    public string ScanPath { get; set; } = "";
    public string Username { get; set; } = "";
    public string Status { get; set; } = "Lobby";
    public string CreatedAtUtc { get; set; } = "";
    public string? ConnectedAtUtc { get; set; }
    public string? FinishedAtUtc { get; set; }
    public string ServerNowUtc { get; set; } = "";
    public int TotalOrders { get; set; }
    public int CompletedOrders { get; set; }
    public decimal Earned { get; set; }
    public decimal Deducted { get; set; }
    public decimal EventBonus { get; set; }
    public decimal Net { get; set; }
    public int EventCount { get; set; }
    public int PenaltyCount { get; set; }
    public int WrongScans { get; set; }
    public int SuccessActions { get; set; }
    public int DurationSeconds { get; set; }
    public int ElapsedSeconds { get; set; }
    public int AccuracyPct { get; set; }
    public string Grade { get; set; } = "";
    public bool ScannerOnline { get; set; }
    public int Revision { get; set; }
    public string? ActiveOrderId { get; set; }
    /// <summary>basic / advanced / master</summary>
    public string Difficulty { get; set; } = "basic";
    public PackSortDifficultyDto DifficultyInfo { get; set; } = new();
    /// <summary>digital / physical</summary>
    public string MaterialMode { get; set; } = "digital";
    // —— AI 调度 · 突发事件 ——
    public int CleanStreak { get; set; }
    public decimal AiIntensity { get; set; } = 1m;
    public string AiMode { get; set; } = "稳健模式";
    public int PlannedIncidentCount { get; set; }
    public int? NextEventOrderSeq { get; set; }
    public PackSortIncidentDto? ActiveIncident { get; set; }
    public List<PackSortIncidentDto> Incidents { get; set; } = new();
    public PackSortSettings Settings { get; set; } = new();
    public List<PackSortOrderDto> Orders { get; set; } = new();
    public List<PackSortEventDto> Events { get; set; } = new();
    public List<PackSortSpecDef> Specs { get; set; } = new();
    public List<PackSortLabelDto> AllLabels { get; set; } = new();
    public List<string> AllDigits { get; set; } = new();
}

public class PackSortCreateResponse
{
    public string SessionId { get; set; } = "";
    public string RoomCode { get; set; } = "";
    public string ScannerKey { get; set; } = "";
    public string ScanUrl { get; set; } = "";
    public string ScanPath { get; set; } = "";
    public string QrPng { get; set; } = "";
    public PackSortStateDto State { get; set; } = new();
}

public class PackSortActionRequest
{
    public string? Key { get; set; }
    public string? ActionId { get; set; }
    /// <summary>scan | numeric</summary>
    public string? Type { get; set; }
    public string? RawCode { get; set; }
    public Dictionary<string, string?>? Values { get; set; }
}

public class PackSortActionResponse
{
    public bool Ok { get; set; }
    public string Outcome { get; set; } = "info";
    public string Message { get; set; } = "";
    public bool Duplicate { get; set; }
    public List<PackSortEventDto> Events { get; set; } = new();
    public PackSortEventDto? Event { get; set; }
    public PackSortStateDto State { get; set; } = new();
}

public class PackSortJoinRequest
{
    public string? RoomCode { get; set; }
    public string? Key { get; set; }
}

public class PackSortHistoryRoundDto
{
    public string Id { get; set; } = "";
    public string Difficulty { get; set; } = "basic";
    public string DifficultyName { get; set; } = "基础班";
    public string FinishedAtUtc { get; set; } = "";
    public int CompletedOrders { get; set; }
    public int TotalOrders { get; set; }
    public decimal Net { get; set; }
    public decimal Earned { get; set; }
    public decimal Deducted { get; set; }
    public decimal EventBonus { get; set; }
    public int EventCount { get; set; }
    public string MaterialMode { get; set; } = "digital";
    public int PenaltyCount { get; set; }
    public int DurationSeconds { get; set; }
    public string Grade { get; set; } = "";
}

public class PackSortDeviceDto
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Kind { get; set; } = "scanner";
    public string Description { get; set; } = "";
    public string Status { get; set; } = "ready";
    public string Mode { get; set; } = "";
}

public class PackSortDifficultyDto
{
    public string Code { get; set; } = "basic";
    public string Name { get; set; } = "基础班";
    public string NameEn { get; set; } = "FOUNDATION";
    public string Tagline { get; set; } = "";
    public string Description { get; set; } = "";
    public string Tone { get; set; } = "mint";
    public int OrderOffset { get; set; }
    public int OrderCount { get; set; }
    public int SpecCount { get; set; }
    public int LabelCount { get; set; }
    public int ItemCount { get; set; }
    public bool ShowRecommendation { get; set; } = true;
    public decimal PenaltyMultiplier { get; set; } = 1m;
    public int ConfirmDigits { get; set; } = 2;
    public int ExtraNumericFields { get; set; }
    public bool Unlocked { get; set; }
    public bool Completed { get; set; }
    public string UnlockHint { get; set; } = "";
}

public class PackSortOverviewDto
{
    public int UserId { get; set; }
    public string Username { get; set; } = "";
    public bool IsAdmin { get; set; }
    public string? ActiveSessionId { get; set; }
    public string? ActiveSessionStatus { get; set; }
    public string? ActiveSessionDifficulty { get; set; }
    public string? ActiveSessionMaterialMode { get; set; }
    public PackSortSettings Settings { get; set; } = new();
    public int TotalRounds { get; set; }
    public int TotalPieces { get; set; }
    public decimal TotalEarned { get; set; }
    public decimal TotalDeducted { get; set; }
    public decimal TotalEventBonus { get; set; }
    public int TotalEventCount { get; set; }
    public decimal TotalNet { get; set; }
    public decimal BestNet { get; set; }
    public decimal AvgNet { get; set; }
    public int AvgAccuracyPct { get; set; }
    public int TotalPenalties { get; set; }
    public string BestGrade { get; set; } = "—";
    public List<PackSortDifficultyDto> Difficulties { get; set; } = new();
    public List<PackSortHistoryRoundDto> RecentRounds { get; set; } = new();
    public List<PackSortDeviceDto> Devices { get; set; } = new();
}

public class PackSortSettingsUpdateRequest
{
    // 全部为可空类型：缺字段不再静默变成 0，而是由服务端明确拒绝（必填校验）。
    public decimal? PieceRateXS { get; set; }
    public decimal? PieceRateS { get; set; }
    public decimal? PieceRateM { get; set; }
    public decimal? PieceRateL { get; set; }
    public decimal? PieceRateXL { get; set; }
    public decimal? PieceRateXXL { get; set; }
    public decimal? PieceRateBAG { get; set; }
    public decimal? PieceRateDOC { get; set; }
    public decimal? PieceRateCRATE { get; set; }
    public decimal? PieceRateMEGA { get; set; }
    public decimal? PieceRatePADDED { get; set; }
    public decimal? PieceRateTUBE { get; set; }
    public decimal? PieceRateCOOL { get; set; }
    public decimal? PieceRateHAZ { get; set; }
    public decimal? PieceRateGIFT { get; set; }
    public decimal? PieceRateLUX { get; set; }
    public decimal? PenaltyWrongCode { get; set; }
    public decimal? PenaltyWrongSpec { get; set; }
    public decimal? PenaltyWrongLabel { get; set; }
    public decimal? PenaltyWrongOrder { get; set; }
    public decimal? PenaltyWrongQty { get; set; }
    public int? OrdersPerRound { get; set; }
}
