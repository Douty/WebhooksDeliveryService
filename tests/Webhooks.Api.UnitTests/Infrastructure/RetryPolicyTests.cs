using Webhook.Api.Infrastructure;

namespace Webhooks.Api.UnitTests.Infrastructure;

public class RetryPolicyTests
{
    [Theory]
    [InlineData(1, 5)]
    [InlineData(2, 15)]
    [InlineData(3, 60)]
    public void NextDelay_GrowsWithEachAttempt(int attemptCount, int seconds)
    {
        for (var i = 0; i < 100; i++)
        {
            var delay = RetryPolicy.NextDelay(attemptCount, 503);

            Assert.NotNull(delay);
            Assert.InRange(delay.Value.TotalSeconds, seconds * 0.8, seconds * 1.2);
        }
    }

    [Fact]
    public void NextDelay_GivesUp_AfterTheLastAttempt() =>
        Assert.Null(RetryPolicy.NextDelay(RetryPolicy.MaxAttempts, 503));

    [Theory]
    [InlineData(null)]
    [InlineData(408)]
    [InlineData(429)]
    [InlineData(500)]
    [InlineData(504)]
    public void NextDelay_RetriesTemporaryFailures(int? statusCode) =>
        Assert.NotNull(RetryPolicy.NextDelay(1, statusCode));

    [Theory]
    [InlineData(301)]
    [InlineData(400)]
    [InlineData(401)]
    [InlineData(404)]
    [InlineData(410)]
    public void NextDelay_DoesNotRetryPermanentFailures(int statusCode) =>
        Assert.Null(RetryPolicy.NextDelay(1, statusCode));
}
