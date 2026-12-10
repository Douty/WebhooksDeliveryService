using Webhooks.Benchmarks;

var command = args.FirstOrDefault();
var options = BenchOptions.Parse(args.Skip(1).ToArray());

await using var output = OpenOutput(options);
if (output is not null)
{
    Console.SetOut(new TeeTextWriter(Console.Out, output));
}

try
{
    return command switch
    {
        "seed" => await SeedCommand.RunAsync(options),
        "query" => await QueryBenchmark.RunAsync(options),
        "load" => await LoadBenchmark.RunAsync(options),
        "worker" => await WorkerBenchmark.RunAsync(options),
        _ => Usage(),
    };
}
catch (BenchOptionException ex)
{
    Console.Error.WriteLine(ex.Message);
    return Usage();
}

static StreamWriter? OpenOutput(BenchOptions options)
{
    if (!options.Has("output")) return null;
    var path = Path.GetFullPath(options.Required("output"));
    Directory.CreateDirectory(Path.GetDirectoryName(path)!);
    return new StreamWriter(path) { AutoFlush = true };
}

static int Usage()
{
    Console.Error.WriteLine("""
        Usage: dotnet run -c Release --project benchmarks/Webhooks.Benchmarks -- <command> [options]

          seed    --connection <cs> [--reset] [--subscriptions 10000] [--inactive-fraction 0.1] [--fanout 5]
                  [--events 200000] [--done 900000] [--pending-active 50000] [--pending-inactive 50000] [--random-seed 0.42]
          query   --connection <cs> [--iterations 50] [--warmup 5]
          load    --connection <cs> --base-url <url> [--duration 20] [--warmup 5] [--concurrency 32] [--scenarios a,b]
                  [--wait-for-drain] [--drain-timeout-minutes 20]
          worker  --connection <cs> [--deliveries 20000] [--subscriptions 100] [--receiver-latency-ms 0]

        Every command also accepts --output <file> to save what it prints.
        """);
    return 1;
}
