using System.Diagnostics;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Webhook.Api.Infrastructure;

namespace Webhooks.Benchmarks;

public static partial class QueryBenchmark
{
    private const int BatchSize = 20;

    private static IQueryable<Delivery> Previous(WebhooksDbContext db, DateTimeOffset now) =>
        db.Deliveries
            .Include(d => d.Event)
            .Include(d => d.Subscription)
            .Where(d => d.Status == DeliveryStatus.Pending && now >= d.NextAttemptAt)
            .OrderBy(d => d.Subscription.IsActive)
            .Take(BatchSize);

    private static IQueryable<Delivery> Current(WebhooksDbContext db, DateTimeOffset now) =>
        db.Deliveries
            .Include(d => d.Event)
            .Include(d => d.Subscription)
            .Where(d => d.Status == DeliveryStatus.Pending && now >= d.NextAttemptAt && d.Subscription.IsActive)
            .OrderBy(d => d.NextAttemptAt)
            .Take(BatchSize);

    public static async Task<int> RunAsync(BenchOptions options)
    {
        var connectionString = options.Required("connection");
        var iterations = options.GetInt("iterations", 50);
        var warmup = options.GetInt("warmup", 5);

        var cases = new (string Name, Func<WebhooksDbContext, DateTimeOffset, IQueryable<Delivery>> Query)[]
        {
            ("previous: no IsActive filter, ORDER BY IsActive", Previous),
            ("current: IsActive filter, ORDER BY NextAttemptAt", Current),
        };

        Console.WriteLine($"Worker due-deliveries query, batch {BatchSize}, {warmup} warmup + {iterations} measured runs each\n");
        Console.WriteLine("| Query | min ms | median ms | p95 ms | max ms | mean ms | rows for inactive subs |");
        Console.WriteLine("|---|---|---|---|---|---|---|");

        var plans = new List<string>();
        foreach (var (name, query) in cases)
        {
            var timings = new List<double>();
            var inactiveRows = 0;
            for (var i = 0; i < warmup + iterations; i++)
            {
                await using var db = Db.Create(connectionString);
                await db.Database.OpenConnectionAsync();
                var stopwatch = Stopwatch.StartNew();
                var rows = await query(db, DateTimeOffset.UtcNow).ToListAsync();
                stopwatch.Stop();
                if (i >= warmup)
                {
                    timings.Add(stopwatch.Elapsed.TotalMilliseconds);
                    inactiveRows = rows.Count(r => !r.Subscription.IsActive);
                }
            }
            timings.Sort();
            Console.WriteLine($"| {name} | {Stats.Ms(timings[0])} | {Stats.Ms(Stats.Percentile(timings, 50))} | {Stats.Ms(Stats.Percentile(timings, 95))} | {Stats.Ms(timings[^1])} | {Stats.Ms(timings.Average())} | {inactiveRows} of {BatchSize} |");

            await using var planDb = Db.Create(connectionString);
            plans.Add($"### {name}\n\n```\n{await ExplainAsync(connectionString, query(planDb, DateTimeOffset.UtcNow).ToQueryString())}\n```");
        }

        Console.WriteLine();
        Console.WriteLine(string.Join("\n\n", plans));
        return 0;
    }

    private static async Task<string> ExplainAsync(string connectionString, string queryString)
    {
        var lines = queryString.Split('\n');
        var sql = string.Join('\n', lines.Where(l => !l.StartsWith("--")));

        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand("EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) " + sql, connection);
        foreach (var match in lines.Select(l => ParameterLine().Match(l)).Where(m => m.Success))
        {
            var value = match.Groups["value"].Value;
            command.Parameters.AddWithValue(match.Groups["name"].Value,
                int.TryParse(value, out var number) ? number : DateTimeOffset.UtcNow);
        }

        var plan = new List<string>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            plan.Add(reader.GetString(0));
        }
        return sql.Trim() + "\n\n" + string.Join('\n', plan);
    }

    [GeneratedRegex(@"^-- @(?<name>\w+)='(?<value>[^']*)'")]
    private static partial Regex ParameterLine();
}
