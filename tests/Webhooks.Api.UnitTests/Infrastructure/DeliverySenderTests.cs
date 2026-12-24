using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Webhook.Api.Infrastructure;
using Webhooks.Api.UnitTests.TestDoubles;

namespace Webhooks.Api.UnitTests.Infrastructure;

public class DeliverySenderTests
{
    private const string SubscriberUrl = "https://subscriber.example/hooks";

    private static readonly string Secret = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

    private static Delivery CreateDelivery()
    {
        var evt = new Event
        {
            Type = "order.created",
            Payload = "{\"orderId\":123,\"items\":[\"a\",\"b\"]}",
            CreatedAt = new DateTimeOffset(2026, 12, 1, 10, 30, 0, TimeSpan.Zero),
        };
        var subscription = new Subscription
        {
            Url = SubscriberUrl,
            Secret = Secret,
            EventTypes = ["order.created"],
        };
        return new Delivery
        {
            EventId = evt.Id,
            SubscriptionId = subscription.Id,
            Event = evt,
            Subscription = subscription,
        };
    }

    private static async Task<(Delivery Delivery, StubHttpMessageHandler Handler, StubHttpClientFactory Factory)> SendAsync(
        StubHttpMessageHandler handler)
    {
        var factory = new StubHttpClientFactory(handler);
        var delivery = CreateDelivery();
        await new DeliverySender(factory).SendAsync(delivery, TestContext.Current.CancellationToken);
        return (delivery, handler, factory);
    }

    [Fact]
    public async Task SendAsync_PostsToSubscriptionUrl_UsingWebhooksClient()
    {
        var (_, handler, factory) = await SendAsync(StubHttpMessageHandler.Returning(HttpStatusCode.OK));

        Assert.Equal(["webhooks"], factory.RequestedNames);
        var request = Assert.Single(handler.Requests);
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal(new Uri(SubscriberUrl), request.Uri);
        Assert.StartsWith("application/json", request.ContentType);
    }

    [Fact]
    public async Task SendAsync_SendsEnvelopeWithTypeTimestampAndData()
    {
        var (delivery, handler, _) = await SendAsync(StubHttpMessageHandler.Returning(HttpStatusCode.OK));

        using var body = JsonDocument.Parse(Assert.Single(handler.Requests).Body);
        var root = body.RootElement;
        Assert.Equal("order.created", root.GetProperty("type").GetString());
        Assert.Equal(delivery.Event.CreatedAt, root.GetProperty("timestamp").GetDateTimeOffset());
        Assert.Equal(123, root.GetProperty("data").GetProperty("orderId").GetInt32());
        Assert.Equal(2, root.GetProperty("data").GetProperty("items").GetArrayLength());
    }

    [Fact]
    public async Task SendAsync_SendsVerifiableSignatureHeaders()
    {
        var before = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var (delivery, handler, _) = await SendAsync(StubHttpMessageHandler.Returning(HttpStatusCode.OK));
        var after = DateTimeOffset.UtcNow.ToUnixTimeSeconds();

        var request = Assert.Single(handler.Requests);
        Assert.Equal(delivery.Id.ToString(), request.Headers["webhook-id"]);

        var timestamp = long.Parse(request.Headers["webhook-timestamp"]);
        Assert.InRange(timestamp, before, after);

        var expected = HMACSHA256.HashData(
            Convert.FromHexString(Secret),
            Encoding.UTF8.GetBytes($"{delivery.Id}.{timestamp}.{request.Body}"));
        Assert.Equal("v1," + Convert.ToBase64String(expected), request.Headers["webhook-signature"]);
    }

    [Theory]
    [InlineData(HttpStatusCode.OK)]
    [InlineData(HttpStatusCode.Created)]
    [InlineData(HttpStatusCode.Accepted)]
    [InlineData(HttpStatusCode.NoContent)]
    public async Task SendAsync_MarksSucceeded_OnSuccessStatus(HttpStatusCode status)
    {
        var before = DateTimeOffset.UtcNow;
        var (delivery, _, _) = await SendAsync(StubHttpMessageHandler.Returning(status));

        Assert.Equal(DeliveryStatus.Succeeded, delivery.Status);
        Assert.Equal((int)status, delivery.LastStatusCode);
        Assert.Null(delivery.LastError);
        Assert.Equal(1, delivery.AttemptCount);
        Assert.NotNull(delivery.LastAttemptAt);
        Assert.True(delivery.LastAttemptAt >= before);
    }

