using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.AspNetCore.Hosting;
using Webhook.Api.DTOs;
using Webhook.Api.Infrastructure;
using Webhooks.Api.IntegrationTests.Infrastructure;

namespace Webhooks.Api.IntegrationTests.Endpoints;

[Collection(ApiCollection.Name)]
public class HookEndpointsTests(WebhooksApiFactory factory) : IntegrationTestBase(factory)
{
    private const string Secret = "0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF";
    private const string Body = "{\"type\":\"order.created\",\"data\":{\"orderId\":1}}";

    private Task<HttpResponseMessage> DeliverAsync(Guid token, string secret = Secret, string body = Body)
    {
        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var request = new HttpRequestMessage(HttpMethod.Post, $"/hooks/{token}")
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json"),
        };
        request.Headers.Add("webhook-id", "msg_1");
        request.Headers.Add("webhook-timestamp", timestamp.ToString());
        request.Headers.Add("webhook-signature", WebhookSigner.Sign(secret, "msg_1", timestamp, body));
        return Client.SendAsync(request, Ct);
    }

    private async Task<List<ReceivedHook>> ListAsync(Guid token)
    {
        var response = await Client.GetAsync($"/hooks/{token}/requests", Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.ReadAsAsync<List<ReceivedHook>>();
    }

    [Fact]
    public async Task Receive_Accepts_AndRecordsAsUnchecked_WhenNoSecretIsSet()
    {
        var token = Guid.NewGuid();

        var response = await DeliverAsync(token);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var received = Assert.Single(await ListAsync(token));
        Assert.Equal(SignatureCheck.NoSecret, received.Signature);
        Assert.Equal("order.created", received.EventType);
        Assert.Equal("msg_1", received.MessageId);
        Assert.Equal(Body, received.Body);
    }

    [Fact]
    public async Task Receive_Verifies_WithTheSavedSecret()
    {
        var token = Guid.NewGuid();
        var saved = await Client.PutAsJsonAsync($"/hooks/{token}/secret", new { secret = Secret }, Ct);
        Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);

        var response = await DeliverAsync(token);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(SignatureCheck.Verified, Assert.Single(await ListAsync(token)).Signature);
    }

    [Fact]
    public async Task Receive_Returns401_WhenSignedWithAnotherSecret()
    {
        var token = Guid.NewGuid();
        await Client.PutAsJsonAsync($"/hooks/{token}/secret", new { secret = Secret }, Ct);

        var response = await DeliverAsync(token, secret: new string('A', 64));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(SignatureCheck.InvalidSignature, Assert.Single(await ListAsync(token)).Signature);
    }

    [Fact]
    public async Task Receive_Returns413_ForBodiesOverTheLimit()
    {
        var token = Guid.NewGuid();
        var body = new string('x', HookEndpoints.MaxBodyBytes + 1);

        var response = await DeliverAsync(token, body: body);

        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
        Assert.Empty(await ListAsync(token));
    }

    [Theory]
    [InlineData("too-short")]
    [InlineData("GGGG456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF")]
    public async Task SetSecret_Returns400_ForSomethingThatIsNotASigningSecret(string secret)
    {
        var response = await Client.PutAsJsonAsync($"/hooks/{Guid.NewGuid()}/secret", new { secret }, Ct);

        await response.AssertValidationProblemAsync("Secret");
    }

    [Fact]
    public async Task Settings_ReturnsNoBaseUrl_WhenNotConfigured()
    {
        var response = await Client.GetAsync("/hooks/settings", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Null((await response.ReadAsAsync<HookSettingsResponse>()).BaseUrl);
    }

    [Fact]
    public async Task Settings_ReturnsTheConfiguredBaseUrl()
    {
        using var configured = Factory.WithWebHostBuilder(builder =>
            builder.UseSetting("Hooks:BaseUrl", "http://localhost:8080"));
        using var client = configured.CreateClient();

        var response = await client.GetAsync("/hooks/settings", Ct);

        Assert.Equal("http://localhost:8080", (await response.ReadAsAsync<HookSettingsResponse>()).BaseUrl);
    }

    [Fact]
    public async Task Receive_RespondsWithAReceipt_ForAcceptedAndRejectedHooks()
    {
        var token = Guid.NewGuid();
        await Client.PutAsJsonAsync($"/hooks/{token}/secret", new { secret = Secret }, Ct);

        var accepted = await DeliverAsync(token);
        var rejected = await DeliverAsync(token, secret: new string('A', 64));

        Assert.Equal(new HookReceipt(true, SignatureCheck.Verified), await accepted.ReadAsAsync<HookReceipt>());
        Assert.Equal(new HookReceipt(false, SignatureCheck.InvalidSignature), await rejected.ReadAsAsync<HookReceipt>());
    }
}
