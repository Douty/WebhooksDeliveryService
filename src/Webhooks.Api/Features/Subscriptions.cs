using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Webhook.Api.DTOs;
using Webhook.Api.Infrastructure;
public class SubscriptionEndpoints: IEndpoints
{
    private static async Task<string?> ValidateUrlAsync(string url, WebhookNetworkPolicy network, CancellationToken ct)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
            return "Url must be an absolute https URL.";
        if (network.AllowsLoopbackUrl(uri))
            return null;
        if (uri.Scheme != Uri.UriSchemeHttps)
            return "Url must be an absolute https URL.";
        if (uri.Port != 443)
            return "Url must use the default https port (443).";
        if (await network.ResolveAsync(uri.Host, ct) is null)
            return "Url must resolve to a public address.";
        return null;
    }
    private static async Task<Subscription?> FindSubscription(Guid id, WebhooksDbContext db, CancellationToken ct)
    {
        return await db.Subscriptions.FindAsync([id], ct);;

    }

    private static IResult UrlProblem(string error) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { ["Url"] = [error] });

    public void RegisterEndpoints(IEndpointRouteBuilder app)
    {
        app.MapPost("/subscriptions", async (CreateSubscriptionRequest request, WebhooksDbContext db,
            WebhookNetworkPolicy network, CancellationToken ct) =>
        {
            if (await ValidateUrlAsync(request.Url, network, ct) is { } error)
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

        app.MapPatch("/subscriptions/{id:guid}", async (Guid id, PatchSubscriptionRequest request, WebhooksDbContext db,
            WebhookNetworkPolicy network, CancellationToken ct) =>
        {
            var subscription = await db.Subscriptions.FindAsync([id], ct);
            if (subscription is null)
            {
                return Results.NotFound();
            }

            if (request.Url is not null)
            {
               
                if (await ValidateUrlAsync(request.Url, network, ct) is { } error)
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

        app.MapDelete("/subscriptions/{id:guid}", async (Guid id,  WebhooksDbContext db, CancellationToken ct) =>
        {
            var subscription = await FindSubscription(id, db, ct);
            if (subscription is null)
            {
                return Results.NotFound();
            }

            db.Subscriptions.Remove(subscription);
            await db.SaveChangesAsync(ct);

            return Results.NoContent();
        });
        app.MapGet("/subscriptions", async (Guid? cursor, int? limit, WebhooksDbContext db, CancellationToken ct) =>
        {
            IQueryable<Subscription> query = db.Subscriptions.AsNoTracking();
            if (cursor is not null)
            {
                query = query.Where(s => s.Id > cursor.Value);
            }
            var pageSize = Math.Clamp(limit ?? 20, 1, 100);

            var rows = await query
                .OrderBy(s => s.Id)
                .Take(pageSize + 1)
                .ToListAsync(ct);

            var hasMore = rows.Count > pageSize;
            var items = rows.Take(pageSize)
                .Select(s => new SubscriptionResponse(s.Id, s.Url, s.EventTypes, s.CreatedAt, s.IsActive))
                .ToList();
                
            Guid? nextCursor = hasMore ? items[^1].Id : null;

            return Results.Ok(new SubscriptionPage(items, nextCursor));
        });

        app.MapGet("/subscriptions/{id:guid}/deliveries", async (Guid id, Guid? cursor, int? limit, 
        DeliveryStatus? status, WebhooksDbContext db, CancellationToken ct) =>
        {
            if (!await db.Subscriptions.AnyAsync(s => s.Id == id, ct))
            {
                return Results.NotFound();
            }

            IQueryable<Delivery> query = db.Deliveries.AsNoTracking().Where(d => d.SubscriptionId == id);

            if (status is not null)
            {
                query = query.Where(d => d.Status == status.Value);
            }

            if (cursor is not null)
            {
                query = query.Where(d => d.Id > cursor.Value);
            }

            var pageSize = Math.Clamp(limit ?? 20, 1, 100);

            var rows = await query
                .OrderBy(d => d.Id)
                .Take(pageSize + 1)
                .Select(d => new DeliveryResponse(d.Id, d.EventId, d.SubscriptionId, d.Event.Type, d.Status,
                    d.AttemptCount, d.NextAttemptAt, d.LastAttemptAt, d.LastStatusCode, d.LastError))
                .ToListAsync(ct);

            var hasMore = rows.Count > pageSize;
            var items = rows.Take(pageSize).ToList();

            Guid? nextCursor = hasMore ? items[^1].Id : null;

            return Results.Ok(new DeliveryPage(items, nextCursor));

            
        });
    }
}