using System.Collections.Concurrent;

namespace MyPersonalWebsite.Services
{
    /// <summary>
    /// 同一用户的拍题请求串行执行：从“检查剩余次数”到“处理完成并写入扣次记录”之间不会被并发请求穿透。
    /// 进程内锁适用于当前单实例部署；多实例部署需将配额扣减改为数据库原子事务/计数表。
    /// </summary>
    public sealed class SolverQuotaGate
    {
        private readonly ConcurrentDictionary<int, SemaphoreSlim> _gates = new();

        public async Task<Lease> AcquireAsync(int userId, CancellationToken cancellationToken)
        {
            var semaphore = _gates.GetOrAdd(userId, _ => new SemaphoreSlim(1, 1));
            await semaphore.WaitAsync(cancellationToken);
            return new Lease(semaphore);
        }

        public sealed class Lease : IDisposable
        {
            private SemaphoreSlim? _semaphore;

            internal Lease(SemaphoreSlim semaphore) => _semaphore = semaphore;

            public void Dispose()
            {
                var semaphore = Interlocked.Exchange(ref _semaphore, null);
                semaphore?.Release();
            }
        }
    }
}
