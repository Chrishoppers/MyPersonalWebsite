using System;
using System.Collections.Generic;

namespace MyPersonalWebsite.Models
{
    // ============================================================
    // 心象 EIDOLON · 人格星图 —— 持久化模型
    // ============================================================

    public class MbtiSettings
    {
        public int Id { get; set; } = 1;
        public int WeeklyLimit { get; set; } = 1;
        public bool StandardEnabled { get; set; } = true;
        public bool FullEnabled { get; set; } = true;
        public bool AiEnabled { get; set; } = true;
        public bool FollowUpEnabled { get; set; } = true;
        public int MaxFollowUps { get; set; } = 2;
        public int AiUnlockDays { get; set; } = 7;
        public bool PublicWallEnabled { get; set; } = true;
        public bool HomeBannerEnabled { get; set; } = true;
        public string DefaultVisibility { get; set; } = "public";
        public bool AllowTitleVisibility { get; set; } = true;
        public int DataRetentionDays { get; set; } = 365;
        public string PrivacyVersion { get; set; } = "v1.1";
        public string DisclaimerVersion { get; set; } = "v1.1";
        public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    }

    public class MbtiSession
    {
        public int Id { get; set; }
        public string PublicId { get; set; } = Guid.NewGuid().ToString("N");
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;

        /// <summary>standard | full | ai</summary>
        public string Mode { get; set; } = "standard";
        /// <summary>in_progress | completed | terminated（AI 风控异常终止）</summary>
        public string Status { get; set; } = "in_progress";
        /// <summary>core | followup | done</summary>
        public string Stage { get; set; } = "core";

        /// <summary>AI 模式的目标时长（30/40/50 分钟）；标准/完整版为 0。</summary>
        public int TargetMinutes { get; set; }
        /// <summary>计划核心题数（含效度题）。</summary>
        public int CoreTarget { get; set; }
        public int CoreAnswered { get; set; }
        public int FollowUpTarget { get; set; }
        public int FollowUpAnswered { get; set; }

        public string? PlanJson { get; set; }
        public string? CurrentQuestionJson { get; set; }
        public string? AskedItemsJson { get; set; }
        public string? PendingFollowUpsJson { get; set; }
        public string? BaselineScoresJson { get; set; }
        public string? FollowUpAxesJson { get; set; }
        /// <summary>AI 预加载的未来核心题缓存（JSON 数组）；仅 AI 模式使用。</summary>
        public string? PrefetchedQuestionsJson { get; set; }
        /// <summary>AI 模式开始前「前情探索」的回答（JSON）；仅用于让题目与解读贴合用户当前处境，不参与计分、不公开。</summary>
        public string? UserContextJson { get; set; }

        public string? ResultJson { get; set; }
        public string? MbtiType { get; set; }
        public string? Title { get; set; }
        public string? TitleRarity { get; set; }
        public string? ValidityJson { get; set; }
        public int ValidityScore { get; set; }
        public string? ValidityLabel { get; set; }

        public bool CountsTowardQuota { get; set; }
        public bool IsAdminBypass { get; set; }
        public int? UnlockSourceSessionId { get; set; }
        public DateTime? AiUnlockExpiresAt { get; set; }
        public DateTime? AiUnlockUsedAtUtc { get; set; }
        public string? AiUnlockUsedByPublicId { get; set; }

        /// <summary>local | deepseek</summary>
        public string Engine { get; set; } = "local";
        public string? ModelName { get; set; }
        public int PromptTokens { get; set; }
        public int CompletionTokens { get; set; }
        public int AiCalls { get; set; }
        public decimal EstimatedCost { get; set; }
        public long AiLatencyMs { get; set; }