    [Theory]
    [InlineData(HttpStatusCode.MovedPermanently)]
    [InlineData(HttpStatusCode.BadRequest)]
    [InlineData(HttpStatusCode.NotFound)]
    public async Task SendAsync_MarksFailed_OnPermanentErrorStatus(HttpStatusCode status)
    {
        var (delivery, _, _) = await SendAsync(StubHttpMessageHandler.Returning(status));

        Assert.Equal(DeliveryStatus.Failed, delivery.Status);
        Assert.Equal((int)status, delivery.LastStatusCode);
        Assert.Null(delivery.LastError);
        Assert.Equal(1, delivery.AttemptCount);
        Assert.NotNull(delivery.LastAttemptAt);
    }

    [Theory]
    [InlineData(HttpStatusCode.TooManyRequests)]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.ServiceUnavailable)]
    public async Task SendAsync_SchedulesRetry_OnTemporaryErrorStatus(HttpStatusCode status)
    {
        var (delivery, _, _) = await SendAsync(StubHttpMessageHandler.Returning(status));

        Assert.Equal(DeliveryStatus.Pending, delivery.Status);
        Assert.Equal((int)status, delivery.LastStatusCode);
        Assert.Equal(1, delivery.AttemptCount);
        Assert.True(delivery.NextAttemptAt > delivery.LastAttemptAt);
    }

    [Fact]
    public async Task SendAsync_MarksFailed_WhenTheLastAttemptFails()
    {
        var handler = StubHttpMessageHandler.Returning(HttpStatusCode.ServiceUnavailable);
        var delivery = CreateDelivery();
        delivery.AttemptCount = RetryPolicy.MaxAttempts - 1;

        await new DeliverySender(new StubHttpClientFactory(handler)).SendAsync(delivery, TestContext.Current.CancellationToken);

        Assert.Equal(DeliveryStatus.Failed, delivery.Status);
        Assert.Equal(RetryPolicy.MaxAttempts, delivery.AttemptCount);
    }

    [Fact]
    public async Task SendAsync_SchedulesRetry_WhenConnectionFails()
    {
        var (delivery, _, _) = await SendAsync(StubHttpMessageHandler.Throwing(new HttpRequestException("refused")));

        Assert.Equal(DeliveryStatus.Pending, delivery.Status);
        Assert.Null(delivery.LastStatusCode);
        Assert.Equal("Connection failed", delivery.LastError);
        Assert.Equal(1, delivery.AttemptCount);
        Assert.NotNull(delivery.LastAttemptAt);
    }

    [Fact]
    public async Task SendAsync_SchedulesRetry_WhenRequestTimesOut()
    {
        var (delivery, _, _) = await SendAsync(StubHttpMessageHandler.Throwing(new TaskCanceledException("timeout")));

        Assert.Equal(DeliveryStatus.Pending, delivery.Status);
        Assert.Null(delivery.LastStatusCode);
        Assert.Equal("Request timed out", delivery.LastError);
        Assert.Equal(1, delivery.AttemptCount);
    }

    [Fact]
    public async Task SendAsync_ClearsPreviousError_OnSuccess()
    {
        var handler = StubHttpMessageHandler.Returning(HttpStatusCode.OK);
        var delivery = CreateDelivery();
        delivery.AttemptCount = 2;
        delivery.LastError = "Connection failed";

        await new DeliverySender(new StubHttpClientFactory(handler)).SendAsync(delivery, TestContext.Current.CancellationToken);

        Assert.Null(delivery.LastError);
        Assert.Equal(3, delivery.AttemptCount);
    }

    [Fact]
    public async Task SendAsync_Propagates_WhenCallerCancels()
    {
        using var cts = new CancellationTokenSource();
        var handler = new StubHttpMessageHandler((_, ct) =>
        {
            cts.Cancel();
            return Task.FromException<HttpResponseMessage>(new TaskCanceledException(null, null, ct));
        });
        var delivery = CreateDelivery();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(
            () => new DeliverySender(new StubHttpClientFactory(handler)).SendAsync(delivery, cts.Token));

        Assert.Equal(DeliveryStatus.Pending, delivery.Status);
        Assert.Equal(0, delivery.AttemptCount);
        Assert.Null(delivery.LastAttemptAt);
    }

    private static StubHttpMessageHandler RespondingWith(HttpStatusCode status, string body) =>
        new((_, _) => Task.FromResult(new HttpResponseMessage(status)
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json"),
        }));

    [Fact]
    public async Task SendAsync_SavesTheSentBodyAndTheResponseBody()
    {
        var (delivery, handler, _) = await SendAsync(RespondingWith(HttpStatusCode.OK, "{\"ok\":true}"));

        Assert.Equal(Assert.Single(handler.Requests).Body, delivery.LastRequestBody);
        Assert.Equal("{\"ok\":true}", delivery.LastResponseBody);
    }

    [Fact]
    public async Task SendAsync_SavesTheSentHeadersAndTheDuration()
    {
        var (delivery, handler, _) = await SendAsync(StubHttpMessageHandler.Returning(HttpStatusCode.OK));

        var sent = Assert.Single(handler.Requests).Headers;
        Assert.Equal(
            [
                $"webhook-id: {sent["webhook-id"]}",
                $"webhook-timestamp: {sent["webhook-timestamp"]}",
                $"webhook-signature: {sent["webhook-signature"]}",
            ],
            delivery.LastRequestHeaders!.Split('\n'));
        Assert.True(delivery.LastDurationMs >= 0);
    }

    [Fact]
    public async Task SendAsync_KeepsOnlyTheStartOfLargeResponseBodies()
    {
        var (delivery, _, _) = await SendAsync(
            RespondingWith(HttpStatusCode.OK, new string('x', DeliverySender.MaxResponseBodyBytes * 3)));

        Assert.Equal(DeliverySender.MaxResponseBodyBytes, delivery.LastResponseBody!.Length);
        Assert.Equal(DeliveryStatus.Succeeded, delivery.Status);
    }

    [Fact]
    public async Task SendAsync_RemovesNulCharactersFromResponseBody()
    {
        var (delivery, _, _) = await SendAsync(RespondingWith(HttpStatusCode.OK, "before\0after"));

        Assert.Equal("beforeafter", delivery.LastResponseBody);
        Assert.Equal(DeliveryStatus.Succeeded, delivery.Status);
    }

    [Fact]
    public async Task SendAsync_RecordsTheResult_WhenCancelledAfterTheResponseArrives()
    {
        using var shutdown = new CancellationTokenSource();
        var handler = new StubHttpMessageHandler((_, _) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new CancellingStream(shutdown)) }));
        var delivery = CreateDelivery();

        await new DeliverySender(new StubHttpClientFactory(handler)).SendAsync(delivery, shutdown.Token);

        Assert.Equal(DeliveryStatus.Succeeded, delivery.Status);
        Assert.Equal(1, delivery.AttemptCount);
        Assert.NotNull(delivery.LastAttemptAt);
    }

    private sealed class CancellingStream(CancellationTokenSource source) : MemoryStream
    {
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            source.Cancel();
            return ValueTask.FromCanceled<int>(source.Token);
        }
    }

    [Fact]
    public async Task SendAsync_SavesNoResponseBody_WhenConnectionFails()
    {
        var (delivery, _, _) = await SendAsync(StubHttpMessageHandler.Throwing(new HttpRequestException("refused")));

        Assert.NotNull(delivery.LastRequestBody);
        Assert.Null(delivery.LastResponseBody);
        Assert.Null(delivery.LastDurationMs);
    }
}
