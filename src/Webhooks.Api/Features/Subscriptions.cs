using System.Security.Cryptography;
using Webhook.Api.DTOs;
using Webhook.Api.Infrastructure;
public class SubscriptionEndpoints: IEndpoints
{
    public void RegisterEndpoints(IEndpointRouteBuilder app)
    {
        app.MapPost("/subscriptions",async (CreateSubscriptionRequest request, WebhooksDbContext db, CancellationToken ct) =>{
            if (!Uri.TryCreate(request.Url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["Url"] = ["Url must be an absolute https URL."]
                });
            }

            if (uri.Port != 443)
            {
                return Results.ValidationProblem(
                    new Dictionary<string, string[]>
                    {
                       ["Url"] = ["Url must use the default https port (443)."]
                    });
            }

            if (await IPCheck.ResolvePublicIPAsync(uri.Host, ct) is null)
            {
                return Results.ValidationProblem(
                    new Dictionary<string, string[]>
                    {
                       ["Url"] = ["Url must resolve to a public address."]
                    });
            }

            var secret = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            var subscription = new Subscription {
                Url = request.Url,
                EventTypes = request.EventTypes,
                Secret = secret,
            };

            db.Subscriptions.Add(subscription);
            await db.SaveChangesAsync(ct);

            var response = new CreateSubscriptionResponse(
                new SubscriptionResponse(subscription.Id,subscription.Url,
                subscription.EventTypes,subscription.CreatedAt),secret);

            return Results.Created($"/subscriptions/{subscription.Id}", response);
        });

        app.MapPost("/subscriptions/{id:guid}/rotate-secret", async (Guid id, WebhooksDbContext db, CancellationToken ct) =>
        {
            var subscription = await db.Subscriptions.FindAsync([id], ct);
            if (subscription is null)
            {
                return Results.NotFound();
            }

            var secret = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            subscription.Secret = secret;
            await db.SaveChangesAsync(ct);

            return Results.Ok(new RotateSecretResponse(secret));
        });
    }
}