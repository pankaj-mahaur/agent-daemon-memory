# Release: canary analysis

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A change ships through progressive delivery (Argo Rollouts, Flagger) and needs an automated pass/fail gate.
- An analysis template, canary resource or its metric queries change.

## Skip when

- The service has no metrics backend the controller can query. Say so; a canary with no analysis is only a slow rollout.
- The deploy is all-at-once by design (batch job, single replica). Use the deploy references instead.

## Steps

1. Write or edit the analysis as a manifest. Never apply it to a shared cluster without a per-action OK (see _safety.md).
2. Argo Rollouts `AnalysisTemplate`: each metric sets `successCondition` (and `failureCondition` when needed), `interval`, `count` and `failureLimit`. Keep `failureLimit` low (0-1) for error-rate metrics.
3. Add every NEW metric with `dryRun: true` first. It runs and records, but cannot fail the rollout. Promote it to a gating metric only after it has run clean on real canaries.
4. Flagger `Canary`: set `analysis.interval`, `threshold` (failed checks before rollback), `maxWeight`, `stepWeight`; add `webhooks` for pre-rollout smoke tests and a `confirm-promotion` gate.
5. Keep the final promotion manual: a human promotes (the human runs `kubectl argo rollouts promote`; the agent never does, or a Flagger confirm webhook). Abort must roll back automatically.
6. Validate offline: schema check (kubeconform with the CRD schemas) or at least a YAML parse; run PromQL queries against a non-prod Prometheus only through the remote gate below.

- Remote gate: validate client-side only by default. Anything that contacts a cluster, registry, monitoring backend (Prometheus, tracker API) or cloud API needs a named non-prod context and a per-run user OK. First run `kubectl config current-context` (or the tool's equivalent); if it looks like prod or is unknown, stop and ask.
- If a tool named here is absent, report `not run: tool absent` and ask. Do not add a tool, dependency or config on your own. Use npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally; any download (first npx/uvx fetch, docker pull, a promtool or kubeconform binary) needs the user's OK first.

## Trust check

- Every gating metric has a success condition that a broken build would actually fail (for example error ratio, not raw request count).
- New metrics are `dryRun: true`; the diff does not flip an existing gate to dry run to make a rollout pass.
- Abort and rollback are automatic; full promotion is not.
- Queries use no user ids, URLs or IPs as labels.
- Any loosened or tuned threshold, deleted or silenced alert, or flipped flag default in the diff is listed in the report and needs user approval.

## Exit criteria

- The manifest validates (schema check, or YAML parse marked partial).
- Each metric has condition, interval, count and failure limit; new ones are dry run.
- The rollout plan names who promotes and how rollback happens.

## Evidence to report

- Validation command and result line, metric list with dry-run status, the promotion step left to a human, what was not applied and why.

## Anti-patterns

- `failureLimit` so high that a failing canary still promotes.
- A success condition on a metric that is empty when the service is down (`result[0]` on no data passes or errors in surprising ways; handle NaN/empty).
- Auto-promotion to 100% with no human step.
- Running analysis against production from the agent.

## Scaffold

AnalysisTemplate with one gating metric and one new metric in dry run. The Rollout that uses it pauses for a human before full weight; a failed analysis aborts and returns traffic to stable on its own:

```yaml
strategy:
  canary:
    steps:
      - setWeight: 10
      - analysis: {templates: [{templateName: success-rate}], args: [{name: service, value: api}]}
      - pause: {}   # human runs: kubectl argo rollouts promote api
```

The template: kubeconform not installed, so a YAML parse plus field check ran instead (partial).

```yaml
apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata: {name: success-rate}
spec:
  args: [{name: service}]
  metrics:
    - name: success-rate
      interval: 1m
      count: 5
      failureLimit: 1
      successCondition: result[0] >= 0.99
      provider:
        prometheus:
          address: http://prometheus.monitoring:9090
          query: |
            sum(rate(http_requests_total{service="{{args.service}}",code!~"5.."}[2m]))
            / sum(rate(http_requests_total{service="{{args.service}}"}[2m]))
    - name: p95-latency-new
      dryRun: true
      interval: 1m
      count: 5
      successCondition: result[0] < 0.5
      provider:
        prometheus:
          address: http://prometheus.monitoring:9090
          query: histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket{service="{{args.service}}"}[2m])))
```

```sh
python3 -I -c "import yaml,sys; d=yaml.safe_load(open(sys.argv[1])); ..." analysis.yaml
```

**Ran:** not run: tool absent (kubeconform). Fallback: `python3 -I -c "import yaml ..." analysis.yaml` (YAML parse, field check; partial)
**Result:** `parsed ok: kind=AnalysisTemplate metrics=2 dryRun=True`
**Trust check:** planted bug (new metric set to `dryRun: false`): the check failed with AssertionError.
