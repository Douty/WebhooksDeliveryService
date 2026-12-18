using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Webhook.Api.DTOs;
using Webhook.Api.Infrastructure;
using Webhooks.Api.IntegrationTests.Infrastructure;

namespace Webhooks.Api.IntegrationTests.Endpoints;

[Collection(ApiCollection.Name)]
public class SubscriptionEndpointsTests(WebhooksApiFactory factory) : IntegrationTestBase(factory)
{
    [Fact]
    [Trait("Category", "RequiresNetwork")]
    public async Task Create_Returns201_WithSecretAndLocation()
    {
        var response = await PostJsonAsync("/subscriptions",
            new { url = "https://example.com/hooks", eventTypes = new[] { "order.created", "order.paid" } });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = await response.ReadAsAsync<CreateSubscriptionResponse>();
        Assert.Equal($"/subscriptions/{body.Subscription.Id}", response.Headers.Location?.OriginalString);
        Assert.Equal("https://example.com/hooks", body.Subscription.Url);
        Assert.Equal(["order.created", "order.paid"], body.Subscription.EventTypes);
        Assert.True(body.Subscription.IsActive);
        Assert.Matches("^[0-9A-F]{64}$", body.Secret);

        var stored = await WithDbAsync(db => db.Subscriptions.AsNoTracking().SingleAsync(s => s.Id == body.Subscription.Id, Ct));
        Assert.Equal(body.Secret, stored.Secret);
        Assert.Equal(body.Subscription.EventTypes, stored.EventTypes);
    }

    [Theory]
    [InlineData("http://example.com/hooks")]
    [InlineData("ftp://example.com/hooks")]
    [InlineData("https://example.com:8443/hooks")]
    [InlineData("https://localhost/hooks")]
    [InlineData("https://127.0.0.1/hooks")]
    [InlineData("https://10.0.0.5/hooks")]
    [InlineData("https://169.254.169.254/latest/meta-data")]
    [InlineData("https://[::1]/hooks")]
    [InlineData("not a url")]
    public async Task Create_Returns400_ForDisallowedUrl(string url)
    {
        var response = await PostJsonAsync("/subscriptions", new { url, eventTypes = new[] { "order.created" } });

        await response.AssertValidationProblemAsync("Url");
        Assert.Equal(0, await WithDbAsync(db => db.Subscriptions.CountAsync(Ct)));
    }

    [Theory]
    [InlineData("http://localhost:4200/hooks/abc")]
    [InlineData("http://127.0.0.1:5067/hooks/abc")]
    [InlineData("https://[::1]/hooks")]
    public async Task Create_Returns201_ForLoopbackUrl_WhenLoopbackIsAllowed(string url)
    {
        await using var app = WithLoopbackAllowed();
        using var client = app.CreateClient();

        var response = await client.PostAsJsonAsync("/subscriptions",
            new { url, eventTypes = new[] { "order.created" } }, TestJson.Options, Ct);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal(url, (await response.ReadAsAsync<CreateSubscriptionResponse>()).Subscription.Url);
    }

    [Theory]
    [InlineData("http://example.com/hooks")]
    [InlineData("http://10.0.0.5/hooks")]
    [InlineData("https://169.254.169.254/latest/meta-data")]
    public async Task Create_Returns400_ForNonLoopbackUrl_WhenLoopbackIsAllowed(string url)
    {
        await using var app = WithLoopbackAllowed();
        using var client = app.CreateClient();

        var response = await client.PostAsJsonAsync("/subscriptions",
            new { url, eventTypes = new[] { "order.created" } }, TestJson.Options, Ct);

        await response.AssertValidationProblemAsync("Url");
    }

