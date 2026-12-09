using System.Security.Cryptography;
using System.Text;
using Webhook.Api.Infrastructure;

namespace Webhooks.Api.UnitTests.Infrastructure;

public class WebhookSignerTests
{
    private const string Secret = "0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF";

    [Fact]
    public void Sign_MatchesKnownHmacSha256Vector()
    {
        var signature = WebhookSigner.Sign(Secret, "msg_2zQ", 1700000000, "{\"type\":\"order.created\"}");

        Assert.Equal("v1,iA6Ye1/ZYmxQGR9N9WmVLkXEb1Ptfb6F9Q9DhtU31cs=", signature);
    }

    [Fact]
    public void Sign_SignsIdTimestampAndBodyJoinedByDots()
    {
        var signature = WebhookSigner.Sign(Secret, "msg_1", 42, "{}");

        var expected = HMACSHA256.HashData(Convert.FromHexString(Secret), Encoding.UTF8.GetBytes("msg_1.42.{}"));
        Assert.Equal("v1," + Convert.ToBase64String(expected), signature);
    }

    [Fact]
    public void Sign_AcceptsLowercaseHexSecret()
    {
        Assert.Equal(
            WebhookSigner.Sign(Secret, "msg_1", 42, "{}"),
            WebhookSigner.Sign(Secret.ToLowerInvariant(), "msg_1", 42, "{}"));
    }

    [Theory]
    [InlineData("msg_2", 42, "{}")]
    [InlineData("msg_1", 43, "{}")]
    [InlineData("msg_1", 42, "{ }")]
    public void Sign_ChangesWhenAnySignedPartChanges(string msgId, long timestamp, string body)
    {
        var baseline = WebhookSigner.Sign(Secret, "msg_1", 42, "{}");

        Assert.NotEqual(baseline, WebhookSigner.Sign(Secret, msgId, timestamp, body));
    }

    [Fact]
    public void Sign_ChangesWithSecret()
    {
        var otherSecret = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

        Assert.NotEqual(
            WebhookSigner.Sign(Secret, "msg_1", 42, "{}"),
            WebhookSigner.Sign(otherSecret, "msg_1", 42, "{}"));
    }

    [Fact]
    public void Sign_ThrowsForNonHexSecret()
    {
        Assert.Throws<FormatException>(() => WebhookSigner.Sign("not-hex", "msg_1", 42, "{}"));
    }
}
