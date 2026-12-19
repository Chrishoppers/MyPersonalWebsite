using System.IO.Compression;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace MyPersonalWebsite.Services.Mbti
{
    /// <summary>
    /// 人格星图云快照：Render 等容器平台的本地磁盘是临时的，重启/重新部署后 SQLite 会被清空。
    /// 这里把整个 SQLite 文件压缩成快照，写入站点已经在用的 Turso 数据库（独立的两张快照表），
    /// 启动时在 EF / 种子数据之前恢复。生产环境配置 TURSO_* 后自动启用；本地无 Turso 时不启用。
    /// 可通过 Mbti:EnableCloudBackup 显式开关；Mbti:BackupUrl / BackupToken 仅用于本地隔离测试。
    /// </summary>
    public class MbtiTursoSnapshotStore
    {
        private const string SnapshotMagic = "MBTISNAP1";
        private const int ChunkSize = 180_000;
        private static readonly SemaphoreSlim Gate = new(1, 1);
        private static volatile bool _schemaReady;

        private readonly HttpClient _http;
        private readonly ILogger<MbtiTursoSnapshotStore> _logger;
        private readonly string _databaseUrl;
        private readonly string _authToken;
        private readonly string _pipelineUrl;
        private string _lastResponseBody = "";

        public bool Enabled { get; }
        public string? LastError { get; private set; }

        public MbtiTursoSnapshotStore(HttpClient http, IConfiguration config, IHostEnvironment env, ILogger<MbtiTursoSnapshotStore> logger)
        {
            _http = http;
            _logger = logger;
            _http.Timeout = TimeSpan.FromSeconds(30);

            var url = config["Mbti:BackupUrl"] ?? Environment.GetEnvironmentVariable("TURSO_DATABASE_URL") ?? config["Turso:Url"] ?? "";
            _authToken = config["Mbti:BackupToken"] ?? Environment.GetEnvironmentVariable("TURSO_AUTH_TOKEN") ?? config["Turso:Token"] ?? "";
            if (!string.IsNullOrEmpty(url) && url.StartsWith("libsql://", StringComparison.OrdinalIgnoreCase))
                url = "https://" + url.Substring("libsql://".Length);
            _databaseUrl = url.TrimEnd('/');
            _pipelineUrl = _databaseUrl.Length > 0 ? _databaseUrl + "/v2/pipeline" : "";

            var flag = config.GetValue<bool?>("Mbti:EnableCloudBackup");
            var productionDefault = !env.IsDevelopment();
            Enabled = (flag ?? productionDefault) && _databaseUrl.Length > 0 && _authToken.Length > 0;

            if (Enabled)
                _logger.LogInformation("人格星图云快照已启用（Turso 表：MbtiDbSnapshotMeta / MbtiDbSnapshotChunks）");
            else if (flag == true)
                _logger.LogWarning("人格星图云快照已请求启用，但缺少 Turso URL / Token，已跳过");
        }

        /// <summary>启动时在打开 EF 上下文之前调用：若云端有快照，则恢复为本地 SQLite。</summary>
        public async Task<bool> RestoreAsync(string dbPath, CancellationToken ct = default)
        {
            if (!Enabled) return false;
            await Gate.WaitAsync(ct);
            try
            {
                if (!await EnsureSchemaAsync(ct)) return false;
                var chunks = await LoadChunksAsync(ct);
                if (chunks == null || chunks.Count == 0)
                {
                    _logger.LogInformation("人格星图云快照：云端暂无快照，使用本地 / 新建数据库");
                    return false;
                }

                byte[] raw;
                try
                {
                    var b64 = string.Concat(chunks);
                    raw = Convert.FromBase64String(b64);
                }
                catch (Exception ex)
                {
                    LastError = "云快照 base64 解码失败：" + ex.Message;
                    _logger.LogWarning(LastError);
                    return false;
                }

                var dbBytes = Decompress(raw);
                if (dbBytes == null || dbBytes.Length < 100 || !HasSqliteHeader(dbBytes))
                {
                    LastError = "云快照校验失败（压缩或 SQLite 文件头不正确）";
                    _logger.LogWarning(LastError);
                    return false;
                }

                var dir = Path.GetDirectoryName(dbPath);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                var tmp = dbPath + ".restore-" + Guid.NewGuid().ToString("N");
                await File.WriteAllBytesAsync(tmp, dbBytes, ct);
                TryDelete(dbPath + "-wal");
                TryDelete(dbPath + "-shm");
                File.Move(tmp, dbPath, true);
                _logger.LogInformation("人格星图云快照恢复成功：{Bytes} bytes（{Chunks} 个分块）", dbBytes.Length, chunks.Count);
                return true;
            }
            catch (Exception ex)
            {
                LastError = ex.Message;
                _logger.LogWarning("人格星图云快照恢复失败（继续使用本地数据库）：" + ex.Message);
                return false;
            }
            finally
            {
                Gate.Release();
            }
        }

        /// <summary>每次 MBTI 数据库 SaveChanges 之后调用：生成压缩快照并上传。失败只记录日志，不影响答题。</summary>
        public async Task UploadAsync(string dbPath, CancellationToken ct = default)
        {
            if (!Enabled || string.IsNullOrWhiteSpace(dbPath)) return;
            await Gate.WaitAsync(ct);
            try
            {
                if (!File.Exists(dbPath)) return;
                if (!await EnsureSchemaAsync(ct)) return;

                var dbBytes = CaptureDatabase(dbPath);
                if (dbBytes == null || dbBytes.Length < 100) return;
                var packed = Compress(dbBytes);
                var b64 = Convert.ToBase64String(packed);
                var chunks = new List<string>();
                for (int i = 0; i < b64.Length; i += ChunkSize)
                    chunks.Add(b64.Substring(i, Math.Min(ChunkSize, b64.Length - i)));

                var version = Guid.NewGuid().ToString("N");
                for (int i = 0; i < chunks.Count; i++)
                {
                    var ok = await PostSqlAsync(
                        $"INSERT INTO MbtiDbSnapshotChunks (Version, ChunkIndex, Data) VALUES ('{version}', {i}, '{chunks[i]}')", ct);
                    if (!ok)
                    {
                        _logger.LogWarning("人格星图云快照上传中断（chunk {Index}/{Total}）", i + 1, chunks.Count);
                        return;
                    }
                }

                var now = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ");
                var metaOk = await PostSqlAsync(
                    $"INSERT OR REPLACE INTO MbtiDbSnapshotMeta (Id, Version, ChunkCount, ByteCount, UpdatedAt) VALUES (1, '{version}', {chunks.Count}, {dbBytes.Length}, '{now}')", ct);
                if (!metaOk)
                {
                    _logger.LogWarning("人格星图云快照元数据写入失败");
                    return;
                }

                // 清理旧版本分块，避免云表无限增长（失败不影响本次快照）。
                await PostSqlAsync($"DELETE FROM MbtiDbSnapshotChunks WHERE Version <> '{version}'", ct);
                LastError = null;
                _logger.LogInformation("人格星图云快照已上传：{DbBytes} bytes（压缩后 {PackedBytes} bytes，{Chunks} chunks）", dbBytes.Length, packed.Length, chunks.Count);
            }
            catch (Exception ex)
            {
                LastError = ex.Message;
                _logger.LogWarning(ex, "人格星图云快照上传异常（不影响本地答题）：{Message}（dbPath={DbPath}）", ex.Message, dbPath);
            }
            finally
            {
                Gate.Release();
            }
        }

        private async Task<bool> EnsureSchemaAsync(CancellationToken ct)
        {
            if (_schemaReady) return true;
            var ok1 = await PostSqlAsync(
                "CREATE TABLE IF NOT EXISTS MbtiDbSnapshotMeta (Id INTEGER PRIMARY KEY, Version TEXT NOT NULL, ChunkCount INTEGER NOT NULL, ByteCount INTEGER NOT NULL, UpdatedAt TEXT NOT NULL)", ct);
            var ok2 = await PostSqlAsync(
                "CREATE TABLE IF NOT EXISTS MbtiDbSnapshotChunks (Version TEXT NOT NULL, ChunkIndex INTEGER NOT NULL, Data TEXT NOT NULL, PRIMARY KEY (Version, ChunkIndex))", ct);
            if (ok1 && ok2) _schemaReady = true;
            return ok1 && ok2;
        }

        private async Task<List<string>?> LoadChunksAsync(CancellationToken ct)
        {
            var ok = await PostSqlAsync(
                "SELECT c.ChunkIndex, c.Data FROM MbtiDbSnapshotChunks c JOIN MbtiDbSnapshotMeta m ON m.Version = c.Version WHERE m.Id = 1 ORDER BY c.ChunkIndex", ct);
            var body = _lastResponseBody;
            if (!ok || string.IsNullOrEmpty(body)) return null;
            try
            {
                using var doc = JsonDocument.Parse(body);
                var results = doc.RootElement.GetProperty("results");
                if (results.GetArrayLength() == 0) return null;
                var response = results[0].GetProperty("response");
                if (!response.TryGetProperty("result", out var result)) return null;
                if (!result.TryGetProperty("rows", out var rows) || rows.GetArrayLength() == 0) return null;

                var chunks = new List<(int Index, string Data)>();
                foreach (var row in rows.EnumerateArray())
                {
                    if (row.ValueKind != JsonValueKind.Array || row.GetArrayLength() < 2) continue;
                    var index = 0;
                    int.TryParse(CellText(row[0]), out index);
                    chunks.Add((index, CellText(row[1])));
                }
                if (chunks.Count == 0) return null;
                chunks.Sort((a, b) => a.Index.CompareTo(b.Index));
                for (int i = 0; i < chunks.Count; i++)
                    if (chunks[i].Index != i) return null;
                return chunks.Select(c => c.Data).ToList();
            }
            catch (Exception ex)
            {
                LastError = "解析云快照分块失败：" + ex.Message;
                _logger.LogWarning(LastError);
                return null;
            }
        }

        private async Task<bool> PostSqlAsync(string sql, CancellationToken ct)
        {
            string body = "";
            try
            {
                _lastResponseBody = "";
                var payload = JsonSerializer.Serialize(new
                {
                    requests = new[]
                    {
                        new { type = "execute", stmt = new { sql, args = Array.Empty<object>() } }
                    }
                });
                using var req = new HttpRequestMessage(HttpMethod.Post, _pipelineUrl);
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _authToken);
                req.Content = new StringContent(payload, Encoding.UTF8, "application/json");
                using var resp = await _http.SendAsync(req, ct);
                body = await resp.Content.ReadAsStringAsync(ct);
                if (!resp.IsSuccessStatusCode)
                {
                    LastError = $"Turso HTTP {(int)resp.StatusCode}: {Trim(body)}";
                    _logger.LogWarning("人格星图云快照请求失败：" + LastError);
                    return false;
                }
                using var doc = JsonDocument.Parse(body);
                if (!doc.RootElement.TryGetProperty("results", out var results) || results.GetArrayLength() == 0)
                {
                    LastError = "Turso 响应缺少 results";
                    return false;
                }
                var first = results[0];
                if (first.TryGetProperty("type", out var t) && !string.Equals(t.GetString(), "ok", StringComparison.OrdinalIgnoreCase))
                {
                    LastError = "Turso 返回错误：" + Trim(body);
                    _logger.LogWarning("人格星图云快照失败：" + LastError);
                    return false;
                }
                _lastResponseBody = body;
                return true;
            }
            catch (Exception ex)
            {
                LastError = ex.Message;
                _logger.LogWarning("人格星图云快照请求异常：" + ex.Message);
                return false;
            }
        }

        private byte[]? CaptureDatabase(string dbPath)
        {
            // 备份文件放在数据库同目录：App_Data 已确认可写，避免部分容器/服务账号下系统临时目录不可用。
            var fullDbPath = Path.GetFullPath(dbPath);
            var snapDir = Path.GetDirectoryName(fullDbPath) ?? Path.GetTempPath();
            var tmp = Path.Combine(snapDir, ".mbti-snapshot-" + Guid.NewGuid().ToString("N") + ".tmp");
            try
            {
                // Pooling=False：释放后立即关闭文件句柄，否则池化连接会占着临时快照导致 ReadAllBytes 失败。
                using (var source = new SqliteConnection($"Data Source={fullDbPath};Pooling=False"))
                {
                    source.Open();
                    using (var dest = new SqliteConnection($"Data Source={tmp};Mode=ReadWriteCreate;Pooling=False"))
                    {
                        dest.Open();
                        source.BackupDatabase(dest);
                    }
                    // 若存在未提交的 WAL，BackupDatabase 会读取到一致快照；这里显式关闭连接。
                }
                return File.ReadAllBytes(tmp);
            }
            finally
            {
                TryDelete(tmp);
            }
        }

        private static byte[] Compress(byte[] dbBytes)
        {
            using var ms = new MemoryStream();
            var header = Encoding.ASCII.GetBytes(SnapshotMagic);
            ms.Write(header, 0, header.Length);
            using (var gz = new GZipStream(ms, CompressionLevel.Optimal, leaveOpen: true))
                gz.Write(dbBytes, 0, dbBytes.Length);
            return ms.ToArray();
        }

        private static byte[]? Decompress(byte[] packed)
        {
            var header = Encoding.ASCII.GetBytes(SnapshotMagic);
            if (packed.Length < header.Length + 10) return null;
            for (int i = 0; i < header.Length; i++)
                if (packed[i] != header[i]) return null;
            try
            {
                using var ms = new MemoryStream(packed, header.Length, packed.Length - header.Length);
                using var gz = new GZipStream(ms, CompressionMode.Decompress);
                using var outMs = new MemoryStream();
                gz.CopyTo(outMs);
                return outMs.ToArray();
            }
            catch { return null; }
        }

        private static bool HasSqliteHeader(byte[] bytes)
        {
            var sig = Encoding.ASCII.GetBytes("SQLite format 3\0");
            if (bytes.Length < sig.Length) return false;
            for (int i = 0; i < sig.Length; i++) if (bytes[i] != sig[i]) return false;
            return true;
        }

        private static string CellText(JsonElement cell)
        {
            try
            {
                if (cell.ValueKind == JsonValueKind.Object && cell.TryGetProperty("value", out var v))
                {
                    if (v.ValueKind == JsonValueKind.Null) return "";
                    return v.ValueKind == JsonValueKind.String ? (v.GetString() ?? "") : v.GetRawText();
                }
                return cell.ValueKind == JsonValueKind.String ? (cell.GetString() ?? "") : cell.GetRawText();
            }
            catch { return ""; }
        }

        private static string Trim(string s) => s.Length <= 180 ? s : s.Substring(0, 180) + "…";

        private static void TryDelete(string path)
        {
            try { if (File.Exists(path)) File.Delete(path); } catch { }
        }
    }
}
