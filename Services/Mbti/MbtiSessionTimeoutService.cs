namespace MyPersonalWebsite.Services.Mbti
{
    /// <summary>
    /// 后台定时扫描：每 30 秒撤回所有超过 1 小时仍未完成的进行中测评。
    /// 即使不依赖这个任务，登录、开新测评、读写会话和进入管理后台时也会同步 fallback 扫描。
    /// </summary>
    public sealed class MbtiSessionTimeoutService : BackgroundService
    {
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<MbtiSessionTimeoutService> _logger;
        private static readonly TimeSpan ScanInterval = TimeSpan.FromSeconds(30);

        public MbtiSessionTimeoutService(IServiceScopeFactory scopeFactory, ILogger<MbtiSessionTimeoutService> logger)
        {
            _scopeFactory = scopeFactory;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            await Task.Delay(TimeSpan.FromSeconds(4), stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    using var scope = _scopeFactory.CreateScope();
                    var mbti = scope.ServiceProvider.GetRequiredService<MbtiService>();
                    var count = await mbti.WithdrawExpiredSessionsAsync();
                    if (count > 0)
                        _logger.LogInformation("人格测评超时撤回扫描完成：本次自动撤回 {Count} 场。", count);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "人格测评超时撤回扫描失败，将在下一轮重试。");
                }

                try
                {
                    await Task.Delay(ScanInterval, stoppingToken);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
            }
        }
    }
}
