public enum SignatureCheck
{
    Verified,
    NoSecret,
    MissingHeaders,
    TimestampOutOfRange,
    InvalidSignature,
}

public sealed record ReceivedHook(
    Guid Id,
    DateTimeOffset ReceivedAt,
    string? MessageId,
    string? EventType,
    SignatureCheck Signature,
    string Body);
