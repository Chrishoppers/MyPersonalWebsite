using System;

namespace MyPersonalWebsite.Models
{
    public class SolverSession
    {
        public string Id { get; set; } = Guid.NewGuid().ToString("N");
        public int UserId { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.Now;
        public List<DetectedProblem> Problems { get; set; } = new();
    }

    public class DetectedProblem
    {
        public string Id { get; set; } = string.Empty;
        public string ShortText { get; set; } = string.Empty;
        public string FullText { get; set; } = string.Empty;
        public string? AiAnswer { get; set; }
        public List<ProblemStep> Steps { get; set; } = new();
        public string ErrorMessage { get; set; } = string.Empty;
        public bool IsSolved => !string.IsNullOrWhiteSpace(AiAnswer);
    }

    public class ProblemStep
    {
        public int Index { get; set; }
        public string Content { get; set; } = string.Empty;
    }

    public class SolverProcessResult
    {
        public bool OcrSucceeded { get; set; }
        public bool OcrTextWasTruncated { get; set; }
        public string OcrText { get; set; } = string.Empty;
        public int DetectedCount { get; set; }
        public List<DetectedProblem> Problems { get; set; } = new();
        public int PromptTokens { get; set; }
        public int CompletionTokens { get; set; }
        public string ErrorMessage { get; set; } = string.Empty;
        public List<string> Errors { get; set; } = new();
        public bool HasSuccessfulAnswer => Problems.Any(p => p.IsSolved);
        public int SuccessCount => Problems.Count(p => p.IsSolved);
    }
}
