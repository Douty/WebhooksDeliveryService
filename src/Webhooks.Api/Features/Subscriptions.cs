using System.Security.Cryptography;
using Webhook.Api.DTOs;
using Webhook.Api.Infrastructure;
public class SubscriptionEndpoints: IEndpoints
{
    private static async Task<string?> ValidateUrlAsync(string url, CancellationToken ct)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
            return "Url must be an absolute https URL.";
        if (uri.Port != 443)
            return "Url must use the default https port (443).";
        if (await IPCheck.ResolvePublicIPAsync(uri.Host, ct) is null)
            return "Url must resolve to a public address.";
        return null;
    }

    private static IResult UrlProblem(string error) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { ["Url"] = [error] });

    public void RegisterEndpoints(IEndpointRouteBuilder app)
    {
        app.MapPost("/subscriptions", async (CreateSubscriptionRequest request, WebhooksDbContext db, CancellationToken ct) =>
        {
            if (await ValidateUrlAsync(request.Url, ct) is { } error)
            {
                return UrlProblem(error);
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
                new SubscriptionResponse(subscription.Id, subscription.Url,
                subscription.EventTypes, subscription.CreatedAt, subscription.IsActive), secret);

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

        app.MapGet("/subscriptions/{id:guid}", async (Guid id, WebhooksDbContext db, CancellationToken ct) =>
        {
            var subscription = await db.Subscriptions.FindAsync([id], ct);
            if (subscription is null)
            {
                return Results.NotFound();
            }

            return Results.Ok(new SubscriptionResponse(subscription.Id, subscription.Url,
                subscription.EventTypes, subscription.CreatedAt, subscription.IsActive));
        });

        app.MapPatch("/subscriptions/{id:guid}", async (Guid id, PatchSubscriptionRequest request, WebhooksDbContext db, CancellationToken ct) =>
        {
            var subscription = await db.Subscriptions.FindAsync([id], ct);
            if (subscription is null)
            {
                return Results.NotFound();
            }

            if (request.Url is not null)
            {
               
                if (await ValidateUrlAsync(request.Url, ct) is { } error)
                {
                    return UrlProblem(error);
                }
                subscription.Url = request.Url;
            }

            if (request.EventTypes is not null)
            {
                subscription.EventTypes = request.EventTypes;
            }

            if (request.IsActive is not null)
            {
                subscription.IsActive = request.IsActive.Value;
            }

            await db.SaveChangesAsync(ct);

            return Results.Ok(new SubscriptionResponse(subscription.Id, subscription.Url,
                subscription.EventTypes, subscription.CreatedAt, subscription.IsActive));
        });
    }
}