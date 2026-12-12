using System;

namespace MyPersonalWebsite.Models
{
    /// <summary>
    /// 网站反馈 / 异常记录
    /// </summary>
    public class FeedbackReport
    {
        public int Id { get; set; }

        /// <summary>类型：error 异常 / bug 功能问题 / suggestion 建议 / feedback 一般反馈</summary>
        public string Type { get; set; } = "feedback";

        /// <summary>来源页面 URL</summary>
        public string Source { get; set; } = "";

        /// <summary>反馈内容 / 错误信息</summary>
        public string Message { get; set; } = "";

        /// <summary>异常堆栈（仅 error 类型）</summary>
        public string StackTrace { get; set; } = "";

        /// <summary>浏览器 User-Agent</summary>
        public string UserAgent { get; set; } = "";

        /// <summary>提交用户 Id（未登录为 null）</summary>
        public int? UserId { get; set; }

        /// <summary>提交用户昵称</summary>
        public string Username { get; set; } = "";

        /// <summary>状态：pending 待处理 / resolved 已解决 / ignored 已忽略</summary>
        public string Status { get; set; } = "pending";

        /// <summary>管理员备注</summary>
        public string AdminNote { get; set; } = "";

        public DateTime CreatedAt { get; set; } = DateTime.Now;
        public DateTime? ResolvedAt { get; set; }
    }
}
