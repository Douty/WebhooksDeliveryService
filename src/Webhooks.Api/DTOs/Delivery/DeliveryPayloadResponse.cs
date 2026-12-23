namespace Webhook.Api.DTOs;

public sealed record DeliveryPayloadResponse(
    string? RequestHeaders,
    string? RequestBody,
    string? ResponseBody,
    int? DurationMs);
