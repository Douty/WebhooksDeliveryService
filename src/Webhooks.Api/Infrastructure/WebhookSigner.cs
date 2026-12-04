

using System.Security.Cryptography;
using System.Text;

namespace Webhook.Api.Infrastructure;
public static class WebhookSigner
{
    public static string Sign(string secretHex, string msgId, long timestamp, string body)
    {
        var key = Convert.FromHexString(secretHex);
        var content = Encoding.UTF8.GetBytes($"{msgId}.{timestamp}.{body}");
        var hash = HMACSHA256.HashData(key,content);

        return "v1,"+ Convert.ToBase64String(hash);
    }
}

