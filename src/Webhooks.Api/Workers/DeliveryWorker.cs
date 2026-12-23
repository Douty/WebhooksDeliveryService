
using System.ComponentModel;
using Microsoft.EntityFrameworkCore;
using Webhook.Api.Infrastructure;

public class DeliveryWorker(IServiceScopeFactory scopeFactory, ILogger<DeliveryWorker> logger) : BackgroundService
{
    private const int BatchSize = 20;
    private static readonly TimeSpan IdleDelay = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan ShutdownSaveTimeout = TimeSpan.FromSeconds(5);
     protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            var processed = 0;
            try
            {
                processed = await ProcessBatchAsync(ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Delivery batch failed");
            }

            if (processed < BatchSize)
            {
                await Task.Delay(IdleDelay, ct);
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
            .Where(d => d.Status == DeliveryStatus.Pending && now >= d.NextAttemptAt && d.Subscription.IsActive)
            .OrderBy(d => d.NextAttemptAt)
            .Take(BatchSize)
            .ToListAsync(ct);
        
        var sends = due.Select(delivery => SendOneAsync(sender, delivery, ct));
        await Task.WhenAll(sends);

        await SaveResultsAsync(db, ct);
        return due.Count;
    }

    private static async Task SaveResultsAsync(WebhooksDbContext db, CancellationToken ct)
    {
        using var saveTimeout = new CancellationTokenSource();
        await using var registration = ct.Register(() => saveTimeout.CancelAfter(ShutdownSaveTimeout));

        while (true)
        {
            try
            {
                await db.SaveChangesAsync(saveTimeout.Token);
                return;
            }
            catch (DbUpdateConcurrencyException ex) when (ex.Entries.Count > 0)
            {
                foreach (var entry in ex.Entries)
                {
                    entry.State = EntityState.Detached;
                }
            }
        }
    }

    private async Task SendOneAsync(DeliverySender sender, Delivery delivery, CancellationToken ct)
    {
        try
        {
            await sender.SendAsync(delivery, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Delivery {DeliveryId} failed unexpectedly", delivery.Id);
            delivery.Status = DeliveryStatus.Failed;
            delivery.LastStatusCode = null;
            delivery.LastError = "Unexpected error";
            delivery.AttemptCount++;
            delivery.LastAttemptAt = DateTimeOffset.UtcNow;
        }
    }
}
