using System.Diagnostics;
using System.Text;
using System.Text.Json;


namespace Webhook.Api.Infrastructure;



public class DeliverySender(IHttpClientFactory httpClientFactory)
{
    public const int MaxResponseBodyBytes = 4 * 1024;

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

        delivery.LastRequestHeaders = string.Join('\n',
            request.Headers.Select(header => $"{header.Key}: {string.Join(", ", header.Value)}"));
        delivery.LastRequestBody = body;
        delivery.LastResponseBody = null;
        delivery.LastDurationMs = null;
        var startedAt = Stopwatch.GetTimestamp();

        try
        {
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            delivery.LastDurationMs = (int)Stopwatch.GetElapsedTime(startedAt).TotalMilliseconds;
            delivery.LastStatusCode = (int)response.StatusCode;
            delivery.LastError = null;
            delivery.Status = response.IsSuccessStatusCode ? DeliveryStatus.Succeeded : DeliveryStatus.Failed;
            delivery.LastResponseBody = await ReadResponseBodyAsync(response.Content, ct);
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
        var attemptedAt = DateTimeOffset.UtcNow;
        delivery.AttemptCount++;
        delivery.LastAttemptAt = attemptedAt;

        if (delivery.Status == DeliveryStatus.Failed
            && RetryPolicy.NextDelay(delivery.AttemptCount, delivery.LastStatusCode) is { } delay)
        {
            delivery.Status = DeliveryStatus.Pending;
            delivery.NextAttemptAt = attemptedAt + delay;
        }

    }

    private static async Task<string?> ReadResponseBodyAsync(HttpContent content, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(5));
        var buffer = new byte[MaxResponseBodyBytes];
        try
        {
            await using var stream = await content.ReadAsStreamAsync(timeout.Token);
            var length = await stream.ReadAtLeastAsync(buffer, buffer.Length, throwOnEndOfStream: false, timeout.Token);
            return Encoding.UTF8.GetString(buffer, 0, length).Replace("\0", "");
        }
        catch (Exception)
        {
            return null;
        }
    }
}
