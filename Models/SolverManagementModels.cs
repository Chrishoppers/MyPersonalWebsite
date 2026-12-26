using System;
using System.Collections.Generic;

namespace MyPersonalWebsite.Models
{
    /// <summary>智能拍题的全站设置（固定只有 Id=1 一行）。</summary>
    public class SolverSettings
    {
        public const string DefaultSubjectScope = "数学、物理、化学、生物、地理、历史、语文、英语";
        public const string DefaultGradeScope = "小学、初中、高中";
        public const string DefaultUserNotice =
            "请上传清晰、完整、光线均匀的题目图片，一页题目不要过多。AI 解答仅供学习参考，请先独立思考并核对每一步；每日次数按北京时间 0 点重置，未成功解答的请求不扣次数。";
        public const string DefaultAnswerRequirements =
            "1. 先判断学科与已知条件，再给出完整、连贯的解题过程。\n" +
            "2. 每一步说明依据、公式或关键词；计算题保留关键中间步骤、单位和检验过程。\n" +
            "3. 选择题说明正确选项及理由；解答题写出规范结论；作文或开放题给出审题要点、提纲和示范片段，不直接代写整篇。\n" +
            "4. 在「答案：」一行给出最终结论，并补充一两条易错点或检验方法（如适用）。\n" +
            "5. 若识别文本有误、条件不足或题目超出范围，请明确指出，不要编造条件或数据。";

        public int Id { get; set; } = 1;
        public bool IsEnabled { get; set; } = true;
        /// <summary>全站每日次数；0 表示不限次数。</summary>
        public int DailyLimit { get; set; } = 10;
        public int MaxQuestionsPerRequest { get; set; } = 6;
        public int MaxImageSizeMb { get; set; } = 8;
        public int MaxQuestionChars { get; set; } = 3000;
        public int MaxTokensPerQuestion { get; set; } = 1500;
        public string SubjectScope { get; set; } = DefaultSubjectScope;
        public string GradeScope { get; set; } = DefaultGradeScope;
        public string UserNotice { get; set; } = DefaultUserNotice;
        public string AnswerRequirements { get; set; } = DefaultAnswerRequirements;
        public DateTime UpdatedAt { get; set; } = DateTime.Now;
        public string? UpdatedBy { get; set; }

        public static SolverSettings CreateDefault() => new SolverSettings();
    }

