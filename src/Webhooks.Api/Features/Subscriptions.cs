using System.Security.Cryptography;
using Webhook.Api.DTOs;
using Webhook.Api.Infrastructure;
public class SubscriptionEndpoints: IEndpoints
{
    public void RegisterEndpoints(IEndpointRouteBuilder app)
    {
        app.MapPost("/subscriptions",async (CreateSubscriptionRequest request, WebhooksDbContext db) =>{
            if (!Uri.TryCreate(request.Url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["url"] = ["Url must be an absolute https URL."]
                });
            }

            var secret = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            var subscription = new Subscription {
                Url = request.Url,
                EventTypes = request.EventTypes,
                Secret = secret,
            };

            db.Subscriptions.Add(subscription);
            await db.SaveChangesAsync();

            var response = new CreateSubscriptionResponse(
                new SubscriptionResponse(subscription.Id,subscription.Url,
                subscription.EventTypes,subscription.CreatedAt),secret);

            return Results.Created($"/subscriptions/{subscription.Id}", response);
        });
        
    }
}