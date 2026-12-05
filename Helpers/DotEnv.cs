using System;
using System.IO;
using System.Linq;

namespace MyPersonalWebsite.Helpers
{
    /// <summary>
    /// 极简 .env 加载器（零第三方依赖）。
    /// 仅用于本地开发：把密钥放在项目根目录的 .env 文件（已被 .gitignore 忽略），
    /// 启动时读入环境变量。生产环境（Railway 等）请直接配置环境变量，不要依赖 .env。
    ///
    /// 规则：
    ///  - 每行 KEY=VALUE / KEY="VALUE" / KEY='VALUE'
    ///  - # 开头为注释，空行忽略
    ///  - 已经存在的环境变量不会被覆盖（真实环境变量 / 平台注入值优先）
    /// </summary>
    public static class DotEnv
    {
        public static void Load(string? directory = null)
        {
            string? dir = directory;
            if (string.IsNullOrEmpty(dir))
            {
                dir = Directory.GetCurrentDirectory();
            }

            var candidates = new[]
            {
                Path.Combine(dir, ".env"),
                Path.Combine(AppContext.BaseDirectory, ".env"),
            };

            var path = candidates.FirstOrDefault(File.Exists);
            if (path == null)
            {
                return;
            }

            try
            {
                foreach (var rawLine in File.ReadAllLines(path))
                {
                    var line = rawLine.Trim();
                    if (line.Length == 0 || line.StartsWith("#"))
                    {
                        continue;
                    }

                    // 去掉行尾注释（仅当 # 前面有空格时才视为注释，避免误伤值里的 #）
                    var hashIdx = line.IndexOf(" #", StringComparison.Ordinal);
                    if (hashIdx > 0)
                    {
                        line = line.Substring(0, hashIdx).TrimEnd();
                    }

                    var eq = line.IndexOf('=');
                    if (eq <= 0)
                    {
                        continue;
                    }

                    var key = line.Substring(0, eq).Trim();
                    var value = line.Substring(eq + 1).Trim();

                    // 去除首尾引号
                    if (value.Length >= 2 &&
                        ((value[0] == '"' && value[value.Length - 1] == '"') ||
                         (value[0] == '\'' && value[value.Length - 1] == '\'')))
                    {
                        value = value.Substring(1, value.Length - 2);
                    }

                    if (string.IsNullOrWhiteSpace(key))
                    {
                        continue;
                    }

                    // 已存在的环境变量优先（Railway / 系统注入的值不被本地 .env 覆盖）
                    if (Environment.GetEnvironmentVariable(key) != null)
                    {
                        continue;
                    }

                    Environment.SetEnvironmentVariable(key, value);
                }
            }
            catch
            {
                // 读取 .env 失败不应阻止应用启动
            }
        }
    }
}
