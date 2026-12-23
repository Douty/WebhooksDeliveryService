using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Webhook.Api.DTOs;
using Webhook.Api.Infrastructure;

public class DeliveryEndpoints : IEndpoints
{
    public void RegisterEndpoints(IEndpointRouteBuilder app)
    {
        app.MapGet("/deliveries/{id:guid}", async (Guid id, WebhooksDbContext db, CancellationToken ct) =>
        {
           var delivery = await db.Deliveries.AsNoTracking()
                .Where(d => d.Id == id)
                .Select(d => new DeliveryResponse(d.Id, d.EventId, d.SubscriptionId, d.Event.Type, d.Status,
                    d.AttemptCount, d.NextAttemptAt, d.LastAttemptAt, d.LastStatusCode, d.LastError))
                .FirstOrDefaultAsync(ct);

            if (delivery is null)
            {
                return Results.NotFound();
            }

            return Results.Ok(delivery);
        });

        app.MapGet("/deliveries/{id:guid}/payload", async (Guid id, WebhooksDbContext db, CancellationToken ct) =>
        {
            var payload = await db.Deliveries.AsNoTracking()
                .Where(d => d.Id == id)
                .Select(d => new DeliveryPayloadResponse(d.LastRequestHeaders, d.LastRequestBody,
                    d.LastResponseBody, d.LastDurationMs))
                .FirstOrDefaultAsync(ct);

            return payload is null ? Results.NotFound() : Results.Ok(payload);
        });

    }
}