    private WebApplicationFactory<Program> WithLoopbackAllowed() =>
        Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddSingleton(new WebhookNetworkPolicy(AllowLoopback: true))));

    [Fact]
    public async Task Create_Returns400_WhenUrlMissing()
    {
        var response = await PostJsonAsync("/subscriptions", new { eventTypes = new[] { "order.created" } });

        await response.AssertValidationProblemAsync("Url");
    }

    [Fact]
    public async Task Create_Returns400_WhenEventTypesEmpty()
    {
        var response = await PostJsonAsync("/subscriptions", new { url = "https://example.com/hooks", eventTypes = Array.Empty<string>() });

        await response.AssertValidationProblemAsync("EventTypes");
    }

    [Fact]
    public async Task Create_Returns400_WhenEventTypesMissing()
    {
        var response = await PostJsonAsync("/subscriptions", new { url = "https://example.com/hooks" });

        await response.AssertValidationProblemAsync("EventTypes");
    }

    [Fact]
    public async Task GetById_Returns200_WithoutSecret()
    {
        var seeded = await SeedSubscriptionAsync(["order.created"]);

        var response = await Client.GetAsync($"/subscriptions/{seeded.Id}", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.ReadAsAsync<SubscriptionResponse>();
        Assert.Equal(seeded.Id, body.Id);
        Assert.Equal(seeded.Url, body.Url);
        Assert.Equal(seeded.EventTypes, body.EventTypes);
        Assert.True(body.IsActive);

        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        Assert.False(json.RootElement.TryGetProperty("secret", out _));
    }

    [Fact]
    public async Task GetById_Returns404_WhenMissing()
    {
        var response = await Client.GetAsync($"/subscriptions/{Guid.NewGuid()}", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task GetById_Returns404_ForNonGuidId()
    {
        var response = await Client.GetAsync("/subscriptions/not-a-guid", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task List_ReturnsEmptyPage_WhenNoSubscriptions()
    {
        var page = await (await Client.GetAsync("/subscriptions", Ct)).ReadAsAsync<SubscriptionPage>();

        Assert.Empty(page.Items);
        Assert.Null(page.NextCursor);
    }

    [Fact]
    public async Task List_PagesThroughAllSubscriptions_WithCursor()
    {
        var seeded = await SeedSubscriptionsAsync(5);
        var seen = new List<Guid>();
        Guid? cursor = null;
        var pages = 0;

        do
        {
            var url = cursor is null ? "/subscriptions?limit=2" : $"/subscriptions?limit=2&cursor={cursor}";
            var page = await (await Client.GetAsync(url, Ct)).ReadAsAsync<SubscriptionPage>();
            Assert.InRange(page.Items.Count, 1, 2);
            seen.AddRange(page.Items.Select(i => i.Id));
            cursor = page.NextCursor;
            pages++;
        } while (cursor is not null);

        Assert.Equal(3, pages);
        Assert.Equal(seeded.Select(s => s.Id).Order(), seen.Order());
        Assert.Equal(seen.Count, seen.Distinct().Count());
    }

    [Fact]
    public async Task List_DefaultsTo20Items()
    {
        await SeedSubscriptionsAsync(25);

        var page = await (await Client.GetAsync("/subscriptions", Ct)).ReadAsAsync<SubscriptionPage>();

        Assert.Equal(20, page.Items.Count);
        Assert.NotNull(page.NextCursor);
    }

    [Theory]
    [InlineData(0, 1)]
    [InlineData(-5, 1)]
    [InlineData(500, 100)]
    public async Task List_ClampsLimit(int limit, int expectedCount)
    {
        await SeedSubscriptionsAsync(105);

        var page = await (await Client.GetAsync($"/subscriptions?limit={limit}", Ct)).ReadAsAsync<SubscriptionPage>();

        Assert.Equal(expectedCount, page.Items.Count);
        Assert.NotNull(page.NextCursor);
    }

    [Fact]
    public async Task Patch_UpdatesEventTypesAndIsActive_AndKeepsUrl()
    {
        var seeded = await SeedSubscriptionAsync(["order.created"]);

        var response = await PatchJsonAsync($"/subscriptions/{seeded.Id}",
            new { eventTypes = new[] { "order.paid" }, isActive = false });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.ReadAsAsync<SubscriptionResponse>();
        Assert.Equal(seeded.Url, body.Url);
        Assert.Equal(["order.paid"], body.EventTypes);
        Assert.False(body.IsActive);

        var stored = await WithDbAsync(db => db.Subscriptions.AsNoTracking().SingleAsync(s => s.Id == seeded.Id, Ct));
        Assert.Equal(["order.paid"], stored.EventTypes);
        Assert.False(stored.IsActive);
        Assert.Equal(seeded.Secret, stored.Secret);
    }

    [Fact]
    public async Task Patch_WithEmptyBody_LeavesSubscriptionUnchanged()
    {
        var seeded = await SeedSubscriptionAsync(["order.created"]);

        var response = await PatchJsonAsync($"/subscriptions/{seeded.Id}", new { });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.ReadAsAsync<SubscriptionResponse>();
        Assert.Equal(seeded.Url, body.Url);
        Assert.Equal(seeded.EventTypes, body.EventTypes);
        Assert.True(body.IsActive);
    }

    [Fact]
    [Trait("Category", "RequiresNetwork")]
    public async Task Patch_UpdatesUrl_WhenPublicHttps()
    {
        var seeded = await SeedSubscriptionAsync();

        var response = await PatchJsonAsync($"/subscriptions/{seeded.Id}", new { url = "https://example.org/new-hooks" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("https://example.org/new-hooks", (await response.ReadAsAsync<SubscriptionResponse>()).Url);
    }

    [Theory]
    [InlineData("http://example.com/hooks")]
    [InlineData("https://example.com:8443/hooks")]
    [InlineData("https://localhost/hooks")]
    [InlineData("https://192.168.1.10/hooks")]
    public async Task Patch_Returns400_ForDisallowedUrl_AndDoesNotSave(string url)
    {
        var seeded = await SeedSubscriptionAsync();

        var response = await PatchJsonAsync($"/subscriptions/{seeded.Id}", new { url, isActive = false });

        await response.AssertValidationProblemAsync("Url");
        var stored = await WithDbAsync(db => db.Subscriptions.AsNoTracking().SingleAsync(s => s.Id == seeded.Id, Ct));
        Assert.Equal(seeded.Url, stored.Url);
        Assert.True(stored.IsActive);
    }

    [Fact]
    public async Task Patch_Returns400_WhenEventTypesEmpty()
    {
        var seeded = await SeedSubscriptionAsync();

        var response = await PatchJsonAsync($"/subscriptions/{seeded.Id}", new { eventTypes = Array.Empty<string>() });

        await response.AssertValidationProblemAsync("EventTypes");
    }

    [Fact]
    public async Task Patch_Returns404_WhenMissing()
    {
        var response = await PatchJsonAsync($"/subscriptions/{Guid.NewGuid()}", new { isActive = false });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Delete_Returns204_AndCascadesDeliveries_ButKeepsEvents()
    {
        var subscription = await SeedSubscriptionAsync();
        var evt = await SeedEventAsync();
        await SeedDeliveryAsync(evt, subscription);

        var response = await Client.DeleteAsync($"/subscriptions/{subscription.Id}", Ct);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Client.GetAsync($"/subscriptions/{subscription.Id}", Ct)).StatusCode);
        Assert.Equal(0, await WithDbAsync(db => db.Deliveries.CountAsync(Ct)));
        Assert.Equal(1, await WithDbAsync(db => db.Events.CountAsync(Ct)));
    }

    [Fact]
    public async Task Delete_Returns404_WhenMissing()
    {
        var response = await Client.DeleteAsync($"/subscriptions/{Guid.NewGuid()}", Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task RotateSecret_ReturnsAndStoresNewSecret()
    {
        var seeded = await SeedSubscriptionAsync();

        var response = await Client.PostAsync($"/subscriptions/{seeded.Id}/rotate-secret", null, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.ReadAsAsync<RotateSecretResponse>();
        Assert.Matches("^[0-9A-F]{64}$", body.Secret);
        Assert.NotEqual(seeded.Secret, body.Secret);

        var stored = await WithDbAsync(db => db.Subscriptions.AsNoTracking().SingleAsync(s => s.Id == seeded.Id, Ct));
        Assert.Equal(body.Secret, stored.Secret);
    }

    [Fact]
    public async Task RotateSecret_Returns404_WhenMissing()
    {
        var response = await Client.PostAsync($"/subscriptions/{Guid.NewGuid()}/rotate-secret", null, Ct);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
