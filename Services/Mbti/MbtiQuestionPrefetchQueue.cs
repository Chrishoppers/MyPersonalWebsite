using System.Collections.Concurrent;
using System.Threading.Channels;

namespace MyPersonalWebsite.Services.Mbti
{
    /// <summary>
    /// AI 出题预加载队列。用户阅读当前题目时，后台用独立 scope 并发生成接下来的 2–3 道核心题，
    /// 把等待模型的时间藏进阅读时间里。队列只是“加速器”：任何失败都会静默回退到同步出题，
    /// 绝不影响答题、计分与报告。
    /// </summary>
    public sealed class MbtiQuestionPrefetchQueue : BackgroundService
    {
        private readonly IServiceScopeFactory _scopes;
        private readonly ILogger<MbtiQuestionPrefetchQueue> _logger;
        private readonly Channel<string> _channel = Channel.CreateBounded<string>(new BoundedChannelOptions(128)
        {
            SingleReader = true,
            SingleWriter = false,
            FullMode = BoundedChannelFullMode.DropOldest
        });
        private readonly ConcurrentDictionary<string, byte> _queued = new(StringComparer.Ordinal);

        public MbtiQuestionPrefetchQueue(IServiceScopeFactory scopes, ILogger<MbtiQuestionPrefetchQueue> logger)
        {
            _scopes = scopes;
            _logger = logger;
        }

        /// <summary>幂等入队：同一场测评同时只跑一个预加载任务；重复触发会被合并。</summary>
        public void Enqueue(string publicId)
        {
            if (string.IsNullOrWhiteSpace(publicId)) return;
            if (!_queued.TryAdd(publicId, 0)) return;
            if (!_channel.Writer.TryWrite(publicId)) _queued.TryRemove(publicId, out _);
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            try
            {
                await foreach (var publicId in _channel.Reader.ReadAllAsync(stoppingToken))
                {
                    try
                    {
                        using var scope = _scopes.CreateScope();
                        var service = scope.ServiceProvider.GetRequiredService<MbtiService>();
                        await service.RunAiPrefetchAsync(publicId, stoppingToken);
                    }
                    catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                    {
                        break;
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "AI 题目预加载任务失败（已回退同步出题） {PublicId}", publicId);
                    }
                    finally
                    {
                        _queued.TryRemove(publicId, out _);
                    }
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                // 正常关停。
            }
        }
    }
}