    /// <summary>管理员给单个用户设置的拍题策略；无记录时跟随全站设置。</summary>
    public class SolverUserPolicy
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public int? DailyLimitOverride { get; set; }
        public bool IsBlocked { get; set; }
        public string Note { get; set; } = string.Empty;
        public DateTime UpdatedAt { get; set; } = DateTime.Now;
        public string UpdatedBy { get; set; } = string.Empty;
    }

    /// <summary>每次 AI 拍题/讲解请求的使用记录。QuotaConsumed 仅在至少得到一道有效解答时为 true。</summary>
    public class SolverUsageRecord
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        /// <summary>upload / ask / explain</summary>
        public string RequestType { get; set; } = "upload";
        public string Source { get; set; } = string.Empty;
        public long ImageSizeBytes { get; set; }
        public int QuestionCount { get; set; }
        public int DetectedCount { get; set; }
        public int SuccessCount { get; set; }
        /// <summary>success / partial / failed</summary>
        public string Status { get; set; } = "failed";
        public bool QuotaConsumed { get; set; }
        public int PromptTokens { get; set; }
        public int CompletionTokens { get; set; }
        public long DurationMs { get; set; }
        public string OcrText { get; set; } = string.Empty;
        public string ProblemsJson { get; set; } = string.Empty;
        public string ErrorMessage { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.Now;
    }

    /// <summary>使用记录列表用的轻量投影，不包含题面、解答、OCR 全文。</summary>
    public class SolverUsageRecordSummary
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public string RequestType { get; set; } = "upload";
        public string Source { get; set; } = string.Empty;
        public long ImageSizeBytes { get; set; }
        public int QuestionCount { get; set; }
        public int DetectedCount { get; set; }
        public int SuccessCount { get; set; }
        public string Status { get; set; } = "failed";
        public bool QuotaConsumed { get; set; }
        public int PromptTokens { get; set; }
        public int CompletionTokens { get; set; }
        public long DurationMs { get; set; }
        public string ErrorMessage { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
    }

    public class SolverStats
    {
        public int TotalRequests { get; set; }
        public int TotalQuotaConsumed { get; set; }
        public long TotalQuestions { get; set; }
        public long TotalSolved { get; set; }
        public long TotalPromptTokens { get; set; }
        public long TotalCompletionTokens { get; set; }
        public int TodayRequests { get; set; }
        public int TodayQuotaConsumed { get; set; }
        public int TodaySuccess { get; set; }
        public int TodayPartial { get; set; }
        public int TodayFailed { get; set; }
        public int TodayActiveUsers { get; set; }
        public long TodayPromptTokens { get; set; }
        public long TodayCompletionTokens { get; set; }
    }

    /// <summary>管理端“用户与限制”列表行。</summary>
    public class SolverPolicyUser
    {
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public bool IsAdmin { get; set; }
        public bool IsBanned { get; set; }
        public int? DailyLimitOverride { get; set; }
        public bool IsBlocked { get; set; }
        public string Note { get; set; } = string.Empty;
        public DateTime? UpdatedAt { get; set; }
        public string UpdatedBy { get; set; } = string.Empty;
    }

    /// <summary>当前用户的有效拍题额度（全局设置 + 个人策略 + 今日已用）。</summary>
    public class SolverAccessSnapshot
    {
        public SolverSettings Settings { get; set; } = new SolverSettings();
        public SolverUserPolicy? Policy { get; set; }
        public int DailyLimit { get; set; }
        public int UsedToday { get; set; }
        public int Remaining { get; set; }
        public bool IsUnlimited { get; set; }
        public bool IsBlockedByPolicy { get; set; }
        public bool IsEnabled => Settings.IsEnabled;
        public bool CanUse => IsEnabled && !IsBlockedByPolicy && (IsUnlimited || Remaining > 0);

        public string? GetDenialMessage()
        {
            if (!IsEnabled) return "智能拍题正在维护升级，暂时不可用，请稍后再来。";
            if (IsBlockedByPolicy) return "你的智能拍题权限已被管理员暂停，如有疑问请联系管理员。";
            if (!IsUnlimited && Remaining <= 0) return "今日拍题次数已用完，明天 0 点自动重置。";
            return null;
        }
    }

    public class SolverPageViewModel
    {
        public SolverAccessSnapshot Access { get; set; } = new SolverAccessSnapshot();
        public string? LoadError { get; set; }
        public bool IsAdmin { get; set; }
        public string Username { get; set; } = string.Empty;
    }

    public class SolverSavePolicyRequest
    {
        public int UserId { get; set; }
        public int? DailyLimitOverride { get; set; }
        public bool IsBlocked { get; set; }
        public string? Note { get; set; }
    }

    public class SolverIdRequest
    {
        public int Id { get; set; }
    }

    public class SolverDashboardDto
    {
        public SolverSettings Settings { get; set; } = new SolverSettings();
        public SolverStats Stats { get; set; } = new SolverStats();
        public List<SolverUsageRecordSummary> Records { get; set; } = new();
        public List<SolverPolicyUser> Users { get; set; } = new();
        public string Storage { get; set; } = "local";
        public string ServerTime { get; set; } = string.Empty;
    }

    public class SolverQuotaDto
    {
        public bool Enabled { get; set; }
        public bool Blocked { get; set; }
        public bool Unlimited { get; set; }
        public int DailyLimit { get; set; }
        public int UsedToday { get; set; }
        public int Remaining { get; set; }
        public bool CanUse { get; set; }
    }
}
