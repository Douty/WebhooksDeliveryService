using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Webhook.Api.DTOs;
using Webhook.Api.Infrastructure;

public class HookEndpoints : IEndpoints
{
    public const int MaxBodyBytes = 8 * 1024;

    public void RegisterEndpoints(IEndpointRouteBuilder app)
    {
        app.MapPost("/hooks/{token:guid}", async (Guid token,
            [FromHeader(Name = "webhook-id")] string? messageId,
            [FromHeader(Name = "webhook-timestamp")] string? timestamp,
            [FromHeader(Name = "webhook-signature")] string? signature,
            HttpRequest request, HookInbox inbox, TimeProvider time, CancellationToken ct) =>
        {
            var body = await ReadBodyAsync(request, ct);
            if (body is null)
            {
                return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            }

            var now = time.GetUtcNow();
            var check = SignatureVerifier.Verify(inbox.GetSecret(token), messageId, timestamp, signature, body, now);
            inbox.Record(token, new ReceivedHook(Guid.CreateVersion7(), now, messageId, ReadEventType(body), check, body));

            var accepted = check is SignatureCheck.Verified or SignatureCheck.NoSecret;
            return Results.Json(new HookReceipt(accepted, check),
                statusCode: accepted ? StatusCodes.Status200OK : StatusCodes.Status401Unauthorized);
        });

        app.MapPut("/hooks/{token:guid}/secret", (Guid token, SetHookSecretRequest request, HookInbox inbox) =>
        {
            inbox.SetSecret(token, request.Secret);
            return Results.NoContent();
        });

        app.MapGet("/hooks/settings", (IConfiguration config) =>
            Results.Ok(new HookSettingsResponse(config["Hooks:BaseUrl"])));

        app.MapGet("/hooks/{token:guid}/requests",(Guid token, HookInbox inbox) =>
            Results.Ok(inbox.List(token)));
    }

    private static async Task<string?> ReadBodyAsync(HttpRequest request, CancellationToken ct)
    {
        var buffer = new byte[MaxBodyBytes + 1];
        var length = await request.Body.ReadAtLeastAsync(buffer, buffer.Length, throwOnEndOfStream: false, ct);

        return length > MaxBodyBytes ? null : Encoding.UTF8.GetString(buffer, 0, length);
    }

    private static string? ReadEventType(string body)
    {
        try
        {
            using var json = JsonDocument.Parse(body);
            return json.RootElement.GetProperty("type").GetString();
        }
        catch (Exception)
        {
            return null;
        }
    }
}