        public DateTime StartedAtUtc { get; set; } = DateTime.UtcNow;
        public DateTime LastActivityAtUtc { get; set; } = DateTime.UtcNow;
        public DateTime? CompletedAtUtc { get; set; }
        public DateTime? GeneratedAtUtc { get; set; }
        public string? AdminNote { get; set; }
        public bool IsVoided { get; set; }
        /// <summary>撤回时间；自动超时撤回与管理员手动撤回都会记录。</summary>
        public DateTime? VoidedAtUtc { get; set; }
        /// <summary>admin | timeout；旧版已撤回记录可能为空（按管理员撤回处理）。</summary>
        public string? VoidSource { get; set; }
        /// <summary>用户本人执行「删除我的全部测评数据」的时间。用户端不可再查看/继续；管理员审计记录保留，本周已用次数不重置。</summary>
        public DateTime? UserDeletedAtUtc { get; set; }

        /// <summary>AI 行为风控直接终止的时间与判定信息（仅非管理员会话会被终止）。</summary>
        public DateTime? TerminatedAtUtc { get; set; }
        public string? TerminationCode { get; set; }
        public string? TerminationTitle { get; set; }
        public string? TerminationReason { get; set; }
        /// <summary>仅管理员可见的量化证据与阈值（JSON）。</summary>
        public string? TerminationEvidenceJson { get; set; }

        public string? ConsentVersion { get; set; }
        public DateTime? ConsentAtUtc { get; set; }

        // 仅用于向页面传递当前用户的展示数据，不持久化。
        public bool? WasResumed { get; set; }
    }

    public class MbtiAnswer
    {
        public int Id { get; set; }
        public int SessionId { get; set; }
        public int UserId { get; set; }
        public int Sequence { get; set; }
        public string QuestionKey { get; set; } = string.Empty;
        public string? BankItemId { get; set; }
        /// <summary>mbti | attention | followup | cross | ai</summary>
        public string QuestionType { get; set; } = "mbti";
        /// <summary>MBTI | BIG_N | DISC | RIASEC | ATTACH | VALIDITY | AI</summary>
        public string System { get; set; } = "MBTI";
        public string? Axis { get; set; }
        public string? Facet { get; set; }
        public int Direction { get; set; } = 1;
        public string Prompt { get; set; } = string.Empty;
        public int Value { get; set; }
        public string? OptionText { get; set; }
        public bool IsAttention { get; set; }
        public int? ExpectedValue { get; set; }
        public bool IsFollowUp { get; set; }
        public string? Stage { get; set; }
        public int ResponseMs { get; set; }
        public int ClientMs { get; set; }
        public decimal Weight { get; set; } = 1.0m;
        public bool Flagged { get; set; }
        public string? FlagReason { get; set; }
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }

    public class MbtiProfile
    {
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public int? EquippedTitleId { get; set; }
        /// <summary>public | members | private</summary>
        public string Visibility { get; set; } = "public";
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    }

