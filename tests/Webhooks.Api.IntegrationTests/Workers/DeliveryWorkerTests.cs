using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Webhooks.Api.IntegrationTests.Infrastructure;

namespace Webhooks.Api.IntegrationTests.Workers;

[Collection(ApiCollection.Name)]
public class DeliveryWorkerTests(WebhooksApiFactory factory) : IntegrationTestBase(factory)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(15);

    private async Task RunWorkerUntilAsync(Func<Task<bool>> done)
    {
        using var worker = ActivatorUtilities.CreateInstance<DeliveryWorker>(Factory.Services);
        await worker.StartAsync(Ct);
        try
        {
            var deadline = DateTime.UtcNow + Timeout;
            while (!await done())
            {
                Assert.True(DateTime.UtcNow < deadline, "Worker did not finish in time.");
                await Task.Delay(100, Ct);
            }
        }
        finally
        {
            await worker.StopAsync(CancellationToken.None);
        }
    }

    private async Task<Delivery> RunUntilAttemptedAsync(Guid deliveryId)
    {
        Delivery? delivery = null;
        await RunWorkerUntilAsync(async () =>
        {
            delivery = await FindDeliveryAsync(deliveryId);
            return delivery is { Status: not DeliveryStatus.Pending };
        });
        return delivery!;
    }

    [Fact]
    public async Task DueDelivery_IsSignedSentAndMarkedSucceeded()
    {
        var subscription = await SeedSubscriptionAsync(url: "https://subscriber.test/orders");
        var evt = await SeedEventAsync("order.created", """{"orderId":42}""");
        var seeded = await SeedDeliveryAsync(evt, subscription);

        var delivery = await RunUntilAttemptedAsync(seeded.Id);

        Assert.Equal(DeliveryStatus.Succeeded, delivery.Status);
        Assert.Equal(200, delivery.LastStatusCode);
        Assert.Equal(1, delivery.AttemptCount);
        Assert.NotNull(delivery.LastAttemptAt);

        var received = Assert.Single(Factory.Receiver.Received);
        Assert.Equal(new Uri("https://subscriber.test/orders"), received.Url);
        Assert.Equal(seeded.Id.ToString(), received.Headers["webhook-id"]);

        var timestamp = received.Headers["webhook-timestamp"];
        var expected = HMACSHA256.HashData(
            Convert.FromHexString(subscription.Secret),
            Encoding.UTF8.GetBytes($"{seeded.Id}.{timestamp}.{received.Body}"));
        Assert.Equal("v1," + Convert.ToBase64String(expected), received.Headers["webhook-signature"]);

        using var body = JsonDocument.Parse(received.Body);
        Assert.Equal("order.created", body.RootElement.GetProperty("type").GetString());
        Assert.Equal(42, body.RootElement.GetProperty("data").GetProperty("orderId").GetInt32());
    }

    [Fact]
    public async Task DueDelivery_IsMarkedFailed_WhenSubscriberReturnsError()
    {
        Factory.Receiver.ResponseStatus = HttpStatusCode.ServiceUnavailable;
        var seeded = await SeedDeliveryAsync(await SeedEventAsync(), await SeedSubscriptionAsync());

        var delivery = await RunUntilAttemptedAsync(seeded.Id);

        Assert.Equal(DeliveryStatus.Failed, delivery.Status);
        Assert.Equal(503, delivery.LastStatusCode);
        Assert.Equal(1, delivery.AttemptCount);
    }

    [Fact]
    public async Task FutureDelivery_IsNotSentYet()
    {
        var subscription = await SeedSubscriptionAsync();
        var evt = await SeedEventAsync();
        var due = await SeedDeliveryAsync(evt, subscription);
        var future = await SeedDeliveryAsync(evt, subscription, nextAttemptAt: DateTimeOffset.UtcNow.AddHours(1));

        await RunUntilAttemptedAsync(due.Id);

        var stillPending = await FindDeliveryAsync(future.Id);
        Assert.Equal(DeliveryStatus.Pending, stillPending!.Status);
        Assert.Equal(0, stillPending.AttemptCount);
        Assert.Equal(due.Id.ToString(), Assert.Single(Factory.Receiver.Received).Headers["webhook-id"]);
    }

    [Fact]
    public async Task DeliveryForInactiveSubscription_IsNotSent()
    {
        var evt = await SeedEventAsync();
        var inactive = await SeedDeliveryAsync(evt, await SeedSubscriptionAsync(isActive: false, url: "https://subscriber.test/inactive"));
        var active = await SeedDeliveryAsync(evt, await SeedSubscriptionAsync(url: "https://subscriber.test/active"));

        await RunUntilAttemptedAsync(active.Id);

        var stillPending = await FindDeliveryAsync(inactive.Id);
        Assert.Equal(DeliveryStatus.Pending, stillPending!.Status);
        Assert.Equal(0, stillPending.AttemptCount);
        Assert.Null(stillPending.LastAttemptAt);
        Assert.Equal(new Uri("https://subscriber.test/active"), Assert.Single(Factory.Receiver.Received).Url);
    }

    [Fact]
    public async Task AlreadyAttemptedDeliveries_AreNotResent()
    {
        var subscription = await SeedSubscriptionAsync();
        var evt = await SeedEventAsync();
        await SeedDeliveryAsync(evt, subscription, DeliveryStatus.Succeeded);
        await SeedDeliveryAsync(evt, subscription, DeliveryStatus.Failed);
        var pending = await SeedDeliveryAsync(evt, subscription);

        await RunUntilAttemptedAsync(pending.Id);

        Assert.Equal(pending.Id.ToString(), Assert.Single(Factory.Receiver.Received).Headers["webhook-id"]);
    }

    [Fact]
    public async Task DueDelivery_SavesTheRequestAndResponseBodies()
    {
        Factory.Receiver.ResponseBody = """{"received":true}""";
        var seeded = await SeedDeliveryAsync(await SeedEventAsync(), await SeedSubscriptionAsync());

        var delivery = await RunUntilAttemptedAsync(seeded.Id);

        Assert.Equal(Assert.Single(Factory.Receiver.Received).Body, delivery.LastRequestBody);
        Assert.Equal("""{"received":true}""", delivery.LastResponseBody);
    }
}
