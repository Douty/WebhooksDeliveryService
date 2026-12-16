using Webhook.Api.Infrastructure;
using Webhooks.Api.UnitTests.TestDoubles;

namespace Webhooks.Api.UnitTests.Infrastructure;

public class HookInboxTests
{
    private const string Secret = "0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF";

    private readonly ManualTimeProvider _time = new(DateTimeOffset.FromUnixTimeSeconds(1_700_000_000));
    private readonly HookInbox _inbox;

    public HookInboxTests()
    {
        _inbox = new HookInbox(_time);
    }

    private ReceivedHook Hook(string body = "{}") =>
        new(Guid.CreateVersion7(), _time.GetUtcNow(), "msg_1", "order.created", SignatureCheck.NoSecret, body);

    [Fact]
    public void UnknownTokens_HaveNoSecretAndNoRequests()
    {
        var token = Guid.NewGuid();

        Assert.Null(_inbox.GetSecret(token));
        Assert.Empty(_inbox.List(token));
    }

    [Fact]
    public void SetSecret_IsKeptPerToken()
    {
        var token = Guid.NewGuid();

        _inbox.SetSecret(token, Secret);

        Assert.Equal(Secret, _inbox.GetSecret(token));
        Assert.Null(_inbox.GetSecret(Guid.NewGuid()));
    }

    [Fact]
    public void Record_ListsNewestFirstAndKeepsOnlyTheLatest()
    {
        var token = Guid.NewGuid();
        for (var i = 0; i < HookInbox.MaxRequestsPerInbox + 5; i++)
        {
            _inbox.Record(token, Hook($"{{\"n\":{i}}}"));
        }

        var requests = _inbox.List(token);

        Assert.Equal(HookInbox.MaxRequestsPerInbox, requests.Count);
        Assert.Equal($"{{\"n\":{HookInbox.MaxRequestsPerInbox + 4}}}", requests[0].Body);
    }

    [Fact]
    public void Inboxes_ExpireAfterBeingIdleForTheLifetime()
    {
        var token = Guid.NewGuid();
        _inbox.SetSecret(token, Secret);
        _inbox.Record(token, Hook());

        _time.Advance(HookInbox.IdleLifetime + TimeSpan.FromSeconds(1));

        Assert.Null(_inbox.GetSecret(token));
        Assert.Empty(_inbox.List(token));
    }

    [Fact]
    public void Activity_KeepsAnInboxAlive()
    {
        var token = Guid.NewGuid();
        _inbox.SetSecret(token, Secret);

        _time.Advance(HookInbox.IdleLifetime - TimeSpan.FromMinutes(1));
        _inbox.Record(token, Hook());
        _time.Advance(TimeSpan.FromMinutes(2));

        Assert.Equal(Secret, _inbox.GetSecret(token));
    }

    [Fact]
    public void WhenFull_TheLeastRecentlyUsedInboxMakesRoom()
    {
        var tokens = Enumerable.Range(0, HookInbox.MaxInboxes).Select(_ => Guid.NewGuid()).ToList();
        foreach (var token in tokens)
        {
            _inbox.SetSecret(token, Secret);
            _time.Advance(TimeSpan.FromSeconds(1));
        }

        _inbox.SetSecret(Guid.NewGuid(), Secret);

        Assert.Null(_inbox.GetSecret(tokens[0]));
        Assert.Equal(Secret, _inbox.GetSecret(tokens[1]));
    }
}
