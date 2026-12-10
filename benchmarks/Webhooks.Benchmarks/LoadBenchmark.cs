using System.Diagnostics;
using System.Text;
using Npgsql;

namespace Webhooks.Benchmarks;

public static class LoadBenchmark
{
    private sealed record Scenario(string Name, Func<Random, HttpRequestMessage> CreateRequest);

    public static async Task<int> RunAsync(BenchOptions options)
    {
        var connectionString = options.Required("connection");
        var baseUrl = new Uri(options.Required("base-url"));
        var duration = TimeSpan.FromSeconds(options.GetInt("duration", 20));
        var warmup = TimeSpan.FromSeconds(options.GetInt("warmup", 5));
        var concurrency = options.GetInt("concurrency", 32);

        await WaitForApiAsync(baseUrl);
        if (options.Has("wait-for-drain"))
        {
            await WaitForDrainAsync(connectionString, TimeSpan.FromMinutes(options.GetInt("drain-timeout-minutes", 20)));
        }

        var subscriptionIds = await LoadIdsAsync(connectionString,
            """SELECT "Id" FROM "Subscriptions" WHERE "IsActive" ORDER BY "Id" LIMIT 1000""");
        var subscriptionsWithDeliveries = await LoadIdsAsync(connectionString,
            """SELECT DISTINCT "SubscriptionId" FROM "Deliveries" d JOIN "Subscriptions" s ON s."Id" = d."SubscriptionId" WHERE s."IsActive" LIMIT 1000""");
        var eventIds = await LoadIdsAsync(connectionString,
            """SELECT "Id" FROM "Events" TABLESAMPLE SYSTEM (5) LIMIT 1000""");
        var deliveryIds = await LoadIdsAsync(connectionString,
            """SELECT d."Id" FROM "Deliveries" d TABLESAMPLE SYSTEM (1) JOIN "Subscriptions" s ON s."Id" = d."SubscriptionId" WHERE s."IsActive" LIMIT 1000""");

        var scenarios = new List<Scenario>
        {
            new("GET /health", _ => new(HttpMethod.Get, "/health")),
            new("GET /subscriptions/{id}", r => new(HttpMethod.Get, $"/subscriptions/{Pick(r, subscriptionIds)}")),
            new("GET /subscriptions?limit=20&cursor", r => new(HttpMethod.Get, $"/subscriptions?limit=20&cursor={Pick(r, subscriptionIds)}")),
            new("GET /subscriptions/{id}/deliveries?limit=20", r => new(HttpMethod.Get, $"/subscriptions/{Pick(r, subscriptionsWithDeliveries)}/deliveries?limit=20")),
            new("GET /events/{id}", r => new(HttpMethod.Get, $"/events/{Pick(r, eventIds)}")),
            new("GET /deliveries/{id}", r => new(HttpMethod.Get, $"/deliveries/{Pick(r, deliveryIds)}")),
            new("POST /events (fans out to 5)", r => new(HttpMethod.Post, "/events")
            {
                Content = new StringContent($$$"""{"type":"bench.fanout","payload":{"orderId":{{{r.Next()}}}}}""", Encoding.UTF8, "application/json"),
            }),
        };

        if (options.Has("scenarios"))
        {
            var wanted = options.Required("scenarios").Split(',', StringSplitOptions.TrimEntries);
            scenarios = scenarios.Where(s => wanted.Any(w => s.Name.Contains(w, StringComparison.OrdinalIgnoreCase))).ToList();
        }

        using var client = new HttpClient(new SocketsHttpHandler
        {
            MaxConnectionsPerServer = concurrency,
            PooledConnectionLifetime = TimeSpan.FromMinutes(10),
        })
        { BaseAddress = baseUrl, Timeout = TimeSpan.FromSeconds(30) };

        Console.WriteLine($"Target {baseUrl}, {concurrency} concurrent clients, {warmup.TotalSeconds:0}s warmup + {duration.TotalSeconds:0}s measured per scenario\n");
        Console.WriteLine("| Scenario | requests | req/s | p50 ms | p95 ms | p99 ms | max ms | non-2xx | errors |");
        Console.WriteLine("|---|---|---|---|---|---|---|---|---|");

        foreach (var scenario in scenarios)
        {
            await RunScenarioAsync(client, scenario, concurrency, warmup);
            var result = await RunScenarioAsync(client, scenario, concurrency, duration);
            var sorted = result.Latencies.Order().ToList();
            Console.WriteLine($"| {scenario.Name} | {sorted.Count:N0} | {sorted.Count / result.Elapsed.TotalSeconds:N0} | " +
                $"{Stats.Ms(Stats.Percentile(sorted, 50))} | {Stats.Ms(Stats.Percentile(sorted, 95))} | {Stats.Ms(Stats.Percentile(sorted, 99))} | " +
                $"{Stats.Ms(sorted.Count > 0 ? sorted[^1] : double.NaN)} | {result.NonSuccess:N0} | {result.Errors:N0} |");
        }
        return 0;
    }

