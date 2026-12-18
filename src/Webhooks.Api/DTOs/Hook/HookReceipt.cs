namespace Webhook.Api.DTOs;

public sealed record HookReceipt(bool Accepted, SignatureCheck Signature);
