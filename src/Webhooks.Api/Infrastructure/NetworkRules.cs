using System.Net;
using System.Net.Sockets;
namespace Webhook.Api.Infrastructure;

public static class IPCheck
{
    private static readonly IPNetwork[] BlockedNetworks =
    [
        IPNetwork.Parse("0.0.0.0/8"),
        IPNetwork.Parse("10.0.0.0/8"),
        IPNetwork.Parse("100.64.0.0/10"),
        IPNetwork.Parse("127.0.0.0/8"),
        IPNetwork.Parse("169.254.0.0/16"),
        IPNetwork.Parse("172.16.0.0/12"),
        IPNetwork.Parse("192.0.0.0/24"),
        IPNetwork.Parse("192.0.2.0/24"),
        IPNetwork.Parse("192.88.99.0/24"),
        IPNetwork.Parse("192.168.0.0/16"),
        IPNetwork.Parse("198.18.0.0/15"),
        IPNetwork.Parse("198.51.100.0/24"),
        IPNetwork.Parse("203.0.113.0/24"),
        IPNetwork.Parse("224.0.0.0/3"),
    ];

    private static readonly IPNetwork GlobalUnicastV6 = IPNetwork.Parse("2000::/3");

    private static readonly IPNetwork[] BlockedNetworksV6 =
    [
        IPNetwork.Parse("2001::/23"),
        IPNetwork.Parse("2001:db8::/32"),
        IPNetwork.Parse("2002::/16"),
        IPNetwork.Parse("3fff::/20"),
    ];

    public static bool IsPublic(IPAddress ip)
    {
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();

        switch (ip.AddressFamily)
        {
            case AddressFamily.InterNetwork:
                return !BlockedNetworks.Any(n => n.Contains(ip));

            case AddressFamily.InterNetworkV6:
                return GlobalUnicastV6.Contains(ip)
                    && !BlockedNetworksV6.Any(n => n.Contains(ip));

            default:
                return false;
        }
    }
    public static async Task<IPAddress[]?> ResolvePublicIPAsync(string host, CancellationToken ct = default)
    {
        try
        {
            var addresses = await Dns.GetHostAddressesAsync(host,ct);
            return addresses.Length > 0 && addresses.All(IsPublic) ? addresses : null;
        } catch (SocketException)
        {
            return null;
        }
    }
}
