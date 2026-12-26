namespace MyPersonalWebsite.Models
{
    public class EmailVerificationViewModel
    {
        public string Email { get; set; } = string.Empty;
        public string? DemoCode { get; set; }
        public string? StatusMessage { get; set; }
        public string? ErrorMessage { get; set; }
        public int ResendCount { get; set; }
        public int RemainingResends { get; set; } = 3;
        public int CooldownSeconds { get; set; }
        public int MaxResends { get; set; } = 3;
    }
}
