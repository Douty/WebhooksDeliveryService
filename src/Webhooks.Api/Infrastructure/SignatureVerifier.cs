using System.Security.Cryptography;
using System.Text;

namespace Webhook.Api.Infrastructure;

public static class SignatureVerifier
{
    public static readonly TimeSpan Tolerance = TimeSpan.FromMinutes(5);

    public static SignatureCheck Verify(
        string? secret,
        string? messageId,
        string? timestamp,
        string? signature,
        string body,
        DateTimeOffset now)
    {
        if (secret is null)
        {
            return SignatureCheck.NoSecret;
        }

        if (string.IsNullOrEmpty(messageId) || string.IsNullOrEmpty(signature)
            || !long.TryParse(timestamp, out var sentAt))
        {
            return SignatureCheck.MissingHeaders;
        }

        if (Math.Abs(now.ToUnixTimeSeconds() - sentAt) > Tolerance.TotalSeconds)
        {
            return SignatureCheck.TimestampOutOfRange;
        }

        var expected = WebhookSigner.Sign(secret, messageId, sentAt, body);
        var matches = CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(signature));

        return matches ? SignatureCheck.Verified : SignatureCheck.InvalidSignature;
    }
}
