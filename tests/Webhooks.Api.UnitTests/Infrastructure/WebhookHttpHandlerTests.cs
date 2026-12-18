using System.Net;
using System.Net.Sockets;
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

    [Fact]
    public async Task Send_ConnectsToLoopback_WhenPolicyAllowsIt()
    {
        var ct = TestContext.Current.CancellationToken;
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        var server = RespondNoContentAsync(listener, ct);

        using var client = new HttpClient(WebhookHttpHandler.Create(new WebhookNetworkPolicy(AllowLoopback: true)));
        using var response = await client.GetAsync($"http://127.0.0.1:{port}/", ct);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        await server;
    }

    [Fact]
    public async Task Send_StillRefusesPrivateHosts_WhenLoopbackIsAllowed()
    {
        using var client = new HttpClient(WebhookHttpHandler.Create(new WebhookNetworkPolicy(AllowLoopback: true)));

        var exception = await Assert.ThrowsAsync<HttpRequestException>(
            () => client.GetAsync("http://10.0.0.1:9/", TestContext.Current.CancellationToken));

        Assert.Contains("Blocked", exception.ToString());
    }

    private static async Task RespondNoContentAsync(TcpListener listener, CancellationToken ct)
    {
        using var socket = await listener.AcceptSocketAsync(ct);
        await socket.ReceiveAsync(new byte[4096], ct);
        await socket.SendAsync("HTTP/1.1 204 No Content\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"u8.ToArray(), ct);
    }
}