    public class MbtiTitleAward
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public int? SessionId { get; set; }
        public string Title { get; set; } = string.Empty;
        public string Subtitle { get; set; } = string.Empty;
        public string MbtiType { get; set; } = string.Empty;
        public string Rarity { get; set; } = "R";
        public string RarityLabel { get; set; } = string.Empty;
        public string Tagline { get; set; } = string.Empty;
        /// <summary>earned | admin</summary>
        public string Source { get; set; } = "earned";
        public bool IsEquipped { get; set; }
        public string? Note { get; set; }
        public DateTime AwardedAtUtc { get; set; } = DateTime.UtcNow;
        /// <summary>用户删除全部测评数据时隐藏该头衔（管理员审计仍保留）；管理员重新授予/新测评会清除该标记。</summary>
        public DateTime? UserDeletedAtUtc { get; set; }
    }

    public class MbtiUserQuota
    {
        public int UserId { get; set; }
        public int? WeeklyLimitOverride { get; set; }
        public DateTime? LastResetAtUtc { get; set; }
        public string? Note { get; set; }
        public string? UpdatedBy { get; set; }
        public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    }

    public class MbtiConsent
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public string? SessionPublicId { get; set; }
        public string Version { get; set; } = "v1.0";
        public string Scope { get; set; } = "privacy+disclaimer";
        public bool Accepted { get; set; } = true;
        public string? UserAgent { get; set; }
        public DateTime AcceptedAtUtc { get; set; } = DateTime.UtcNow;
    }

    public class MbtiAiLog
    {
        public int Id { get; set; }
        public int SessionId { get; set; }
        public string SessionPublicId { get; set; } = string.Empty;
        public int UserId { get; set; }
        /// <summary>question | followup | report</summary>
        public string Step { get; set; } = "report";
        public string Provider { get; set; } = "deepseek";
        public string Model { get; set; } = string.Empty;
        public int PromptTokens { get; set; }
        public int CompletionTokens { get; set; }
        public int TotalTokens { get; set; }
        public decimal EstimatedCost { get; set; }
        public long LatencyMs { get; set; }
        public bool Success { get; set; } = true;
        public string? Error { get; set; }
        public string? RequestText { get; set; }
        public string? ResponseText { get; set; }
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }

    /// <summary>仅用于本地演示模式（未配置 Turso 的开发环境）的登录账号。</summary>
    public class MbtiLocalAccount
    {
        public int Id { get; set; }
        public string Username { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string PasswordHash { get; set; } = string.Empty;
        public bool IsAdmin { get; set; }
        public bool IsApproved { get; set; } = true;
        public bool IsDeleted { get; set; }
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
        public DateTime? LastLoginAtUtc { get; set; }
    }

    // ============================================================
    // 题库 / 文案库（反序列化 Data/*.json）
    // ============================================================

    public class MbtiCoreBank
    {
        public string Version { get; set; } = "1.0";
        public List<MbtiCoreItem> Mbti { get; set; } = new();
        public List<MbtiAttentionItem> Attention { get; set; } = new();
        public List<MbtiFollowUpItem> Followups { get; set; } = new();
    }

    public class MbtiCoreItem
    {
        public string Id { get; set; } = string.Empty;
        public string Axis { get; set; } = "EI";
        public string Facet { get; set; } = string.Empty;
        public int Direction { get; set; } = 1;
        public bool Standard { get; set; }
        public string Text { get; set; } = string.Empty;
    }

    public class MbtiAttentionItem
    {
        public string Id { get; set; } = string.Empty;
        public int Expected { get; set; }
        public bool Standard { get; set; }
        public string Text { get; set; } = string.Empty;
    }

    public class MbtiFollowUpItem
    {
        public string Id { get; set; } = string.Empty;
        public string Axis { get; set; } = "EI";
        public int Direction { get; set; } = 1;
        public string Text { get; set; } = string.Empty;
    }

    public class MbtiCrossBank
    {
        public string Version { get; set; } = "1.0";
        public List<MbtiCrossItem> Items { get; set; } = new();
    }

    public class MbtiCrossItem
    {
        public string Id { get; set; } = string.Empty;
        public string System { get; set; } = "BIG_N";
        public string Target { get; set; } = "BIG_N";
        public int Direction { get; set; } = 1;
        public string? Facet { get; set; }
        public string Text { get; set; } = string.Empty;
    }

    public class MbtiTypeProfile
    {
        public string Title { get; set; } = string.Empty;
        public string Rarity { get; set; } = "R";
        public string RarityLabel { get; set; } = string.Empty;
        public string Tagline { get; set; } = string.Empty;
        public string Essence { get; set; } = string.Empty;
        public List<string> Keywords { get; set; } = new();
        public List<string> Strengths { get; set; } = new();
        public List<string> Blindspots { get; set; } = new();
        public List<string> Growth { get; set; } = new();
        public string WorkStyle { get; set; } = string.Empty;
        public string Relationships { get; set; } = string.Empty;
        public string Quote { get; set; } = string.Empty;
        public List<MbtiChapter> Chapters { get; set; } = new();
    }

    public class MbtiTypeLibrary
    {
        public string Version { get; set; } = "1.0";
        public Dictionary<string, MbtiTypeProfile> Types { get; set; } = new();
    }

    // ============================================================
    // 报告结构（ResultJson 与页面共用）
    // ============================================================

    public class MbtiReport
    {
        public string Version { get; set; } = "1.0";
        public string PublicId { get; set; } = string.Empty;
        public string Username { get; set; } = string.Empty;
        public string Mode { get; set; } = "standard";
        public string ModeLabel { get; set; } = "标准版";
        public string GeneratedAt { get; set; } = string.Empty;
        /// <summary>local | deepseek</summary>
        public string Engine { get; set; } = "local";
        public string EngineLabel { get; set; } = "心象推演引擎";
        /// <summary>AI 智能体版开始前采集的前情摘要（不含用户补充说明原文），用于报告页展示。</summary>
        public string? UserContextSummary { get; set; }
        public string Headline { get; set; } = string.Empty;
        public MbtiTypeReport Mbti { get; set; } = new();
        public string Summary { get; set; } = string.Empty;
        public string Portrait { get; set; } = string.Empty;
        public List<MbtiChapter> Chapters { get; set; } = new();
        public MbtiValidityReport Validity { get; set; } = new();
        public List<MbtiFollowUpNote> FollowUpNotes { get; set; } = new();
        public MbtiSystemsReport? Systems { get; set; }
        public List<string> Tags { get; set; } = new();
        public string Disclaimer { get; set; } = string.Empty;
    }

    public class MbtiTypeReport
    {
        public string Type { get; set; } = string.Empty;
        public string TypeName { get; set; } = string.Empty;
        public string Title { get; set; } = string.Empty;
        public string Subtitle { get; set; } = string.Empty;
        public string Rarity { get; set; } = "R";
        public string RarityLabel { get; set; } = string.Empty;
        public string Tagline { get; set; } = string.Empty;
        public string Essence { get; set; } = string.Empty;
        public string Quote { get; set; } = string.Empty;
        public List<string> Keywords { get; set; } = new();
        public List<string> Strengths { get; set; } = new();
        public List<string> Blindspots { get; set; } = new();
        public List<string> Growth { get; set; } = new();
        public string WorkStyle { get; set; } = string.Empty;
        public string Relationships { get; set; } = string.Empty;
        public List<MbtiDimensionReport> Dimensions { get; set; } = new();
        public List<MbtiFunctionItem> FunctionStack { get; set; } = new();
    }

    public class MbtiFunctionItem
    {
        public string Code { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Role { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
    }

    public class MbtiDimensionReport
    {
        public string Axis { get; set; } = string.Empty;
        public string Label { get; set; } = string.Empty;
        public string Left { get; set; } = string.Empty;
        public string Right { get; set; } = string.Empty;
        public int LeftPercent { get; set; } = 50;
        public int RightPercent { get; set; } = 50;
        public string Preference { get; set; } = string.Empty;
        public string PreferenceLabel { get; set; } = string.Empty;
        public int Clarity { get; set; }
        public bool IsBorderline { get; set; }
        public bool FollowUpAsked { get; set; }
        public string Summary { get; set; } = string.Empty;
        public string FacetNote { get; set; } = string.Empty;
        public List<MbtiFacetScore> Facets { get; set; } = new();
    }

    public class MbtiFacetScore
    {
        public string Name { get; set; } = string.Empty;
        public int LeftPercent { get; set; } = 50;
        public int RightPercent { get; set; } = 50;
        public string Preference { get; set; } = string.Empty;
        public int ItemCount { get; set; }
    }

    public class MbtiChapter
    {
        public string Icon { get; set; } = string.Empty;
        public string Title { get; set; } = string.Empty;
        public string Content { get; set; } = string.Empty;
    }

    public class MbtiValidityReport
    {
        public int Score { get; set; } = 100;
        public string Label { get; set; } = "高可信";
        /// <summary>high | medium | low</summary>
        public string Level { get; set; } = "high";
        public List<string> Notes { get; set; } = new();
        public int AttentionPassed { get; set; }
        public int AttentionTotal { get; set; }
        public int FastAnswerCount { get; set; }
        public int VeryFastAnswerCount { get; set; }
        public int LongestSameRun { get; set; }
        public double AverageResponseMs { get; set; }
        public double ConfidenceFactor { get; set; } = 1.0;
        public List<string> AdjustedDimensions { get; set; } = new();
    }

    public class MbtiFollowUpNote
    {
        public string Axis { get; set; } = string.Empty;
        public string Label { get; set; } = string.Empty;
        public string Text { get; set; } = string.Empty;
    }

    public class MbtiSystemsReport
    {
        public MbtiBigFiveReport? BigFive { get; set; }
        public MbtiDiscReport? Disc { get; set; }
        public MbtiEnneagramReport? Enneagram { get; set; }
        public MbtiHollandReport? Holland { get; set; }
        public MbtiAttachmentReport? Attachment { get; set; }
    }

    public class MbtiTraitScore
    {
        public string Key { get; set; } = string.Empty;
        public string Label { get; set; } = string.Empty;
        public int Value { get; set; } = 50;
        public string? Blurb { get; set; }
    }

    public class MbtiBigFiveReport
    {
        public List<MbtiTraitScore> Traits { get; set; } = new();
        public string Summary { get; set; } = string.Empty;
        public string Note { get; set; } = string.Empty;
    }

    public class MbtiDiscReport
    {
        public List<MbtiTraitScore> Styles { get; set; } = new();
        public string Primary { get; set; } = string.Empty;
        public string Secondary { get; set; } = string.Empty;
        public string Code { get; set; } = string.Empty;
        public string Summary { get; set; } = string.Empty;
        public string Note { get; set; } = string.Empty;
    }

    public class MbtiEnneagramItem
    {
        public string Code { get; set; } = string.Empty;
        public string Wing { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public int Score { get; set; }
        public string Summary { get; set; } = string.Empty;
    }

    public class MbtiEnneagramReport
    {
        public List<MbtiEnneagramItem> Top { get; set; } = new();
        public string Summary { get; set; } = string.Empty;
        public string Note { get; set; } = string.Empty;
    }

    public class MbtiHollandReport
    {
        public List<MbtiTraitScore> Types { get; set; } = new();
        public string Code { get; set; } = string.Empty;
        public string Summary { get; set; } = string.Empty;
        public string Note { get; set; } = string.Empty;
    }

    public class MbtiAttachmentReport
    {
        public string Style { get; set; } = string.Empty;
        public int Anxiety { get; set; } = 50;
        public int Avoidance { get; set; } = 50;
        public string Summary { get; set; } = string.Empty;
        public string Note { get; set; } = string.Empty;
    }

    // 内部使用的题目载体：绝不原样返回到答题 API。
    public class MbtiQuestionInternal
    {
        public string Key { get; set; } = string.Empty;
        public string? BankItemId { get; set; }
        public string Source { get; set; } = "bank";
        /// <summary>mbti | attention | followup | cross</summary>
        public string Kind { get; set; } = "mbti";
        public string System { get; set; } = "MBTI";
        public string? Axis { get; set; }
        public string? Facet { get; set; }
        public string Prompt { get; set; } = string.Empty;
        public int Direction { get; set; } = 1;
        public bool IsAttention { get; set; }
        public int? Expected { get; set; }
        public bool IsFollowUp { get; set; }
        public string Stage { get; set; } = "core";
        public DateTime ServedAtUtc { get; set; } = DateTime.UtcNow;
    }

    // 对外的最低限度题目信息（不含维度、方向、得分、目标体系）。
    public class MbtiPublicQuestion
    {
        public string Id { get; set; } = string.Empty;
        public string Text { get; set; } = string.Empty;
        public int Index { get; set; }
        public int PlannedTotal { get; set; }
        public bool IsFollowUp { get; set; }
        public string Stage { get; set; } = "core";
        public string Hint { get; set; } = "请跟随第一感觉，选择最贴近你的程度";
    }

    public class MbtiPlanEntry
    {
        public string Type { get; set; } = "bank";
        public string? BankItemId { get; set; }
        public string? Kind { get; set; }
        public string? System { get; set; }
        public string? Axis { get; set; }
        public string? Target { get; set; }
        public int Direction { get; set; } = 1;
        public string? Facet { get; set; }
    }

    public class MbtiPendingFollowUp
    {
        public string Axis { get; set; } = "EI";
        public int Direction { get; set; } = 1;
        public bool Asked { get; set; }
    }

    /// <summary>AI 在用户作答当前题时，后台预生成的下一道（或下几道）核心题。</summary>
    public class MbtiPrefetchedQuestion
    {
        /// <summary>对应 PlanJson 中的下标。</summary>
        public int PlanIndex { get; set; }
        public string Target { get; set; } = "EI";
        public int Direction { get; set; } = 1;
        public string Facet { get; set; } = string.Empty;
        public string Prompt { get; set; } = string.Empty;
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }

    public class MbtiSpectrumCard
    {
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public string Title { get; set; } = string.Empty;
        public string Subtitle { get; set; } = string.Empty;
        public string MbtiType { get; set; } = string.Empty;
        public string Rarity { get; set; } = "R";
        public string RarityLabel { get; set; } = string.Empty;
        public string Tagline { get; set; } = string.Empty;
        public string Visibility { get; set; } = "public";
        public string VisibilityLabel { get; set; } = "所有人可见";
        public string Source { get; set; } = "earned";
        public string? AvatarUrl { get; set; }
        public DateTime AwardedAtUtc { get; set; }
        public string AwardedAtLabel { get; set; } = string.Empty;
        public bool IsSelf { get; set; }
    }

    public class MbtiSpectrumResult
    {
        public bool WallEnabled { get; set; } = true;
        public List<MbtiSpectrumCard> Cards { get; set; } = new();
        public int VisibleCount { get; set; }
        public int TotalExplorers { get; set; }
        public int TotalAssessments { get; set; }
        public int TotalTitles { get; set; }
        public int PublicProfiles { get; set; }
        public bool LoggedIn { get; set; }
        public string? ViewerName { get; set; }
        public bool ViewerIsAdmin { get; set; }
        public bool ViewerHasProfile { get; set; }
        public string? ViewerVisibility { get; set; }
    }

    public class MbtiReportViewData
    {
        public bool Found { get; set; }
        public bool CanView { get; set; }
        public bool IsOwner { get; set; }
        public bool IsAdminViewer { get; set; }
        public MbtiSession? Session { get; set; }
        public MbtiReport? Report { get; set; }
        public MbtiTitleAward? EquippedTitle { get; set; }
        public string Visibility { get; set; } = "public";
        public bool WallEnabled { get; set; } = true;
        public List<MbtiTitleAward> Titles { get; set; } = new();
    }

    public class MbtiTerminationViewData
    {
        public bool Found { get; set; }
        public bool CanView { get; set; }
        public bool IsOwner { get; set; }
        public bool IsAdminViewer { get; set; }
        public MbtiSession? Session { get; set; }
        public int QuotaLimit { get; set; }
        public int QuotaUsed { get; set; }
        public int QuotaRemaining { get; set; }
        public bool QuotaUnlimited { get; set; }
        public string? NextResetAt { get; set; }
        public string? NextResetAtLabel { get; set; }
        public string? TerminatedAtLabel { get; set; }
        public int Answered { get; set; }
        public int Planned { get; set; }
        public bool AdminExempt { get; set; } = true;
        public string ContactEmail { get; set; } = "chris_hopper@qq.com";
    }
}
