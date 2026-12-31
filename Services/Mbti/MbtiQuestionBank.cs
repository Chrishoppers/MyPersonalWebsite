using System.Text.Json;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    /// <summary>
    /// 只读题库与文案库。首次访问时从 Data/*.json 加载，并做结构校验。
    /// </summary>
    public class MbtiQuestionBank
    {
        private readonly string _dataDir;
        private readonly ILogger<MbtiQuestionBank> _logger;
        private readonly object _lock = new();
        private MbtiCoreBank? _core;
        private MbtiCrossBank? _cross;
        private MbtiTypeLibrary? _types;

        private static readonly JsonSerializerOptions JsonOpts = new()
        {
            PropertyNameCaseInsensitive = true,
            ReadCommentHandling = JsonCommentHandling.Skip,
            AllowTrailingCommas = true
        };

        public MbtiQuestionBank(IWebHostEnvironment env, ILogger<MbtiQuestionBank> logger)
        {
            _dataDir = Path.Combine(env.ContentRootPath, "Data");
            _logger = logger;
        }

        public MbtiCoreBank Core
        {
            get
            {
                EnsureLoaded();
                return _core!;
            }
        }

        public MbtiCrossBank Cross
        {
            get
            {
                EnsureLoaded();
                return _cross!;
            }
        }

        public MbtiTypeLibrary Types
        {
            get
            {
                EnsureLoaded();
                return _types!;
            }
        }

        private void EnsureLoaded()
        {
            if (_core != null && _cross != null && _types != null) return;
            lock (_lock)
            {
                if (_core != null && _cross != null && _types != null) return;
                _core = LoadJson<MbtiCoreBank>("mbti-core-bank.json");
                _cross = LoadJson<MbtiCrossBank>("mbti-cross-bank.json");
                _types = LoadJson<MbtiTypeLibrary>("mbti-types.json");
                Validate();
                _logger.LogInformation("人格星图题库已载入：{Mbti} 道主轴题、{Cross} 道交叉题、{Types} 个类型档案",
                    _core.Mbti.Count, _cross.Items.Count, _types.Types.Count);
            }
        }

        private T LoadJson<T>(string fileName) where T : new()
        {
            var path = Path.Combine(_dataDir, fileName);
            if (!File.Exists(path))
                throw new FileNotFoundException($"缺少人格测评数据文件：{path}");
            var json = File.ReadAllText(path);
            try
            {
                return JsonSerializer.Deserialize<T>(json, JsonOpts) ?? new T();
            }
            catch (Exception ex)
            {
                throw new InvalidOperationException($"人格测评数据文件 {fileName} 不是合法 JSON：{ex.Message}", ex);
            }
        }

        private void Validate()
        {
            var errors = new List<string>();
            var core = _core!;
            if (core.Mbti.Count != 80) errors.Add($"核心题库应为 80 题，实际 {core.Mbti.Count}");
            foreach (var axis in new[] { "EI", "SN", "TF", "JP" })
            {
                var items = core.Mbti.Where(i => i.Axis == axis).ToList();
                if (items.Count != 20) errors.Add($"{axis} 应为 20 题，实际 {items.Count}");
                if (items.Count(i => i.Standard) != 10) errors.Add($"{axis} 标准题应为 10 题，实际 {items.Count(i => i.Standard)}");
                if (items.Count(i => i.Direction > 0) != 10) errors.Add($"{axis} 正/反方向应为 10/10，实际 {items.Count(i => i.Direction > 0)}/{items.Count(i => i.Direction < 0)}");
                if (items.Any(i => string.IsNullOrWhiteSpace(i.Id) || string.IsNullOrWhiteSpace(i.Text))) errors.Add($"{axis} 存在空题目或 ID");
                if (items.Any(i => i.Direction != 1 && i.Direction != -1)) errors.Add($"{axis} 存在非法 direction");
            }
            if (core.Mbti.Select(i => i.Id).Distinct().Count() != core.Mbti.Count) errors.Add("核心题库 ID 重复");
            if (core.Mbti.Select(i => i.Text.Trim()).Distinct().Count() != core.Mbti.Count) errors.Add("核心题库题干重复");
            if (core.Attention.Count < 16) errors.Add($"注意力校验题不足 16 题，实际 {core.Attention.Count} 题");
            if (core.Attention.Count(i => i.Standard) < 8) errors.Add($"标准版注意力校验题不足 8 题，实际 {core.Attention.Count(i => i.Standard)} 题");
            if (core.Attention.Any(i => i.Expected < 1 || i.Expected > 5)) errors.Add("注意力校验题 expected 必须在 1–5 之间");
            if (core.Attention.Select(i => i.Text.Trim()).Distinct().Count() != core.Attention.Count) errors.Add("注意力校验题题干重复");
            if (!core.Attention.Any(i => i.Expected is 2 or 3 or 4)) errors.Add("注意力校验题缺少明确指令题（expected=2/3/4）");
            if (core.Attention.Count(i => i.Standard && (i.Expected is 2 or 3 or 4)) < 2) errors.Add("标准版注意力校验池至少需要 2 道明确指令题");
            foreach (var axis in new[] { "EI", "SN", "TF", "JP" })
            {
                var fups = core.Followups.Where(i => i.Axis == axis).ToList();
                if (fups.Count < 2) errors.Add($"{axis} 边界追问不足 2 题");
            }
            if (core.Followups.Count > 0 && core.Followups.Any(i => i.Direction != 1 && i.Direction != -1)) errors.Add("追问 direction 非法");

            var cross = _cross!.Items;
            if (cross.Count(i => i.System == "BIG_N") != 12) errors.Add("BIG_N 应为 12 题");
            if (cross.Count(i => i.System == "DISC") != 16) errors.Add("DISC 应为 16 题");
            if (cross.Count(i => i.System == "RIASEC") != 12) errors.Add("RIASEC 应为 12 题");
            if (cross.Count(i => i.System == "ATTACH") != 10) errors.Add("ATTACH 应为 10 题");
            if (cross.Select(i => i.Id).Distinct().Count() != cross.Count) errors.Add("交叉题库 ID 重复");
            if (cross.Select(i => i.Text.Trim()).Distinct().Count() != cross.Count) errors.Add("交叉题库题干重复");
            if (cross.Any(i => string.IsNullOrWhiteSpace(i.Target) || string.IsNullOrWhiteSpace(i.Text))) errors.Add("交叉题存在空 target 或题干");
            if (cross.Any(i => i.Direction != 1 && i.Direction != -1)) errors.Add("交叉题存在非法 direction");

            var types = _types!.Types;
            if (types.Count != 16) errors.Add($"类型档案应为 16 个，实际 {types.Count}");
            foreach (var t in new[] { "INTJ", "INTP", "ENTJ", "ENTP", "INFJ", "INFP", "ENFJ", "ENFP", "ISTJ", "ISFJ", "ESTJ", "ESFJ", "ISTP", "ISFP", "ESTP", "ESFP" })
            {
                if (!types.ContainsKey(t)) errors.Add($"缺少类型档案：{t}");
                else
                {
                    var p = types[t];
                    if (string.IsNullOrWhiteSpace(p.Title) || string.IsNullOrWhiteSpace(p.Tagline) || string.IsNullOrWhiteSpace(p.Essence))
                        errors.Add($"类型 {t} 的 title/tagline/essence 为空");
                    if (p.Chapters == null || p.Chapters.Count < 4) errors.Add($"类型 {t} 的 chapters 不足 4 章");
                }
            }
            if (errors.Count > 0)
                throw new InvalidOperationException("人格测评数据校验失败：" + string.Join("；", errors));
        }

        public MbtiTypeProfile GetTypeProfile(string type)
        {
            if (Types.Types.TryGetValue(type, out var profile)) return profile;
            throw new KeyNotFoundException($"未找到类型档案 {type}");
        }

        public MbtiCoreItem? FindCore(string id) => Core.Mbti.FirstOrDefault(i => i.Id == id);
        public MbtiAttentionItem? FindAttention(string id) => Core.Attention.FirstOrDefault(i => i.Id == id);
        public MbtiFollowUpItem? FindFollowup(string id) => Core.Followups.FirstOrDefault(i => i.Id == id);
        public MbtiCrossItem? FindCross(string id) => Cross.Items.FirstOrDefault(i => i.Id == id);
    }
}
