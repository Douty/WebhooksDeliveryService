using Webhook.Api.Infrastructure;

namespace Webhooks.Api.UnitTests.Infrastructure;

public class WebhookHttpHandlerTests
{
    [Fact]
    public void Create_DisablesRedirectsAndProxy()
    {
        using var handler = WebhookHttpHandler.Create();

        Assert.False(handler.AllowAutoRedirect);
        Assert.False(handler.UseProxy);
        Assert.Equal(TimeSpan.FromSeconds(5), handler.ConnectTimeout);
        Assert.NotNull(handler.ConnectCallback);
    }

    [Theory]
    [InlineData("http://127.0.0.1:9/")]
    [InlineData("http://localhost:9/")]
    [InlineData("http://10.0.0.1:9/")]
    [InlineData("http://[::1]:9/")]
    public async Task Send_RefusesToConnectToNonPublicHosts(string url)
    {
        using var client = new HttpClient(WebhookHttpHandler.Create());

        var exception = await Assert.ThrowsAsync<HttpRequestException>(
            () => client.GetAsync(url, TestContext.Current.CancellationToken));

        Assert.Contains("Blocked", exception.ToString());
    }
}
