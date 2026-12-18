using System.Net.Sockets;
namespace Webhook.Api.Infrastructure;

public static class WebhookHttpHandler
{
    public static SocketsHttpHandler Create() => Create(WebhookNetworkPolicy.Strict);

    public static SocketsHttpHandler Create(WebhookNetworkPolicy policy) => new()
    {
        AllowAutoRedirect = false,
        UseProxy = false,
        PooledConnectionLifetime = TimeSpan.FromMinutes(2),
        ConnectTimeout = TimeSpan.FromSeconds(5),
        ConnectCallback = (context, ct) => ConnectAsync(policy, context, ct)
    };

    private static async ValueTask<Stream> ConnectAsync(
        WebhookNetworkPolicy policy, SocketsHttpConnectionContext context, CancellationToken ct)
    {
        var host = context.DnsEndPoint.Host;


        var addresses = await policy.ResolveAsync(host, ct)
            ?? throw new HttpRequestException($"Blocked: '{host}' does not resolve to an allowed address.");


        var socket = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
        try
        {
            await socket.ConnectAsync(addresses, context.DnsEndPoint.Port, ct);
            return new NetworkStream(socket, ownsSocket: true);
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    }
}