using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Webhook.Api.Infrastructure;

namespace Webhooks.Api.IntegrationTests.Infrastructure;

public abstract class IntegrationTestBase(WebhooksApiFactory factory) : IAsyncLifetime
{
    protected WebhooksApiFactory Factory { get; } = factory;

    protected HttpClient Client { get; } = factory.CreateClient();

    protected static CancellationToken Ct => TestContext.Current.CancellationToken;

    public virtual async ValueTask InitializeAsync() => await Factory.ResetDatabaseAsync();

    public virtual ValueTask DisposeAsync()
    {
        Client.Dispose();
        return ValueTask.CompletedTask;
    }

    protected Task<HttpResponseMessage> PostJsonAsync(string url, object body) =>
        Client.PostAsJsonAsync(url, body, TestJson.Options, Ct);

    protected Task<HttpResponseMessage> PatchJsonAsync(string url, object body) =>
        Client.PatchAsJsonAsync(url, body, TestJson.Options, Ct);

    protected Task<HttpResponseMessage> PostRawJsonAsync(string url, string json) =>
        Client.PostAsync(url, new StringContent(json, System.Text.Encoding.UTF8, "application/json"), Ct);

    protected async Task<T> WithDbAsync<T>(Func<WebhooksDbContext, Task<T>> action)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<WebhooksDbContext>();
        return await action(db);
    }

    protected async Task<Subscription> SeedSubscriptionAsync(
        string[]? eventTypes = null,
        bool isActive = true,
        string url = "https://subscriber.test/hooks")
    {
        var subscription = new Subscription
        {
            Url = url,
            Secret = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)),
            EventTypes = eventTypes ?? ["order.created"],
            IsActive = isActive,
        };
        return await WithDbAsync(async db =>
        {
            db.Subscriptions.Add(subscription);
            await db.SaveChangesAsync(Ct);
            return subscription;
        });
    }

    protected async Task<List<Subscription>> SeedSubscriptionsAsync(int count)
    {
        var subscriptions = Enumerable.Range(0, count)
            .Select(i => new Subscription
            {
                Url = $"https://subscriber.test/hooks/{i}",
                Secret = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)),
                EventTypes = ["order.created"],
            })
            .ToList();
        return await WithDbAsync(async db =>
        {
            db.Subscriptions.AddRange(subscriptions);
            await db.SaveChangesAsync(Ct);
            return subscriptions;
        });
    }

    protected async Task<Event> SeedEventAsync(string type = "order.created", string payload = "{\"orderId\":1}")
    {
        var evt = new Event { Type = type, Payload = payload };
        return await WithDbAsync(async db =>
        {
            db.Events.Add(evt);
            await db.SaveChangesAsync(Ct);
            return evt;
        });
    }

    protected async Task<Delivery> SeedDeliveryAsync(
        Event evt,
        Subscription subscription,
        DeliveryStatus status = DeliveryStatus.Pending,
        DateTimeOffset? nextAttemptAt = null)
    {
        var delivery = new Delivery
        {
            EventId = evt.Id,
            SubscriptionId = subscription.Id,
            Status = status,
            NextAttemptAt = nextAttemptAt ?? DateTimeOffset.UtcNow,
        };
        return await WithDbAsync(async db =>
        {
            db.Deliveries.Add(delivery);
            await db.SaveChangesAsync(Ct);
            return delivery;
        });
    }

    protected Task<Delivery?> FindDeliveryAsync(Guid id) =>
        WithDbAsync(db => db.Deliveries.AsNoTracking().SingleOrDefaultAsync(d => d.Id == id, Ct));
}
