using System.Text;
using System.Text.Json;


namespace Webhook.Api.Infrastructure;



public class DeliverySender(IHttpClientFactory httpClientFactory)
{
   
    public async Task SendAsync(Delivery delivery, CancellationToken ct)
    {
        var payload = JsonSerializer.Deserialize<JsonElement>(delivery.Event.Payload);
        var body = JsonSerializer.Serialize(new
        {
            type = delivery.Event.Type,
            timestamp = delivery.Event.CreatedAt,
            data = payload
        });
        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var signature = WebhookSigner.Sign(delivery.Subscription.Secret, 
                                        delivery.Id.ToString(), timestamp, body);

        var content = new StringContent(body, Encoding.UTF8, "application/json");


        var client = httpClientFactory.CreateClient("webhooks");

        using var request = new HttpRequestMessage(HttpMethod.Post, delivery.Subscription.Url)
        {
            Content = content
        };
        request.Headers.Add("webhook-id", delivery.Id.ToString());
        request.Headers.Add("webhook-timestamp", timestamp.ToString());
        request.Headers.Add("webhook-signature", signature);

        try
        {
            using var response = await client.SendAsync(request, ct);
            delivery.LastStatusCode = (int)response.StatusCode;
            delivery.LastError = null;
            delivery.Status = response.IsSuccessStatusCode ? DeliveryStatus.Succeeded : DeliveryStatus.Failed;
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            delivery.LastStatusCode = null;
            delivery.LastError = "Request timed out";
            delivery.Status = DeliveryStatus.Failed;
        }
        catch (HttpRequestException)
        {
            delivery.LastStatusCode = null;
            delivery.LastError = "Connection failed";
            delivery.Status = DeliveryStatus.Failed;
        }
        delivery.AttemptCount++;
        delivery.LastAttemptAt = DateTimeOffset.UtcNow;

    }
}