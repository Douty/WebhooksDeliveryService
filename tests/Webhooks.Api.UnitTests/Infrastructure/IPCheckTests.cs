using System.Net;
using Webhook.Api.Infrastructure;

namespace Webhooks.Api.UnitTests.Infrastructure;

public class IPCheckTests
{
    [Theory]
    [InlineData("8.8.8.8")]
    [InlineData("1.1.1.1")]
    [InlineData("93.184.216.34")]
    [InlineData("11.0.0.1")]
    [InlineData("100.128.0.1")]
    [InlineData("172.32.0.1")]
    [InlineData("192.169.0.1")]
    [InlineData("223.255.255.255")]
    [InlineData("2606:4700:4700::1111")]
    [InlineData("2a00:1450:4001::200e")]
    [InlineData("::ffff:8.8.8.8")]
    public void IsPublic_ReturnsTrue_ForPublicAddresses(string address)
    {
        Assert.True(IPCheck.IsPublic(IPAddress.Parse(address)));
    }

    [Theory]
    [InlineData("0.0.0.0")]
    [InlineData("10.0.0.1")]
    [InlineData("10.255.255.255")]
    [InlineData("100.64.0.1")]
    [InlineData("127.0.0.1")]
    [InlineData("169.254.169.254")]
    [InlineData("172.16.0.1")]
    [InlineData("172.31.255.255")]
    [InlineData("192.0.0.1")]
    [InlineData("192.0.2.1")]
    [InlineData("192.88.99.1")]
    [InlineData("192.168.1.1")]
    [InlineData("198.18.0.1")]
    [InlineData("198.51.100.1")]
    [InlineData("203.0.113.1")]
    [InlineData("224.0.0.1")]
    [InlineData("255.255.255.255")]
    [InlineData("::")]
    [InlineData("::1")]
    [InlineData("fe80::1")]
    [InlineData("fc00::1")]
    [InlineData("ff02::1")]
    [InlineData("2001::1")]
    [InlineData("2001:db8::1")]
    [InlineData("2002::1")]
    [InlineData("3fff::1")]
    [InlineData("::ffff:127.0.0.1")]
    [InlineData("::ffff:10.0.0.1")]
    public void IsPublic_ReturnsFalse_ForPrivateOrReservedAddresses(string address)
    {
        Assert.False(IPCheck.IsPublic(IPAddress.Parse(address)));
    }

    [Fact]
    public async Task ResolvePublicIPAsync_ReturnsAddress_ForPublicIpLiteral()
    {
        var addresses = await IPCheck.ResolvePublicIPAsync("8.8.8.8", TestContext.Current.CancellationToken);

        Assert.NotNull(addresses);
        Assert.Equal(IPAddress.Parse("8.8.8.8"), Assert.Single(addresses));
    }

    [Theory]
    [InlineData("127.0.0.1")]
    [InlineData("10.0.0.1")]
    [InlineData("localhost")]
    public async Task ResolvePublicIPAsync_ReturnsNull_ForNonPublicHosts(string host)
    {
        Assert.Null(await IPCheck.ResolvePublicIPAsync(host, TestContext.Current.CancellationToken));
    }
}
