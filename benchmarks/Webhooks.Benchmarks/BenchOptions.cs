using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Webhook.Api.Infrastructure;

namespace Webhooks.Benchmarks;

public sealed class BenchOptionException(string message) : Exception(message);

public sealed class BenchOptions
{
    private readonly Dictionary<string, string?> _values = new(StringComparer.OrdinalIgnoreCase);

    public static BenchOptions Parse(string[] args)
    {
        var options = new BenchOptions();
        for (var i = 0; i < args.Length; i++)
        {
            if (!args[i].StartsWith("--"))
            {
                throw new BenchOptionException($"Unexpected argument '{args[i]}'.");
            }
            var key = args[i][2..];
            var hasValue = i + 1 < args.Length && !args[i + 1].StartsWith("--");
            options._values[key] = hasValue ? args[++i] : null;
        }
        return options;
    }

    public bool Has(string key) => _values.ContainsKey(key);

    public string Required(string key) =>
        _values.TryGetValue(key, out var value) && value is not null
            ? value
            : throw new BenchOptionException($"Missing --{key}.");

    public string Get(string key, string fallback) =>
        _values.TryGetValue(key, out var value) && value is not null ? value : fallback;

    public int GetInt(string key, int fallback) =>
        int.Parse(Get(key, fallback.ToString(CultureInfo.InvariantCulture)), CultureInfo.InvariantCulture);

    public double GetDouble(string key, double fallback) =>
        double.Parse(Get(key, fallback.ToString(CultureInfo.InvariantCulture)), CultureInfo.InvariantCulture);
}

public static class Db
{
    public static WebhooksDbContext Create(string connectionString) =>
        new(new DbContextOptionsBuilder<WebhooksDbContext>().UseNpgsql(connectionString).Options);
}

public static class Stats
{
    public static double Percentile(IReadOnlyList<double> sorted, double p)
    {
        if (sorted.Count == 0) return double.NaN;
        var rank = (int)Math.Ceiling(p / 100.0 * sorted.Count) - 1;
        return sorted[Math.Clamp(rank, 0, sorted.Count - 1)];
    }

    public static string Ms(double value) => value.ToString("0.00", CultureInfo.InvariantCulture);
}
