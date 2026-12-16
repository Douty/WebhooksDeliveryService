using System.ComponentModel.DataAnnotations;

namespace Webhook.Api.DTOs;

public sealed record SetHookSecretRequest(
    [property: Required,
     RegularExpression("^[0-9A-Fa-f]{64}$", ErrorMessage = "Secret must be the 64-character key shown when the webhook was created.")]
    string Secret);
