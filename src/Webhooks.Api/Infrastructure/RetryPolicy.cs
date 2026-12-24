namespace Webhook.Api.Infrastructure;

public static class RetryPolicy
{
    private static readonly TimeSpan[] Delays =
        [TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(15), TimeSpan.FromSeconds(60)];

    public static readonly int MaxAttempts = Delays.Length + 1;

    public static TimeSpan? NextDelay(int attemptCount, int? statusCode)
    {
        if (attemptCount >= MaxAttempts || !IsTemporary(statusCode))
        {
            return null;
        }
        var jitter = 0.8 + Random.Shared.NextDouble() * 0.4;
        return Delays[attemptCount - 1] * jitter;
    }

    private static bool IsTemporary(int? statusCode) => statusCode is null or 408 or 429 or >= 500;
}
