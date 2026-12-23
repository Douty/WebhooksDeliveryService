using System.Collections.Concurrent;
using System.Net;

namespace Webhooks.Api.IntegrationTests.Infrastructure;

public sealed class WebhookReceiver
{
    private readonly ConcurrentQueue<ReceivedWebhook> _received = new();

    public HttpStatusCode ResponseStatus { get; set; } = HttpStatusCode.OK;

    public string ResponseBody { get; set; } = "";

    public Func<HttpRequestMessage, CancellationToken, Task>? BeforeResponse { get; set; }

    public IReadOnlyList<ReceivedWebhook> Received => [.. _received];

    public void Reset()
    {
        _received.Clear();
        ResponseStatus = HttpStatusCode.OK;
        ResponseBody = "";
        BeforeResponse = null;
    }

    internal async Task<HttpResponseMessage> HandleAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var body = request.Content is null ? "" : await request.Content.ReadAsStringAsync(ct);
        var headers = request.Headers.ToDictionary(h => h.Key, h => string.Join(",", h.Value), StringComparer.OrdinalIgnoreCase);
        _received.Enqueue(new ReceivedWebhook(request.RequestUri!, headers, body));
        if (BeforeResponse is not null)
        {
            await BeforeResponse(request, ct);
        }
        return new HttpResponseMessage(ResponseStatus) { Content = new StringContent(ResponseBody) };
    }
}

public sealed record ReceivedWebhook(Uri Url, IReadOnlyDictionary<string, string> Headers, string Body);

internal sealed class WebhookReceiverHandler(WebhookReceiver receiver) : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
        receiver.HandleAsync(request, cancellationToken);
}
