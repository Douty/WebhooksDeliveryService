
using System.ComponentModel;
using Microsoft.EntityFrameworkCore;
using Webhook.Api.Infrastructure;

public class DeliveryWorker(IServiceScopeFactory scopeFactory, ILogger<DeliveryWorker> logger) : BackgroundService
{
    private const int BatchSize = 20;
    private static readonly TimeSpan IdleDelay = TimeSpan.FromSeconds(2);
     protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            var processed = 0;
            try
            {
                processed = await ProcessBatchAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Delivery batch failed");
            }

            if (processed < BatchSize)
            {
                await Task.Delay(IdleDelay, stoppingToken);
            }
        }
    }
    private async Task<int> ProcessBatchAsync(CancellationToken ct)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<WebhooksDbContext>();
        var sender = scope.ServiceProvider.GetRequiredService<DeliverySender>();

        var now = DateTimeOffset.UtcNow;
        var due = await db.Deliveries
            .Include(d => d.Event)
            .Include(d => d.Subscription)
            .Where(d => d.Status == DeliveryStatus.Pending && d.NextAttemptAt <= now && d.Subscription.IsActive)
            .OrderBy(d => d.NextAttemptAt)
            .Take(BatchSize)
            .ToListAsync(ct);

        foreach (var delivery in due)
        {
            await sender.SendAsync(delivery, ct);
            await db.SaveChangesAsync(ct);
        }

        return due.Count;
    }
}
