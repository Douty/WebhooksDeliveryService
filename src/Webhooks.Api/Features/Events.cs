using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Webhook.Api.DTOs;
using Webhook.Api.Infrastructure;


public class EventsEndpoints: IEndpoints
{

    public void RegisterEndpoints(IEndpointRouteBuilder app)
    {
       app.MapPost("/events", async (CreateEventRequest request, WebhooksDbContext db, CancellationToken ct) =>
        {
            
            if (request.Payload.ValueKind != JsonValueKind.Object)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["Payload"] = ["Payload must be a JSON object."]
                });
            }

            var evt = new Event {
                Type = request.Type,
                Payload = request.Payload.GetRawText(),
            };

            
            var subscriptionIds = await db.Subscriptions
                .Where(s => s.IsActive && s.EventTypes.Contains(request.Type))
                .Select(s => s.Id)
                .ToListAsync(ct);

            db.Events.Add(evt);
            db.Deliveries.AddRange(subscriptionIds.Select(subscriptionId => new Delivery
            {
                EventId = evt.Id,
                SubscriptionId = subscriptionId,
            }));

           
            await db.SaveChangesAsync(ct);

            return Results.Accepted($"/events/{evt.Id}",
                new CreateEventResponse(evt.Id, evt.Type, subscriptionIds.Count));
        });
        
        app.MapGet("/events/{id:guid}", async (Guid id, WebhooksDbContext db, CancellationToken ct) =>
        {
           var evt = await db.Events.FindAsync([id], ct);
           if (evt is null)
           {
               return Results.NotFound();
           }

           // One grouped query: e.g. [{Pending, 1}, {Succeeded, 2}]
           var counts = await db.Deliveries
               .Where(d => d.EventId == id)
               .GroupBy(d => d.Status)
               .Select(g => new { Status = g.Key, Count = g.Count() })
               .ToDictionaryAsync(x => x.Status, x => x.Count, ct);

           var deliveries = new DeliveryCounts(
               counts.GetValueOrDefault(DeliveryStatus.Pending),
               counts.GetValueOrDefault(DeliveryStatus.Succeeded),
               counts.GetValueOrDefault(DeliveryStatus.Failed));

           // Deserialize (not JsonDocument.Parse) so the element doesn't depend on a disposed document,
           // and the payload goes out as real JSON instead of an escaped string
           var payload = JsonSerializer.Deserialize<JsonElement>(evt.Payload);

           return Results.Ok(new EventResponse(evt.Id, evt.Type, payload, evt.CreatedAt, deliveries));
        });
    }

}
