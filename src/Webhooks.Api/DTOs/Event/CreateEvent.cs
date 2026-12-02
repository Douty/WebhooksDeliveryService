using System.ComponentModel.DataAnnotations;
using System.Text.Json;

namespace Webhook.Api.DTOs;

// Payload is a JsonElement so callers send real JSON ({"orderId":123}), not JSON inside a string.
// It can only ever hold valid JSON, so invalid payloads are rejected before reaching the jsonb column.
public sealed record CreateEventRequest(
    [property: Required] string Type,
    JsonElement Payload);

public sealed record CreateEventResponse(
    Guid Id,
    string Type,
    int Deliveries);
