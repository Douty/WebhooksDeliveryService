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
            // [Required] can't catch a missing JsonElement (it's a struct), so check it here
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

            // Fan-out: one Delivery per active subscription that listens for this type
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

            // One save = one transaction: the event and its deliveries are stored together or not at all
            await db.SaveChangesAsync(ct);

            return Results.Accepted($"/events/{evt.Id}",
                new CreateEventResponse(evt.Id, evt.Type, subscriptionIds.Count));
        });
    }

}
