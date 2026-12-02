using System.Text.Json;

namespace Webhook.Api.DTOs;

public sealed record EventResponse(
    Guid Id,
    string Type,
    JsonElement Payload,
    DateTimeOffset CreatedAt,
    DeliveryCounts Deliveries
    );

public sealed record DeliveryCounts(int Pending, int Succeeded, int Failed);
