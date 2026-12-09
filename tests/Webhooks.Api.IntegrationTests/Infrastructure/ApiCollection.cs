namespace Webhooks.Api.IntegrationTests.Infrastructure;

[CollectionDefinition(Name)]
public sealed class ApiCollection : ICollectionFixture<WebhooksApiFactory>
{
    public const string Name = "Api";
}
