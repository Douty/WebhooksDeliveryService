using System.ComponentModel.DataAnnotations;

namespace Webhook.Api.DTOs;
public sealed record CreateSubscriptionRequest(
    [property: Required, Url] string Url,
    [property: Required, MinLength(1)] string[] EventTypes);

public sealed record SubscriptionResponse(
    Guid Id,
    string Url,
    string[] EventTypes,
    DateTimeOffset CreatedAt,
    bool IsActive);

public sealed record CreateSubscriptionResponse(
    SubscriptionResponse Subscription,
    string Secret);