using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Webhooks.Benchmarks;

public static class SeedCommand
{
    private const string Sql = """
        SELECT setseed(@seed);

        INSERT INTO "Subscriptions" ("Id", "Url", "Secret", "EventTypes", "CreatedAt", "IsActive")
        SELECT uuidv7(), 'https://sub-' || g || '.invalid/hook', upper(md5(random()::text) || md5(random()::text)),
               ARRAY['type.' || (g % 20)], now() - make_interval(secs => g), random() >= @inactiveFraction
        FROM generate_series(1, @subscriptions) g;

        INSERT INTO "Subscriptions" ("Id", "Url", "Secret", "EventTypes", "CreatedAt", "IsActive")
        SELECT uuidv7(), 'https://fanout-' || g || '.invalid/hook', upper(md5(random()::text) || md5(random()::text)),
               ARRAY['bench.fanout'], now(), true
        FROM generate_series(1, @fanout) g;

        INSERT INTO "Events" ("Id", "Type", "Payload", "CreatedAt")
        SELECT uuidv7(), 'type.' || (g % 20),
               jsonb_build_object('orderId', g, 'total', round((random() * 500)::numeric, 2)),
               now() - make_interval(secs => @events - g)
        FROM generate_series(1, @events) g;

        CREATE TEMP TABLE bench_all AS
            SELECT "Id", row_number() OVER (ORDER BY "Id") AS rn FROM "Subscriptions" WHERE NOT ('bench.fanout' = ANY ("EventTypes"));
        CREATE TEMP TABLE bench_active AS
            SELECT "Id", row_number() OVER (ORDER BY "Id") AS rn FROM "Subscriptions" WHERE "IsActive" AND NOT ('bench.fanout' = ANY ("EventTypes"));
        CREATE TEMP TABLE bench_inactive AS
            SELECT "Id", row_number() OVER (ORDER BY "Id") AS rn FROM "Subscriptions" WHERE NOT "IsActive";
        CREATE TEMP TABLE bench_events AS
            SELECT "Id", row_number() OVER (ORDER BY "Id") AS rn FROM "Events";
        CREATE INDEX ON bench_all (rn);
        CREATE INDEX ON bench_active (rn);
        CREATE INDEX ON bench_inactive (rn);
        CREATE INDEX ON bench_events (rn);

        INSERT INTO "Deliveries" ("Id", "EventId", "SubscriptionId", "Status", "AttemptCount", "NextAttemptAt", "LastAttemptAt", "LastStatusCode", "LastError")
        SELECT uuidv7(), e."Id", s."Id",
               CASE WHEN x.r < 0.85 THEN 'Succeeded' ELSE 'Failed' END, 1, x.t, x.t,
               CASE WHEN x.r < 0.85 THEN 200 ELSE 503 END, NULL
        FROM (SELECT random() AS r,
                     1 + floor(random() * (SELECT count(*) FROM bench_all))::bigint AS srn,
                     1 + floor(random() * (SELECT count(*) FROM bench_events))::bigint AS ern,
                     now() - random() * interval '30 days' AS t
              FROM generate_series(1, @done)) x
        JOIN bench_all s ON s.rn = x.srn
        JOIN bench_events e ON e.rn = x.ern;

        INSERT INTO "Deliveries" ("Id", "EventId", "SubscriptionId", "Status", "AttemptCount", "NextAttemptAt")
        SELECT uuidv7(), e."Id", s."Id", 'Pending', 0, x.t
        FROM (SELECT 1 + floor(random() * (SELECT count(*) FROM bench_active))::bigint AS srn,
                     1 + floor(random() * (SELECT count(*) FROM bench_events))::bigint AS ern,
                     now() - random() * interval '1 hour' AS t
              FROM generate_series(1, @pendingActive)) x
        JOIN bench_active s ON s.rn = x.srn
        JOIN bench_events e ON e.rn = x.ern;

        INSERT INTO "Deliveries" ("Id", "EventId", "SubscriptionId", "Status", "AttemptCount", "NextAttemptAt")
        SELECT uuidv7(), e."Id", s."Id", 'Pending', 0, x.t
        FROM (SELECT 1 + floor(random() * (SELECT count(*) FROM bench_inactive))::bigint AS srn,
                     1 + floor(random() * (SELECT count(*) FROM bench_events))::bigint AS ern,
                     now() - random() * interval '1 hour' AS t
              FROM generate_series(1, @pendingInactive)) x
        JOIN bench_inactive s ON s.rn = x.srn
        JOIN bench_events e ON e.rn = x.ern;

        ANALYZE "Subscriptions";
        ANALYZE "Events";
        ANALYZE "Deliveries";
        """;

    public static async Task<int> RunAsync(BenchOptions options)
    {
        var connectionString = options.Required("connection");

        await using (var db = Db.Create(connectionString))
        {
            if (options.Has("reset"))
            {
                await db.Database.EnsureDeletedAsync();
            }
            await db.Database.MigrateAsync();
            if (await db.Subscriptions.AnyAsync())
            {
                Console.Error.WriteLine("Database already has data. Pass --reset to drop and recreate it.");
                return 1;
            }
        }

        var stopwatch = Stopwatch.StartNew();
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(Sql, connection) { CommandTimeout = 0 };
        command.Parameters.AddWithValue("seed", options.GetDouble("random-seed", 0.42));
        command.Parameters.AddWithValue("inactiveFraction", options.GetDouble("inactive-fraction", 0.1));
        command.Parameters.AddWithValue("subscriptions", options.GetInt("subscriptions", 10_000));
        command.Parameters.AddWithValue("fanout", options.GetInt("fanout", 5));
        command.Parameters.AddWithValue("events", options.GetInt("events", 200_000));
        command.Parameters.AddWithValue("done", options.GetInt("done", 900_000));
        command.Parameters.AddWithValue("pendingActive", options.GetInt("pending-active", 50_000));
        command.Parameters.AddWithValue("pendingInactive", options.GetInt("pending-inactive", 50_000));
        await command.ExecuteNonQueryAsync();

        Console.WriteLine($"Seeded in {stopwatch.Elapsed.TotalSeconds:0.0}s");
        await using var counts = new NpgsqlCommand("""
            SELECT 'Subscriptions (active)', count(*) FROM "Subscriptions" WHERE "IsActive"
            UNION ALL SELECT 'Subscriptions (inactive)', count(*) FROM "Subscriptions" WHERE NOT "IsActive"
            UNION ALL SELECT 'Events', count(*) FROM "Events"
            UNION ALL SELECT 'Deliveries ' || d."Status" || CASE WHEN d."Status" = 'Pending' THEN CASE WHEN s."IsActive" THEN ' (active sub)' ELSE ' (inactive sub)' END ELSE '' END, count(*)
                FROM "Deliveries" d JOIN "Subscriptions" s ON s."Id" = d."SubscriptionId"
                GROUP BY 1
            ORDER BY 1
            """, connection);
        await using var reader = await counts.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            Console.WriteLine($"  {reader.GetString(0),-36} {reader.GetInt64(1),10:N0}");
        }
        return 0;
    }
}
