using System.Net;
using Webhook.Api.DTOs;
using Webhooks.Api.IntegrationTests.Infrastructure;

namespace Webhooks.Api.IntegrationTests.Endpoints;

[Collection(ApiCollection.Name)]
public class SubscriptionDeliveriesEndpointTests(WebhooksApiFactory factory) : IntegrationTestBase(factory)
{
    [Fact]
    public async Task List_ReturnsOnlyThisSubscriptionsDeliveries()
    {
        var subscription = await SeedSubscriptionAsync();
        var other = await SeedSubscriptionAsync();
        var evt = await SeedEventAsync("order.created");
        var mine = await SeedDeliveryAsync(evt, subscription);
        await SeedDeliveryAsync(evt, other);

        var response = await Client.GetAsync($"/subscriptions/{subscription.Id}/deliveries", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.ReadAsAsync<DeliveryPage>();
        var item = Assert.Single(page.Items);
        Assert.Equal(mine.Id, item.Id);
        Assert.Equal(evt.Id, item.EventId);
        Assert.Equal(subscription.Id, item.SubscriptionId);
        Assert.Equal("order.created", item.EventType);
        Assert.Equal(DeliveryStatus.Pending, item.Status);
        Assert.Null(page.NextCursor);
    }

    [Theory]
    [InlineData(DeliveryStatus.Pending)]
    [InlineData(DeliveryStatus.Succeeded)]
    [InlineData(DeliveryStatus.Failed)]
    public async Task List_FiltersByStatus(DeliveryStatus status)
    {
        var subscription = await SeedSubscriptionAsync();
        var evt = await SeedEventAsync();
        var expected = new Dictionary<DeliveryStatus, Guid>();
        foreach (var s in Enum.GetValues<DeliveryStatus>())
        {
            expected[s] = (await SeedDeliveryAsync(evt, subscription, s)).Id;
        }

        var page = await (await Client.GetAsync($"/subscriptions/{subscription.Id}/deliveries?status={status}", Ct))
            .ReadAsAsync<DeliveryPage>();

        var item = Assert.Single(page.Items);
        Assert.Equal(expected[status], item.Id);
        Assert.Equal(status, item.Status);
    }

    [Fact]
    public async Task List_PagesThroughDeliveries_WithCursor()
    {
        var subscription = await SeedSubscriptionAsync();
        var seeded = new List<Guid>();
        for (var i = 0; i < 3; i++)
        {
            seeded.Add((await SeedDeliveryAsync(await SeedEventAsync(), subscription)).Id);
        }

        var seen = new List<Guid>();
        Guid? cursor = null;
        var pages = 0;
        do
        {
            var url = $"/subscriptions/{subscription.Id}/deliveries?limit=1" + (cursor is null ? "" : $"&cursor={cursor}");
            var page = await (await Client.GetAsync(url, Ct)).ReadAsAsync<DeliveryPage>();
            seen.Add(Assert.Single(page.Items).Id);
            cursor = page.NextCursor;
            pages++;
        } while (cursor is not null);

        Assert.Equal(3, pages);
        Assert.Equal(seeded.Order(), seen.Order());
    }

    [Fact]
    public async Task List_ReturnsEmptyPage_WhenSubscriptionHasNoDeliveries()
    {
        var subscription = await SeedSubscriptionAsync();

        var page = await (await Client.GetAsync($"/subscriptions/{subscription.Id}/deliveries", Ct)).ReadAsAsync<DeliveryPage>();

        Assert.Empty(page.Items);
        Assert.Null(page.NextCursor);
    }

    [Fact]
    public async Task List_Returns400_ForUnknownStatus()
    {
        var subscription = await SeedSubscriptionAsync();

        var response = await Client.GetAsync($"/subscriptions/{subscription.Id}/deliveries?status=Nope", Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task List_Returns404_WhenSubscriptionMissing()
    {
        var response = await Client.GetAsync($"/subscriptions/{Guid.NewGuid()}/deliveries", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
