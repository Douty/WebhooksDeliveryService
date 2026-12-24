# Benchmarks

Measures three things:

1. **Worker query**: the delivery worker's "next 20 due deliveries" query, old version vs current, with `EXPLAIN ANALYZE`.
2. **HTTP load**: every API endpoint under 32 concurrent clients.
3. **Worker throughput**: how many deliveries per second the real `DeliveryWorker` sends, with a fake receiver that answers instantly or after 50 ms.

All subscription URLs end in `.invalid`, so nothing is ever sent over the internet.

## Run everything with Docker Compose

You only need Docker. From the repo root:

```powershell
docker compose -f benchmarks/compose.yaml run --rm --build load
```

`run load` starts everything `load` depends on, one step after another, and returns `load`'s exit code. Don't use `up --exit-code-from load`: it stops everything as soon as the first one-off step (`seed`) exits.

It takes about 10 minutes and runs these steps in order:

| Step | Service | Writes |
|---|---|---|
| Start Postgres 18 | `db` | |
| Seed about 1M deliveries, 200k events, 10k subscriptions | `seed` | `results/1-seed.md` |
| Worker query, old vs current | `query` | `results/2-query.md` |
| Worker throughput, instant receiver (20,000 deliveries) | `worker-instant` | `results/3-worker-0ms.md` |
| Worker throughput, 50 ms receiver (1,000 deliveries) | `worker-slow` | `results/4-worker-50ms.md` |
| Start the API (Release, Production settings) | `api` | |
| Wait for the API's worker to clear its backlog, then load-test 7 endpoints | `load` | `results/5-load.md` |

The worker tests run before the API starts, so they don't share the CPU with it. Only the `load` output streams to your terminal. To follow the earlier steps, run `docker compose -f benchmarks/compose.yaml logs -f` in another terminal.

Results go to `benchmarks/results/`, which git ignores. `db` and `api` keep running after `load` finishes, so clean up afterwards:

```powershell
docker compose -f benchmarks/compose.yaml down -v
```

To rerun one step, for example the query test after reseeding:

```powershell
docker compose -f benchmarks/compose.yaml run --rm seed
docker compose -f benchmarks/compose.yaml run --rm query
```

## Run on the host instead

To benchmark the API on the host rather than in a container, run the harness directly. It needs the .NET 11 SDK and a Postgres you can reach:

```powershell
$cs = "Host=localhost;Port=5440;Database=webhooks_bench;Username=bench;Password=bench"
dotnet run -c Release --project benchmarks/Webhooks.Benchmarks -- seed --connection $cs --reset
dotnet run -c Release --project benchmarks/Webhooks.Benchmarks -- query --connection $cs
dotnet run -c Release --project benchmarks/Webhooks.Benchmarks -- worker --connection $cs --deliveries 20000 --receiver-latency-ms 0
dotnet run -c Release --project benchmarks/Webhooks.Benchmarks -- worker --connection $cs --deliveries 1000 --receiver-latency-ms 50
```

Then start the API (Release, `ConnectionStrings__Webhooks` set to the same database) and run:

```powershell
dotnet run -c Release --project benchmarks/Webhooks.Benchmarks -- load --connection $cs --base-url http://localhost:5080 --wait-for-drain
```

Run the harness with no arguments to see every option. Each command accepts `--output <file>` to save what it prints.

## Parallel sending: before and after

The worker used to send one delivery at a time and save after each one. It now sends a batch of up to 20 at once and saves the results together.

Measured on 2026-12-23 on the same machine as the reference run below. "Before" is commit `c093678`, "after" is `5ddcd83`.

| Test | Before | After | Gain |
|---|---|---|---|
| 50 ms receiver | 18 deliveries/s | **344 deliveries/s** | 19x |
| Instant receiver | 378 deliveries/s | **2,624 deliveries/s** | 6.9x |
| 50 ms receiver, worker limited to 300 MB and 0.25 CPU | 16 deliveries/s | **272 deliveries/s** | 17x |

How it was measured:

- **Runs:** each number is the median of three runs, alternating between before and after. The limited "before" is a single run.
- **Deliveries per run:** 500 before and 10,000 after (50 ms), 10,000 before and 20,000 after (instant), 300 before and 3,000 after (limited). The slower version gets fewer so that its runs stay short.
- **Spread:** the three 50 ms "after" runs gave 333, 344 and 348 deliveries/s.
- **Memory:** the worker process peaked at 79 MB in the limited runs.

What it doesn't show: the fake receiver runs inside the benchmark process, so there are no real network connections or TLS. Only the worker was limited, not Postgres. Expect lower numbers in production.

To measure the current code with the 50 ms receiver:

```powershell
docker compose -f benchmarks/compose.yaml up -d --wait db
docker compose -f benchmarks/compose.yaml run --rm --build --no-deps worker-slow worker --connection "Host=db;Port=5432;Database=webhooks_bench;Username=bench;Password=bench" --deliveries 10000 --receiver-latency-ms 50
```

For the "before" number, check out `c093678` and run the same commands with `--deliveries 500`.

## Reference run

Run with Compose on 2026-12-09 at commit `7f315e1`: AMD Ryzen 9 7950X3D (16 cores), 63 GB RAM, Windows 11, Docker Desktop 29.8 (WSL2), PostgreSQL 18.6.

This run predates parallel sending, so its worker throughput rows show the old one-at-a-time worker.

| Test | Result |
|---|---|
| Worker query, previous | median 20.95 ms, p95 23.47 ms, 20 of 20 rows for deactivated subscriptions |
| Worker query, current | median 1.22 ms, p95 1.48 ms, 0 of 20 rows for deactivated subscriptions |
| Worker, instant receiver | 369 deliveries/s (2.71 ms each) |
| Worker, 50 ms receiver | 18 deliveries/s (55.54 ms each) |

| Endpoint (32 clients, 20 s) | req/s | p50 ms | p95 ms | p99 ms | errors |
|---|---|---|---|---|---|
| `GET /health` | 40,804 | 0.67 | 1.52 | 2.26 | 0 |
| `GET /subscriptions/{id}` | 32,075 | 0.88 | 1.88 | 2.58 | 0 |
| `GET /subscriptions?limit=20&cursor` | 28,995 | 0.97 | 2.07 | 2.75 | 0 |
| `GET /subscriptions/{id}/deliveries?limit=20` | 15,681 | 1.88 | 3.23 | 4.04 | 0 |
| `GET /events/{id}` | 20,965 | 1.36 | 2.65 | 3.46 | 0 |
| `GET /deliveries/{id}` | 27,336 | 1.05 | 2.08 | 2.75 | 0 |
| `POST /events` (fans out to 5) | 4,252 | 6.78 | 9.25 | 18.50 | 0 |

## Comparing results

- **Same setup only:** compare numbers from the same machine and setup. The Compose run puts the API, database and load generator in the same Docker VM, so its numbers won't match a run where the API is on the host.
- **Reseed before rerunning:** the load test leaves about 250k new pending deliveries behind. The Compose `seed` step already passes `--reset`.
- **What to compare:** use the medians and p95, not the max. Each scenario runs once, so the slowest request varies a lot between runs.
