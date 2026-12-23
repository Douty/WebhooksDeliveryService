using System.Net;
using Microsoft.EntityFrameworkCore;
using Webhook.Api.DTOs;
using Webhooks.Api.IntegrationTests.Infrastructure;

namespace Webhooks.Api.IntegrationTests.Endpoints;

[Collection(ApiCollection.Name)]
public class DeliveryEndpointsTests(WebhooksApiFactory factory) : IntegrationTestBase(factory)
{
    [Fact]
    public async Task Get_ReturnsDelivery_WithEventType()
    {
        var subscription = await SeedSubscriptionAsync(["invoice.paid"]);
        var evt = await SeedEventAsync("invoice.paid");
        var delivery = await SeedDeliveryAsync(evt, subscription);
        var lastAttemptAt = DateTimeOffset.UtcNow.AddMinutes(-1);
        await WithDbAsync(db => db.Deliveries.Where(d => d.Id == delivery.Id).ExecuteUpdateAsync(u => u
            .SetProperty(d => d.Status, DeliveryStatus.Failed)
            .SetProperty(d => d.AttemptCount, 1)
            .SetProperty(d => d.LastAttemptAt, lastAttemptAt)
            .SetProperty(d => d.LastStatusCode, 503), Ct));

        var response = await Client.GetAsync($"/deliveries/{delivery.Id}", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.ReadAsAsync<DeliveryResponse>();
        Assert.Equal(delivery.Id, body.Id);
        Assert.Equal(evt.Id, body.EventId);
        Assert.Equal(subscription.Id, body.SubscriptionId);
        Assert.Equal("invoice.paid", body.EventType);
        Assert.Equal(DeliveryStatus.Failed, body.Status);
        Assert.Equal(1, body.AttemptCount);
        Assert.Equal(503, body.LastStatusCode);
        Assert.Null(body.LastError);
        Assert.NotNull(body.LastAttemptAt);
        Assert.Equal(lastAttemptAt, body.LastAttemptAt.Value, TimeSpan.FromMilliseconds(1));
    }

    [Fact]
    public async Task Get_SerializesStatusAsString()
    {
        var delivery = await SeedDeliveryAsync(await SeedEventAsync(), await SeedSubscriptionAsync());

        var json = await Client.GetStringAsync($"/deliveries/{delivery.Id}", Ct);

        Assert.Contains("\"status\":\"Pending\"", json);
    }

    [Fact]
    public async Task Get_Returns404_WhenMissing()
    {
        var response = await Client.GetAsync($"/deliveries/{Guid.NewGuid()}", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Payload_ReturnsWhatWasSentAndReceived()
    {
        var delivery = await SeedDeliveryAsync(await SeedEventAsync(), await SeedSubscriptionAsync());
        await WithDbAsync(db => db.Deliveries.Where(d => d.Id == delivery.Id).ExecuteUpdateAsync(u => u
            .SetProperty(d => d.LastRequestHeaders, "webhook-id: 1")
            .SetProperty(d => d.LastDurationMs, 84)
            .SetProperty(d => d.LastRequestBody, "{\"type\":\"order.created\"}")
            .SetProperty(d => d.LastResponseBody, "{\"ok\":true}"), Ct));

        var response = await Client.GetAsync($"/deliveries/{delivery.Id}/payload", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            new DeliveryPayloadResponse("webhook-id: 1", "{\"type\":\"order.created\"}", "{\"ok\":true}", 84),
            await response.ReadAsAsync<DeliveryPayloadResponse>());
    }

    [Fact]
    public async Task Payload_Returns404_WhenDeliveryMissing()
    {
        var response = await Client.GetAsync($"/deliveries/{Guid.NewGuid()}/payload", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
