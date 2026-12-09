using System.Net;
using Webhooks.Api.IntegrationTests.Infrastructure;

namespace Webhooks.Api.IntegrationTests.Endpoints;

[Collection(ApiCollection.Name)]
public class HealthEndpointTests(WebhooksApiFactory factory) : IntegrationTestBase(factory)
{
    [Fact]
    public async Task Health_ReturnsHealthy_WhenDatabaseReachable()
    {
        var response = await Client.GetAsync("/health", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(Ct));
    }
}
