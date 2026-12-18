using System.Net;
using Webhook.Api.Infrastructure;

namespace Webhooks.Api.UnitTests.Infrastructure;

public class WebhookNetworkPolicyTests
{
    private static readonly WebhookNetworkPolicy Development = new(AllowLoopback: true);

    [Theory]
    [InlineData("127.0.0.1")]
    [InlineData("127.5.5.5")]
    [InlineData("::1")]
    public void IsAllowed_AllowsLoopback_OnlyWhenEnabled(string address)
    {
        var ip = IPAddress.Parse(address);

        Assert.True(Development.IsAllowed(ip));
        Assert.False(WebhookNetworkPolicy.Strict.IsAllowed(ip));
    }

    [Theory]
    [InlineData("10.0.0.1")]
    [InlineData("192.168.1.10")]
    [InlineData("169.254.169.254")]
    [InlineData("0.0.0.0")]
    public void IsAllowed_StillBlocksPrivateAddresses_WhenLoopbackIsEnabled(string address)
    {
        Assert.False(Development.IsAllowed(IPAddress.Parse(address)));
    }

    [Fact]
    public void IsAllowed_AllowsPublicAddresses_InBothModes()
    {
        var ip = IPAddress.Parse("8.8.8.8");

        Assert.True(Development.IsAllowed(ip));
        Assert.True(WebhookNetworkPolicy.Strict.IsAllowed(ip));
    }

    [Theory]
    [InlineData("http://localhost:4200/hooks/abc")]
    [InlineData("https://localhost/hooks/abc")]
    [InlineData("http://127.0.0.1:5067/hooks/abc")]
    [InlineData("http://[::1]:4200/hooks/abc")]
    public void AllowsLoopbackUrl_AcceptsHttpAndHttpsLoopback_OnlyWhenEnabled(string url)
    {
        var uri = new Uri(url);

        Assert.True(Development.AllowsLoopbackUrl(uri));
        Assert.False(WebhookNetworkPolicy.Strict.AllowsLoopbackUrl(uri));
    }

    [Theory]
    [InlineData("ftp://localhost/hooks")]
    [InlineData("http://example.com/hooks")]
    [InlineData("http://10.0.0.5/hooks")]
    public void AllowsLoopbackUrl_RejectsOtherUrls_WhenEnabled(string url)
    {
        Assert.False(Development.AllowsLoopbackUrl(new Uri(url)));
    }

    [Fact]
    public async Task ResolveAsync_ResolvesLocalhost_OnlyWhenEnabled()
    {
        var ct = TestContext.Current.CancellationToken;

        var addresses = await Development.ResolveAsync("localhost", ct);

        Assert.NotNull(addresses);
        Assert.All(addresses, address => Assert.True(IPAddress.IsLoopback(address)));
        Assert.Null(await WebhookNetworkPolicy.Strict.ResolveAsync("localhost", ct));
    }
}
