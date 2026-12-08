# Release: traffic shaping

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A change edits route weights, rate limits, retries, timeouts or circuit breakers (service mesh, ingress, gateway, load balancer).

## Skip when

- The change is app code only and the routing config is untouched.

## Steps

1. Edit the config as a file. A production traffic change is a human action: write it, do not apply it (R1).
2. Weights: the weights in one route sum to 100. Write the rollback weight (usually stable 100 / canary 0) in the PR.
3. Rate limits: set per-client or per-route limits with a clear response (429 plus `Retry-After`).
4. Circuit breakers: set connection pool limits and outlier detection (for example consecutive 5xx, interval, ejection time, max ejection percent below 100).
5. Retries: bounded count, only on idempotent calls, with a per-try timeout shorter than the overall timeout.
6. Validate offline: client-side schema check (kubeconform); `--dry-run=server` only through the remote gate below; else a YAML parse with a weight-sum check (partial).

- Remote gate: validate client-side only by default. Anything that contacts a cluster, registry, monitoring backend (Prometheus, tracker API) or cloud API needs a named non-prod context and a per-run user OK. First run `kubectl config current-context` (or the tool's equivalent); if it looks like prod or is unknown, stop and ask.
- If a tool named here is absent, report `not run: tool absent` and ask. Do not add a tool, dependency or config on your own. Use npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally; any download (first npx/uvx fetch, docker pull, a promtool or kubeconform binary) needs the user's OK first.

## Trust check

- Weights sum to 100 in every route.
- Max ejection percent is below 100, so a bad breaker cannot drop all hosts.
- Retries times per-try timeout fits inside the caller's timeout.
- The rollback weight is written down and is one edit away.
- Any loosened or tuned threshold, deleted or silenced alert, or flipped flag default in the diff is listed in the report and needs user approval.

## Exit criteria

- Config validates; weights and limits checked; rollback documented; apply step handed to a human.

## Evidence to report

- Validation command and result line, old and new weights, the rollback weight, who applies it.

## Anti-patterns

- Retries on non-idempotent POSTs.
- Retry storms: retries at every layer multiply.
- Shifting production weight from the agent.
- A rate limit with no client-visible signal.

## Scaffold

Mesh route at 90/10 with a circuit breaker. No schema tool present; YAML parse plus weight check ran (partial).

```yaml
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata: {name: api}
spec:
  hosts: [api]
  http:
    - route:
        - {destination: {host: api, subset: stable}, weight: 90}
        - {destination: {host: api, subset: canary}, weight: 10}   # rollback: 100 / 0
---
apiVersion: networking.istio.io/v1
kind: DestinationRule
metadata: {name: api}
spec:
  host: api
  trafficPolicy:
    connectionPool: {http: {http1MaxPendingRequests: 100, maxRequestsPerConnection: 10}}
    outlierDetection: {consecutive5xxErrors: 5, interval: 30s, baseEjectionTime: 60s, maxEjectionPercent: 50}
  subsets:
    - {name: stable, labels: {version: stable}}
    - {name: canary, labels: {version: canary}}
```

```sh
python3 -I -c "import yaml,sys; docs=list(yaml.safe_load_all(open(sys.argv[1]))); ..." vs.yaml
```

**Ran:** not run: tool absent (kubeconform). Fallback: `python3 -I -c "import yaml ..." vs.yaml` (YAML parse, weight sum; partial)
**Result:** `parsed ok: docs=2 weights sum=100`
**Trust check:** planted bug (canary weight 15): the check failed with `AssertionError: 105`.
