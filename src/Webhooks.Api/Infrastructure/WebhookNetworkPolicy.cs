using System.Net;
using System.Net.Sockets;

namespace Webhook.Api.Infrastructure;

public sealed record WebhookNetworkPolicy(bool AllowLoopback)
{
    public static readonly WebhookNetworkPolicy Strict = new(AllowLoopback: false);

    public bool IsAllowed(IPAddress ip) =>
        IPCheck.IsPublic(ip) || (AllowLoopback && IPAddress.IsLoopback(ip));

    public bool AllowsLoopbackUrl(Uri uri) =>
        AllowLoopback && uri.IsLoopback
            && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);

    public async Task<IPAddress[]?> ResolveAsync(string host, CancellationToken ct = default)
    {
        try
        {
            var addresses = await Dns.GetHostAddressesAsync(host, ct);
            return addresses.Length > 0 && addresses.All(IsAllowed) ? addresses : null;
        }
        catch (SocketException)
        {
            return null;
        }
    }
}
