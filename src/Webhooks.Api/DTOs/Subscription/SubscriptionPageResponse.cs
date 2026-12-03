using System.ComponentModel.DataAnnotations;

namespace Webhook.Api.DTOs;

public sealed record SubscriptionPage(IReadOnlyList<SubscriptionResponse> Items, Guid? NextCursor);

