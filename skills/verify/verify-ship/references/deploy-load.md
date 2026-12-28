# Load test

Safety first: [_safety.md](_safety.md). Shared rules:
[../../verify-tests/references/_core.md](../../verify-tests/references/_core.md),
[../../verify-tests/references/_evidence.md](../../verify-tests/references/_evidence.md).

Tools:

- k6 (VERIFIED: `k6 run`, `k6 inspect`)
- Locust (VERIFIED: `--headless`)

## When

- A change claims to be faster or to handle more traffic.
- A new or changed hot endpoint, query or cache.
- Capacity planning before a launch.

## Skip when

- No local or dedicated test target exists. Load against staging or
  production is a human step (R1).
- The claim is about one function: use a benchmark instead.
- k6 and Locust are both absent: report `not run: tool absent` and go on.

## Steps

1. Reuse the repo's load scripts if any. Otherwise write one.
2. Read the base URL from an environment variable that defaults to localhost.
   Never hard-code a real host.
3. Put pass/fail in thresholds (error rate, p95/p99 latency, check rate).
   k6 checks alone never fail a run; thresholds do (non-zero exit).
4. Start with a 1-VU smoke run against a local stub or the local app.
5. Raise VUs only on a local or dedicated target, and only as far as the user
   agreed.
6. Compare against a baseline run of the old code on the same machine.

## Trust check

- Run once with the target down or broken and confirm a non-zero exit.
- Every check has a matching threshold (`checks: ["rate>0.99"]`).
- The script fails on a non-200; it does not count errors as fast responses.

## Exit criteria

- Thresholds pass at the agreed load on a local or dedicated target.
- The broken-target run fails.
- Baseline vs new numbers side by side.

## Evidence to report

- Script path, VUs, duration, target (local), exit code.
- p95/p99, error rate, request count, for baseline and new.
- What load was not run (staging, production) and why.

## Anti-patterns

- A real hostname as the default base URL.
- Checks without thresholds, so a run with 100% errors exits 0.
- High VUs on a laptop and reading the result as capacity.
- Comparing numbers from different machines.

## Scaffold

**Ran:** `docker run --rm --network host -e BASE_URL=http://127.0.0.1:39017 -v "$PWD:/s:ro" grafana/k6:0.54.0 run --quiet /s/smoke.js` (k6 0.54.0, image already present locally (pulled during authoring, before the downloads rule), temp folder with a local node stub)
**Result:** exit 0; `checks 100.00% 5 out of 5`, `http_req_failed 0.00% 0 out of 5`; `k6 inspect` exit 0
**Trust check:** stopped the stub → the same run exited 99 (thresholds failed)

A 1-VU smoke script, run against a local node stub in a temp dir, using a
`docker run` of the k6 image (image already present locally (pulled during authoring, before the downloads rule); no repo files written).

```js
// smoke.js
import http from "k6/http";
import { check } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";

export const options = {
  vus: 1,
  iterations: 5,
  thresholds: {
    http_req_failed: [{ threshold: "rate<0.01", abortOnFail: true }],
    http_req_duration: ["p(95)<300"],
    checks: ["rate>0.99"],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/health`);
  check(res, { "status is 200": (r) => r.status === 200 });
}
```

Stub: a `node:http` server on 127.0.0.1 that answers `/health` with 200.

Ran (8 Dec 2026, temp dir; stub started with `PORT=39017 node stub.mjs`):

```
docker run --rm --network host -v "$PWD:/s:ro" grafana/k6:0.54.0 inspect /s/smoke.js   -> exit 0
docker run --rm --network host -e BASE_URL=http://127.0.0.1:39017 -v "$PWD:/s:ro" grafana/k6:0.54.0 run --quiet /s/smoke.js   -> exit 0
(same run, stub stopped)                                                                -> exit 99
```

`--network host` lets the container reach the stub on 127.0.0.1; it is a
local-only target.

Result line: `checks 100.00% 5 out of 5`, `http_req_failed 0.00% 0 out of 5`;
with the stub down the thresholds failed the run (exit 99).