    private static async Task WaitForApiAsync(Uri baseUrl)
    {
        using var client = new HttpClient { BaseAddress = baseUrl, Timeout = TimeSpan.FromSeconds(5) };
        var deadline = DateTime.UtcNow.AddMinutes(3);
        while (true)
        {
            try
            {
                using var response = await client.GetAsync("/health");
                if (response.IsSuccessStatusCode) return;
            }
            catch (Exception) when (DateTime.UtcNow < deadline)
            {
            }
            if (DateTime.UtcNow >= deadline)
            {
                throw new TimeoutException($"API at {baseUrl} did not become healthy within 3 minutes.");
            }
            await Task.Delay(1000);
        }
    }

    private static async Task WaitForDrainAsync(string connectionString, TimeSpan timeout)
    {
        const string sql = """
            SELECT count(*) FROM "Deliveries" d JOIN "Subscriptions" s ON s."Id" = d."SubscriptionId"
            WHERE d."Status" = 'Pending' AND s."IsActive"
            """;
        var stopwatch = Stopwatch.StartNew();
        TimeSpan? lastReport = null;
        while (true)
        {
            await using var connection = new NpgsqlConnection(connectionString);
            await connection.OpenAsync();
            await using var command = new NpgsqlCommand(sql, connection);
            var pending = (long)(await command.ExecuteScalarAsync())!;
            if (pending == 0)
            {
                Console.Error.WriteLine($"API worker backlog drained after {stopwatch.Elapsed.TotalSeconds:0}s");
                return;
            }
            if (stopwatch.Elapsed >= timeout)
            {
                throw new TimeoutException($"{pending:N0} active deliveries still pending after {timeout.TotalMinutes:0} minutes.");
            }
            if (lastReport is null || stopwatch.Elapsed - lastReport >= TimeSpan.FromSeconds(10))
            {
                lastReport = stopwatch.Elapsed;
                Console.Error.WriteLine($"Waiting for the API worker backlog: {pending:N0} active deliveries pending");
            }
            await Task.Delay(2000);
        }
    }

    private static Guid Pick(Random random, IReadOnlyList<Guid> ids) => ids[random.Next(ids.Count)];

    private static async Task<List<Guid>> LoadIdsAsync(string connectionString, string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        await using var reader = await command.ExecuteReaderAsync();
        var ids = new List<Guid>();
        while (await reader.ReadAsync())
        {
            ids.Add(reader.GetGuid(0));
        }
        if (ids.Count == 0)
        {
            throw new InvalidOperationException("No ids found. Run the seed command first.");
        }
        return ids;
    }

    private sealed record ScenarioResult(List<double> Latencies, TimeSpan Elapsed, int NonSuccess, int Errors);

    private static async Task<ScenarioResult> RunScenarioAsync(HttpClient client, Scenario scenario, int concurrency, TimeSpan duration)
    {
        var deadline = Stopwatch.GetTimestamp() + (long)(duration.TotalSeconds * Stopwatch.Frequency);
        var started = Stopwatch.StartNew();

        var workers = Enumerable.Range(0, concurrency).Select(async worker =>
        {
            var random = new Random(worker + 1);
            var latencies = new List<double>();
            var nonSuccess = 0;
            var errors = 0;
            while (Stopwatch.GetTimestamp() < deadline)
            {
                using var request = scenario.CreateRequest(random);
                var start = Stopwatch.GetTimestamp();
                try
                {
                    using var response = await client.SendAsync(request, HttpCompletionOption.ResponseContentRead);
                    latencies.Add(Stopwatch.GetElapsedTime(start).TotalMilliseconds);
                    if (!response.IsSuccessStatusCode) nonSuccess++;
                }
                catch (Exception)
                {
                    errors++;
                }
            }
            return (latencies, nonSuccess, errors);
        }).ToArray();

        var results = await Task.WhenAll(workers);
        started.Stop();
        return new ScenarioResult(
            results.SelectMany(r => r.latencies).ToList(),
            started.Elapsed,
            results.Sum(r => r.nonSuccess),
            results.Sum(r => r.errors));
    }
}
