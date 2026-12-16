namespace Webhook.Api.Infrastructure;

public sealed class HookInbox(TimeProvider time)
{
    public const int MaxInboxes = 500;
    public const int MaxRequestsPerInbox = 20;
    public static readonly TimeSpan IdleLifetime = TimeSpan.FromDays(1);

    private readonly Lock _lock = new();
    private readonly Dictionary<Guid, Inbox> _inboxes = [];

    public string? GetSecret(Guid token)
    {
        lock (_lock)
        {
            return Find(token)?.Secret;
        }
    }

    public IReadOnlyList<ReceivedHook> List(Guid token)
    {
        lock (_lock)
        {
            return Find(token)?.Requests.ToList() ?? [];
        }
    }

    public void SetSecret(Guid token, string secret)
    {
        lock (_lock)
        {
            FindOrCreate(token).Secret = secret;
        }
    }

    public void Record(Guid token, ReceivedHook hook)
    {
        lock (_lock)
        {
            var requests = FindOrCreate(token).Requests;
            requests.Insert(0, hook);
            if (requests.Count > MaxRequestsPerInbox)
            {
                requests.RemoveAt(requests.Count - 1);
            }
        }
    }

    private Inbox? Find(Guid token)
    {
        RemoveExpired();
        return _inboxes.GetValueOrDefault(token);
    }

    private Inbox FindOrCreate(Guid token)
    {
        var inbox = Find(token);
        if (inbox is null)
        {
            if (_inboxes.Count >= MaxInboxes)
            {
                var leastRecent = _inboxes.MinBy(entry => entry.Value.LastActivity).Key;
                _inboxes.Remove(leastRecent);
            }

            inbox = new Inbox();
            _inboxes[token] = inbox;
        }

        inbox.LastActivity = time.GetUtcNow();
        return inbox;
    }

    private void RemoveExpired()
    {
        var cutoff = time.GetUtcNow() - IdleLifetime;
        var expired = _inboxes.Where(entry => entry.Value.LastActivity < cutoff).Select(entry => entry.Key).ToList();
        foreach (var token in expired)
        {
            _inboxes.Remove(token);
        }
    }

    private sealed class Inbox
    {
        public string? Secret { get; set; }
        public DateTimeOffset LastActivity { get; set; }
        public List<ReceivedHook> Requests { get; } = [];
    }
}
