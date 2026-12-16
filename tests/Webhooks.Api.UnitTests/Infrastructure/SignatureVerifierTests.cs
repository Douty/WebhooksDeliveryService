using Webhook.Api.Infrastructure;

namespace Webhooks.Api.UnitTests.Infrastructure;

public class SignatureVerifierTests
{
    private const string Secret = "0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF";
    private const string OtherSecret = "FEDCBA9876543210FEDCBA9876543210FEDCBA9876543210FEDCBA9876543210";
    private const string MessageId = "msg_1";
    private const string Body = "{\"type\":\"order.created\"}";
    private static readonly DateTimeOffset Now = DateTimeOffset.FromUnixTimeSeconds(1_700_000_000);

    private static string SignedAt(DateTimeOffset sentAt, string secret = Secret) =>
        WebhookSigner.Sign(secret, MessageId, sentAt.ToUnixTimeSeconds(), Body);

    private static SignatureCheck Verify(
        string? secret = Secret,
        string? messageId = MessageId,
        string? timestamp = null,
        string? signature = null,
        string body = Body) =>
        SignatureVerifier.Verify(secret, messageId, timestamp ?? Now.ToUnixTimeSeconds().ToString(),
            signature ?? SignedAt(Now), body, Now);

    [Fact]
    public void Verify_AcceptsAValidSignature()
    {
        Assert.Equal(SignatureCheck.Verified, Verify());
    }

    [Fact]
    public void Verify_ReportsNoSecretBeforeLookingAtHeaders()
    {
        Assert.Equal(SignatureCheck.NoSecret, Verify(secret: null, messageId: ""));
    }

    [Theory]
    [InlineData("", "1700000000", "v1,abc")]
    [InlineData("msg_1", "not-a-number", "v1,abc")]
    [InlineData("msg_1", "1700000000", "")]
    public void Verify_ReportsMissingHeaders(string messageId, string timestamp, string signature)
    {
        Assert.Equal(SignatureCheck.MissingHeaders,
            SignatureVerifier.Verify(Secret, messageId, timestamp, signature, Body, Now));
    }

    [Theory]
    [InlineData(-301)]
    [InlineData(301)]
    public void Verify_RejectsTimestampsOutsideTheTolerance(int offsetSeconds)
    {
        var sentAt = Now.AddSeconds(offsetSeconds);

        Assert.Equal(SignatureCheck.TimestampOutOfRange,
            Verify(timestamp: sentAt.ToUnixTimeSeconds().ToString(), signature: SignedAt(sentAt)));
    }

    [Fact]
    public void Verify_AcceptsTimestampsInsideTheTolerance()
    {
        var sentAt = Now.AddSeconds(-299);

        Assert.Equal(SignatureCheck.Verified,
            Verify(timestamp: sentAt.ToUnixTimeSeconds().ToString(), signature: SignedAt(sentAt)));
    }

    [Fact]
    public void Verify_RejectsASignatureMadeWithAnotherSecret()
    {
        Assert.Equal(SignatureCheck.InvalidSignature, Verify(signature: SignedAt(Now, OtherSecret)));
    }

    [Fact]
    public void Verify_RejectsAChangedBody()
    {
        Assert.Equal(SignatureCheck.InvalidSignature, Verify(body: "{\"type\":\"order.refunded\"}"));
    }
}
