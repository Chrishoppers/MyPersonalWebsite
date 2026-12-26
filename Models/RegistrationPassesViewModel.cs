using System.Collections.Generic;

namespace MyPersonalWebsite.Models
{
    public class RegistrationPassesViewModel
    {
        public List<RegistrationPass> Passes { get; set; } = new();
        public string? Error { get; set; }
        public string? Message { get; set; }
        public string? Username { get; set; }
        public string? Email { get; set; }
        public string? RealName { get; set; }
        public string? Tag { get; set; }
        public string? AdminNote { get; set; }
        public int ValidityDays { get; set; } = 7;
    }
}
