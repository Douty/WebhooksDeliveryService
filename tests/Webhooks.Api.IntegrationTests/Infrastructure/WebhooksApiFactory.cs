using DotNet.Testcontainers.Images;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Npgsql;
using Respawn;
using Respawn.Graph;
using Testcontainers.PostgreSql;
using Webhook.Api.Infrastructure;

namespace Webhooks.Api.IntegrationTests.Infrastructure;

public sealed class WebhooksApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private static readonly string? ServiceConnectionString =
        Environment.GetEnvironmentVariable("TEST_DB_CONNECTION_STRING");

    private readonly PostgreSqlContainer? _postgres = ServiceConnectionString is null
        ? new PostgreSqlBuilder("postgres:18").WithImagePullPolicy(PullPolicy.Missing).Build()
        : null;

    private Respawner _respawner = null!;

    private string ConnectionString => ServiceConnectionString ?? _postgres!.GetConnectionString();

    public WebhookReceiver Receiver { get; } = new();

    public async ValueTask InitializeAsync()
    {
        if (_postgres is not null)
            await _postgres.StartAsync();

        await using (var scope = Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WebhooksDbContext>();
            await db.Database.MigrateAsync();
        }

        await using var connection = new NpgsqlConnection(ConnectionString);
        await connection.OpenAsync();
        _respawner = await Respawner.CreateAsync(connection, new RespawnerOptions
        {
            DbAdapter = DbAdapter.Postgres,
            SchemasToInclude = ["public"],
            TablesToIgnore = [new Table("__EFMigrationsHistory")],
        });
    }

    public async Task ResetDatabaseAsync()
    {
        await using var connection = new NpgsqlConnection(ConnectionString);
        await connection.OpenAsync();
        await _respawner.ResetAsync(connection);
        Receiver.Reset();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Webhooks", ConnectionString);

        builder.ConfigureTestServices(services =>
        {
            var worker = services.Single(d =>
                d.ServiceType == typeof(IHostedService) && d.ImplementationType == typeof(DeliveryWorker));
            services.Remove(worker);

            services.AddSingleton(Receiver);
            services.AddHttpClient("webhooks")
                .ConfigurePrimaryHttpMessageHandler(sp => new WebhookReceiverHandler(sp.GetRequiredService<WebhookReceiver>()));
        });
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        if (_postgres is not null)
            await _postgres.DisposeAsync();
    }
}
