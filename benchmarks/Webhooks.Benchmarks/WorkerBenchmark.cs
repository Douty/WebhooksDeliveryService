using System.Diagnostics;
using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Npgsql;
using Webhook.Api.Infrastructure;

namespace Webhooks.Benchmarks;

public static class WorkerBenchmark
{
    private const string SeedSql = """
        INSERT INTO "Subscriptions" ("Id", "Url", "Secret", "EventTypes", "CreatedAt", "IsActive")
        SELECT uuidv7(), 'https://worker-' || g || '.invalid/hook', upper(md5(random()::text) || md5(random()::text)),
               ARRAY['bench.worker'], now(), true
        FROM generate_series(1, @subscriptions) g;

        INSERT INTO "Events" ("Id", "Type", "Payload", "CreatedAt")
        VALUES (uuidv7(), 'bench.worker', '{"orderId": 1, "total": 42.5}', now());

        INSERT INTO "Deliveries" ("Id", "EventId", "SubscriptionId", "Status", "AttemptCount", "NextAttemptAt")
        SELECT uuidv7(), (SELECT "Id" FROM "Events" LIMIT 1), s."Id", 'Pending', 0, now() - interval '1 minute'
        FROM generate_series(1, @deliveries) g
        JOIN (SELECT "Id", row_number() OVER (ORDER BY "Id") AS rn FROM "Subscriptions") s
          ON s.rn = 1 + (g % @subscriptions);

        ANALYZE;
        """;

    public static async Task<int> RunAsync(BenchOptions options)
    {
        var builder = new NpgsqlConnectionStringBuilder(options.Required("connection"));
        builder.Database += "_worker";
        var connectionString = builder.ConnectionString;
        var deliveries = options.GetInt("deliveries", 20_000);
        var subscriptions = options.GetInt("subscriptions", 100);
        var receiverLatency = TimeSpan.FromMilliseconds(options.GetInt("receiver-latency-ms", 0));

        await using (var db = Db.Create(connectionString))
        {
            await db.Database.EnsureDeletedAsync();
            await db.Database.MigrateAsync();
        }
        await using (var connection = new NpgsqlConnection(connectionString))
        {
            await connection.OpenAsync();
            await using var command = new NpgsqlCommand(SeedSql, connection) { CommandTimeout = 0 };
            command.Parameters.AddWithValue("subscriptions", subscriptions);
            command.Parameters.AddWithValue("deliveries", deliveries);
            await command.ExecuteNonQueryAsync();
        }

        var services = new ServiceCollection();
        services.AddLogging(logging => logging.AddConsole().SetMinimumLevel(LogLevel.Warning));
        services.AddDbContext<WebhooksDbContext>(o => o.UseNpgsql(connectionString));
        services.AddHttpClient("webhooks").ConfigurePrimaryHttpMessageHandler(() => new FakeReceiver(receiverLatency));
        services.AddScoped<DeliverySender>();
        await using var provider = services.BuildServiceProvider();

        Console.WriteLine($"Draining {deliveries:N0} pending deliveries across {subscriptions} subscriptions, receiver latency {receiverLatency.TotalMilliseconds:0} ms");

        using var worker = ActivatorUtilities.CreateInstance<DeliveryWorker>(provider);
        var stopwatch = Stopwatch.StartNew();
        await worker.StartAsync(CancellationToken.None);

        long remaining;
        var lastReport = TimeSpan.Zero;
        do
        {
            await Task.Delay(100);
            remaining = await CountPendingAsync(connectionString);
            if (stopwatch.Elapsed - lastReport >= TimeSpan.FromSeconds(5))
            {
                lastReport = stopwatch.Elapsed;
                Console.WriteLine($"  {stopwatch.Elapsed.TotalSeconds,6:0.0}s  {deliveries - remaining,8:N0} sent");
            }
        } while (remaining > 0);

        stopwatch.Stop();
        await worker.StopAsync(CancellationToken.None);

        Console.WriteLine();
        Console.WriteLine("| deliveries | receiver latency ms | total s | deliveries/s | ms per delivery |");
        Console.WriteLine("|---|---|---|---|---|");
        Console.WriteLine($"| {deliveries:N0} | {receiverLatency.TotalMilliseconds:0} | {stopwatch.Elapsed.TotalSeconds:0.00} | " +
            $"{deliveries / stopwatch.Elapsed.TotalSeconds:N0} | {Stats.Ms(stopwatch.Elapsed.TotalMilliseconds / deliveries)} |");
        return 0;
    }

    private static async Task<long> CountPendingAsync(string connectionString)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand("""SELECT count(*) FROM "Deliveries" WHERE "Status" = 'Pending'""", connection);
        return (long)(await command.ExecuteScalarAsync())!;
    }

    private sealed class FakeReceiver(TimeSpan latency) : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (request.Content is not null)
            {
                await request.Content.ReadAsByteArrayAsync(cancellationToken);
            }
            if (latency > TimeSpan.Zero)
            {
                await Task.Delay(latency, cancellationToken);
            }
            return new HttpResponseMessage(HttpStatusCode.OK);
        }
    }
}
