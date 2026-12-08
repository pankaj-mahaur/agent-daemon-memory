# Soak test

Safety first: [_safety.md](_safety.md). Shared rules:
[../../verify-tests/references/_core.md](../../verify-tests/references/_core.md),
[../../verify-tests/references/_evidence.md](../../verify-tests/references/_evidence.md).

Tools:

- k6 (VERIFIED: `k6 run`)
- Locust (VERIFIED: `--headless`)

## When

- Suspected memory leak, connection or file-handle leak, slow drift.
- A change to pools, caches, queues or long-lived workers.
- Before a launch that will run for days without a restart.

## Skip when

- No staging or dedicated environment and the user has not agreed to one.
  A real soak runs for hours on staging: that is a human step (R1).
- A short load test already shows the problem.

## Steps

1. Write the script with duration, VUs and base URL from environment
   variables. Defaults: localhost, 2 VUs, 30 seconds.
2. Thresholds on error rate and p95/p99, with `delayAbortEval` so warm-up
   does not abort the run.
3. Run a short local version (seconds) to prove the script works.
4. Plan the real run for a human: target, duration (hours), VUs, and which
   resource graphs to watch (memory, handles, pool size, GC).
5. After the human run, compare the first and last hour: latency and memory
   should be flat.

## Trust check

- Run the short version once with the target down: it must fail.
- The plan names the leak signal to watch; a soak with no resource graph
  proves only that the endpoint answered.

## Exit criteria

- Short local run passes; broken target fails.
- Hand-off note for the real soak with target, duration and the graphs.
- After the human run: no upward trend in memory or latency.

## Evidence to report

- Script path, local run command and exit code.
- "Not run: hours-long soak on staging (needs a human)".
- After the real run: first-hour vs last-hour numbers, from the human.

## Anti-patterns

- Calling a 5-minute run a soak.
- Watching only latency and missing a memory climb.
- A hard-coded staging URL as the default.
- Starting a long run against a shared environment from an agent session.

## Scaffold

**Ran:** `docker run --rm --network host -e BASE_URL=http://127.0.0.1:39017 -e SOAK_DURATION=10s -v "$PWD:/s:ro" grafana/k6:0.54.0 run --quiet /s/soak.js` (k6 0.54.0, image already present locally (pulled during authoring, before the downloads rule), temp folder with a local node stub)
**Result:** exit 0; `checks 100.00% 20 out of 20`, `iterations 20`
**Trust check:** stopped the stub, SOAK_DURATION=5s → exit 99 (thresholds failed)

A soak script, run for 10 seconds against a local node stub in a temp dir
with `docker run` of the k6 image (image already present locally (pulled during authoring, before the downloads rule)).

```js
// soak.js
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";

export const options = {
  scenarios: {
    soak: {
      executor: "constant-vus",
      vus: Number(__ENV.SOAK_VUS || 2),
      duration: __ENV.SOAK_DURATION || "30s",
    },
  },
  thresholds: {
    http_req_failed: [{ threshold: "rate<0.01", abortOnFail: true, delayAbortEval: "1m" }],
    http_req_duration: ["p(95)<400", "p(99)<1000"],
    checks: ["rate>0.99"],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/health`);
  check(res, { "status is 200": (r) => r.status === 200 });
  sleep(1);
}
```

Ran (8 Dec 2026, temp dir; stub started with `PORT=39017 node stub.mjs`):

```
docker run --rm --network host -e BASE_URL=http://127.0.0.1:39017 -e SOAK_DURATION=10s -v "$PWD:/s:ro" grafana/k6:0.54.0 run --quiet /s/soak.js   -> exit 0
(same run with SOAK_DURATION=5s, stub stopped)                                      -> exit 99
```

Result line: `checks 100.00% 20 out of 20`, `http_req_failed 0.00% 0 out of 20`,
`iterations 20`; red (exit 99) with the stub stopped. Not run: the hours-long soak (staging, needs a human).
