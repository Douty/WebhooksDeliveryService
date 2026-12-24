using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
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
    public async Task DueDelivery_IsMarkedFailed_WhenSubscriberRejectsIt()
    {
        Factory.Receiver.ResponseStatus = HttpStatusCode.BadRequest;
        var seeded = await SeedDeliveryAsync(await SeedEventAsync(), await SeedSubscriptionAsync());

        var delivery = await RunUntilAttemptedAsync(seeded.Id);

        Assert.Equal(DeliveryStatus.Failed, delivery.Status);
        Assert.Equal(400, delivery.LastStatusCode);
        Assert.Equal(1, delivery.AttemptCount);
    }

    [Fact]
    public async Task TemporaryFailure_IsRetriedLaterAndSucceeds()
    {
        Factory.Receiver.ResponseStatus = HttpStatusCode.ServiceUnavailable;
        var seeded = await SeedDeliveryAsync(await SeedEventAsync(), await SeedSubscriptionAsync());

        await RunWorkerUntilAsync(async () => (await FindDeliveryAsync(seeded.Id))!.AttemptCount > 0);

        var waiting = await FindDeliveryAsync(seeded.Id);
        Assert.Equal(DeliveryStatus.Pending, waiting!.Status);
        Assert.Equal(1, waiting.AttemptCount);
        Assert.Equal(503, waiting.LastStatusCode);
        Assert.True(waiting.NextAttemptAt > waiting.LastAttemptAt);

        Factory.Receiver.ResponseStatus = HttpStatusCode.OK;
        await WithDbAsync(db => db.Deliveries.Where(d => d.Id == seeded.Id)
            .ExecuteUpdateAsync(set => set.SetProperty(d => d.NextAttemptAt, DateTimeOffset.UtcNow), Ct));
        var delivery = await RunUntilAttemptedAsync(seeded.Id);

        Assert.Equal(DeliveryStatus.Succeeded, delivery.Status);
        Assert.Equal(2, delivery.AttemptCount);
        Assert.Equal(200, delivery.LastStatusCode);
        Assert.Equal(2, Factory.Receiver.Received.Count);
        Assert.All(Factory.Receiver.Received, request => Assert.Equal(seeded.Id.ToString(), request.Headers["webhook-id"]));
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

    [Fact]
    public async Task WebhookDeletedWhileSending_DoesNotCauseOtherDeliveriesToBeResent()
    {
        var evt = await SeedEventAsync();
        var removed = await SeedSubscriptionAsync(url: "https://subscriber.test/removed");
        var kept = await SeedSubscriptionAsync(url: "https://subscriber.test/kept");
        var removedDelivery = await SeedDeliveryAsync(evt, removed);
        var keptDelivery = await SeedDeliveryAsync(evt, kept);
        Factory.Receiver.BeforeResponse = async (request, _) =>
        {
            if (request.RequestUri == new Uri(removed.Url))
            {
                await WithDbAsync(db => db.Subscriptions.Where(s => s.Id == removed.Id).ExecuteDeleteAsync(Ct));
            }
        };

        var delivery = await RunUntilAttemptedAsync(keptDelivery.Id);

        Assert.Equal(DeliveryStatus.Succeeded, delivery.Status);
        Assert.Null(await FindDeliveryAsync(removedDelivery.Id));
        Assert.Equal(2, Factory.Receiver.Received.Count);
    }

    [Fact]
    public async Task Shutdown_SavesFinishedDeliveriesAndLeavesTheRestPending()
    {
        var evt = await SeedEventAsync();
        var slow = await SeedSubscriptionAsync(url: "https://subscriber.test/slow");
        var fast = await SeedSubscriptionAsync(url: "https://subscriber.test/fast");
        var slowDelivery = await SeedDeliveryAsync(evt, slow);
        var fastDelivery = await SeedDeliveryAsync(evt, fast);
        Factory.Receiver.BeforeResponse = (request, ct) =>
            request.RequestUri == new Uri(slow.Url) ? Task.Delay(System.Threading.Timeout.Infinite, ct) : Task.CompletedTask;

        await RunWorkerUntilAsync(async () =>
        {
            if (Factory.Receiver.Received.Count < 2) return false;
            await Task.Delay(250, Ct);
            return true;
        });

        var finished = await FindDeliveryAsync(fastDelivery.Id);
        Assert.Equal(DeliveryStatus.Succeeded, finished!.Status);
        Assert.Equal(1, finished.AttemptCount);
        var interrupted = await FindDeliveryAsync(slowDelivery.Id);
        Assert.Equal(DeliveryStatus.Pending, interrupted!.Status);
        Assert.Equal(0, interrupted.AttemptCount);
    }
}
