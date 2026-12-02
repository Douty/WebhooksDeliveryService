using System.ComponentModel.DataAnnotations;

namespace Webhook.Api.DTOs;

// Every field is optional: null means "not sent, leave it unchanged"
public sealed record PatchSubscriptionRequest(
    [property: Url] string? Url,
    [property: MinLength(1)] string[]? EventTypes,
    bool? IsActive);
