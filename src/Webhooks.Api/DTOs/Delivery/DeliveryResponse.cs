namespace Webhook.Api.DTOs;


public sealed record DeliveryResponse(
    Guid Id,
    Guid EventId,
    Guid SubscriptionId,
    string EventType,
    DeliveryStatus Status,
    int AttemptCount,
    DateTimeOffset NextAttemptAt,
    DateTimeOffset? LastAttemptAt,
    int? LastStatusCode,
    string? LastError

    );

public sealed record DeliveryPage(IReadOnlyList<DeliveryResponse> Items, Guid? NextCursor);
