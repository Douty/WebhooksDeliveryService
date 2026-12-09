using System.Net;
using Microsoft.EntityFrameworkCore;
using Webhook.Api.DTOs;
using Webhooks.Api.IntegrationTests.Infrastructure;

namespace Webhooks.Api.IntegrationTests.Endpoints;

[Collection(ApiCollection.Name)]
public class EventEndpointsTests(WebhooksApiFactory factory) : IntegrationTestBase(factory)
{
    [Fact]
    public async Task Create_Returns202_AndFansOutToActiveMatchingSubscriptions()
    {
        var matching = await SeedSubscriptionAsync(["order.created"]);
        var matchingAmongMany = await SeedSubscriptionAsync(["order.paid", "order.created"]);
        await SeedSubscriptionAsync(["order.created"], isActive: false);
        await SeedSubscriptionAsync(["user.created"]);

        var response = await PostRawJsonAsync("/events", """{"type":"order.created","payload":{"orderId":123}}""");

        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        var body = await response.ReadAsAsync<CreateEventResponse>();
        Assert.Equal("order.created", body.Type);
        Assert.Equal(2, body.Deliveries);
        Assert.Equal($"/events/{body.Id}", response.Headers.Location?.OriginalString);

        var deliveries = await WithDbAsync(db => db.Deliveries.AsNoTracking().Where(d => d.EventId == body.Id).ToListAsync(Ct));
        Assert.Equal(
            new[] { matching.Id, matchingAmongMany.Id }.Order(),
            deliveries.Select(d => d.SubscriptionId).Order());
        Assert.All(deliveries, d =>
        {
            Assert.Equal(DeliveryStatus.Pending, d.Status);
            Assert.Equal(0, d.AttemptCount);
        });
    }

    [Fact]
    public async Task Create_StoresEvent_WhenNoSubscriptionMatches()
    {
        var response = await PostRawJsonAsync("/events", """{"type":"nobody.cares","payload":{}}""");

        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        var body = await response.ReadAsAsync<CreateEventResponse>();
        Assert.Equal(0, body.Deliveries);
        Assert.Equal(1, await WithDbAsync(db => db.Events.CountAsync(e => e.Id == body.Id, Ct)));
    }

    [Theory]
    [InlineData("""{"type":"order.created","payload":[1,2,3]}""")]
    [InlineData("""{"type":"order.created","payload":"text"}""")]
    [InlineData("""{"type":"order.created","payload":42}""")]
    [InlineData("""{"type":"order.created","payload":true}""")]
    [InlineData("""{"type":"order.created","payload":null}""")]
    [InlineData("""{"type":"order.created"}""")]
    public async Task Create_Returns400_WhenPayloadIsNotAnObject(string json)
    {
        var response = await PostRawJsonAsync("/events", json);

        await response.AssertValidationProblemAsync("Payload");
        Assert.Equal(0, await WithDbAsync(db => db.Events.CountAsync(Ct)));
    }

    [Fact]
    public async Task Create_Returns400_WhenTypeMissing()
    {
        var response = await PostRawJsonAsync("/events", """{"payload":{"orderId":1}}""");

        await response.AssertValidationProblemAsync("Type");
        Assert.Equal(0, await WithDbAsync(db => db.Events.CountAsync(Ct)));
    }

    [Fact]
    public async Task Create_Returns400_ForMalformedJson()
    {
        var response = await PostRawJsonAsync("/events", """{"type":"order.created","payload":{""");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Get_ReturnsEventWithPayloadAndDeliveryCounts()
    {
        var evt = await SeedEventAsync("order.created", """{"orderId":123,"customer":{"name":"Ada"}}""");
        var statuses = new[] { DeliveryStatus.Pending, DeliveryStatus.Succeeded, DeliveryStatus.Failed, DeliveryStatus.Failed };
        foreach (var status in statuses)
        {
            await SeedDeliveryAsync(evt, await SeedSubscriptionAsync(), status);
        }

        var response = await Client.GetAsync($"/events/{evt.Id}", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.ReadAsAsync<EventResponse>();
        Assert.Equal(evt.Id, body.Id);
        Assert.Equal("order.created", body.Type);
        Assert.Equal(123, body.Payload.GetProperty("orderId").GetInt32());
        Assert.Equal("Ada", body.Payload.GetProperty("customer").GetProperty("name").GetString());
        Assert.Equal(new DeliveryCounts(Pending: 1, Succeeded: 1, Failed: 2), body.Deliveries);
    }

    [Fact]
    public async Task Get_ReturnsZeroCounts_WhenEventHasNoDeliveries()
    {
        var evt = await SeedEventAsync();

        var body = await (await Client.GetAsync($"/events/{evt.Id}", Ct)).ReadAsAsync<EventResponse>();

        Assert.Equal(new DeliveryCounts(0, 0, 0), body.Deliveries);
    }

    [Fact]
    public async Task CreateThenGet_RoundTripsThroughLocationHeader()
    {
        await SeedSubscriptionAsync(["order.created"]);

        var created = await PostRawJsonAsync("/events", """{"type":"order.created","payload":{"orderId":7}}""");
        var response = await Client.GetAsync(created.Headers.Location, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.ReadAsAsync<EventResponse>();
        Assert.Equal(7, body.Payload.GetProperty("orderId").GetInt32());
        Assert.Equal(new DeliveryCounts(1, 0, 0), body.Deliveries);
    }

    [Fact]
    public async Task Get_Returns404_WhenMissing()
    {
        var response = await Client.GetAsync($"/events/{Guid.NewGuid()}", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
