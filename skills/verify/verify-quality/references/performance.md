# Performance

Shared rules: [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A change affects latency, throughput, memory or how a service scales (queries, caching, concurrency, payload size).
- A latency or capacity claim is made.

## Skip when

- No running service can be started locally or in staging.
- The change is a micro-optimisation — use [benchmark.md](benchmark.md).

## Steps

1. Use the repo's load setup first (k6 scripts, Locust files, a `perf` script).
2. Run only against local or staging. Never against production.
3. Fix the load profile: request count or duration, concurrency, payload. Same profile before and after.
4. Tools: k6 (VERIFIED: `k6 run`), Locust (VERIFIED: `--headless`), py-spy (VERIFIED: `record/top/dump`) for Python profiles, `node --cpu-prof` for Node. clinic.js is not a default (unmaintained).
5. Record p50, p95, p99 and error count on the base branch, then on the change: at least 3 runs per side, and report the spread across runs.
6. If it regresses, profile (`node --cpu-prof`, py-spy) and name the hot frame.

## Trust check

- Error count is zero or unchanged; fast errors are not a speedup.
- p95/p99 compared to a baseline from the same machine and profile.
- The run was long enough to warm caches and JIT (repeat it; numbers agree within noise).

## Exit criteria

- No p95/p99 regression beyond the agreed budget (default 10%) and no new errors.

## Evidence to report

- Target (local or staging), profile, tool and version, p50/p95/p99 and errors before and after, profile file if taken.

## Anti-patterns

- Reporting averages only.
- Changing the load profile between runs.
- Load testing production or a shared environment without permission.
- One short run on a cold service.

## Scaffold

**Ran:** `node load.mjs` (node v26.13.1, local server on a free port, 3 runs, 2000 requests, concurrency 20)
**Result:** p50 43.26/44.69/45.56 ms, p95 108.72/129.99/129.06 ms, p99 280.41/173.38/230.21 ms, errors 0 each; p95 spread about 21 ms
**Trust check:** spread across 3 runs shows p95 changes under about 21 ms are noise here; `node --cpu-prof --cpu-prof-dir=prof bench.mjs` wrote a `.cpuprofile` to locate hot frames

```js
import http from "node:http";
const srv = http.createServer((q, r) => { let s = 0; for (let i = 0; i < 2e4; i++) s += i; r.end(String(s)); }).listen(0);
const port = srv.address().port, N = 2000, C = 20, lat = []; let errors = 0, sent = 0;
const one = () => new Promise((res) => { const t = process.hrtime.bigint();
  http.get({ port, agent: false }, (r) => { r.resume(); r.on("end", () => { if (r.statusCode !== 200) errors++; lat.push(Number(process.hrtime.bigint() - t) / 1e6); res(); }); })
    .on("error", () => { errors++; res(); }); });
const worker = async () => { while (sent < N) { sent++; await one(); } };
await Promise.all(Array.from({ length: C }, worker));
lat.sort((a, b) => a - b); const p = (q) => lat[Math.floor(q * (lat.length - 1))].toFixed(2);
console.log(`n=${lat.length} errors=${errors} p50=${p(0.5)}ms p95=${p(0.95)}ms p99=${p(0.99)}ms`);
srv.close();
```
