# Release: canary analysis

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A change ships through progressive delivery (Argo Rollouts, Flagger) and needs an automated pass/fail gate. Unverified tool names: probe at runtime.
- An analysis template, canary resource or its metric queries change.

## Skip when

- The service has no metrics backend the controller can query. Say so; a canary with no analysis is only a slow rollout.
- The deploy is all-at-once by design (batch job, single replica). Use the deploy references instead.

## Steps

1. Write or edit the analysis as a manifest. Never apply it to a shared cluster without a per-action OK (see _safety.md).
2. Argo Rollouts `AnalysisTemplate`: each metric sets `successCondition` (and `failureCondition` when needed), `interval`, `count` and `failureLimit`. Keep `failureLimit` low (0-1) for error-rate metrics.
3. Add every NEW metric with `dryRun: true` first. It runs and records, but cannot fail the rollout. Promote it to a gating metric only after it has run clean on real canaries.
4. Flagger `Canary`: set `analysis.interval`, `threshold` (failed checks before rollback), `maxWeight`, `stepWeight`; add `webhooks` for pre-rollout smoke tests and a `confirm-promotion` gate. Unverified tool names: probe at runtime.
5. Keep the final promotion manual: a human promotes (the human runs `kubectl argo rollouts promote`; the agent never does, or a Flagger confirm webhook). Abort must roll back automatically. Unverified tool names: probe at runtime.
6. Validate offline: schema check (kubeconform with the CRD schemas) or at least a YAML parse; run PromQL queries against a non-prod Prometheus only through the remote gate below.

- Remote gate: validate client-side only by default. Anything that contacts a cluster, registry, monitoring backend, error tracker, flag service or cloud API needs a named non-prod target and a per-run user OK. Check the target first: `kubectl config current-context` for clusters, the Prometheus URL, the tracker org/project, the flag service environment key. If it looks like prod or is unknown, skip the step and report it as not run.
- Never read or use prod credentials or secrets; DSNs, tokens and keys stay in env and out of logs and reports.
- If a tool named here is absent, report `not run: tool absent` and go on. Do not add a tool, dependency or config on your own. Use npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally; any download (first npx/uvx fetch, docker pull, a promtool or kubeconform binary) is skipped and reported, unless the user already asked for it.

## Trust check

- Every gating metric has a success condition that a broken build would actually fail (for example error ratio, not raw request count).
- New metrics are `dryRun: true`; the diff does not flip an existing gate to dry run to make a rollout pass.
- Abort and rollback are automatic; full promotion is not.
- Queries use no user ids, URLs or IPs as labels.
- Any loosened or tuned threshold, deleted or silenced alert, or flipped flag default in the diff is listed in the report for the user to see.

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

AnalysisTemplate with one gating metric and one new metric in dry run, plus the Rollout steps (a human promotes, abort rolls back) and a Flagger alternative with a human-controlled confirm-promotion webhook. Checked offline only. Unverified tool names: probe at runtime.

**Ran:** `python3 -I -c '<check below>' analysis.yaml rollout-flagger.yaml` (temp folder; kubeconform not run: tool absent, so YAML parse plus field check, partial)
**Result:** `ok: metrics=2 dryRun-new=True pause=yes flagger-confirm=yes`
**Trust check:** planted bug (`pause: {}` replaced by `setWeight: 100`): the check failed with AssertionError.

```yaml
apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata:
  name: success-rate
spec:
  args:
    - name: service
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
      failureLimit: 1
      interval: 1m
      count: 5
      successCondition: result[0] < 0.5
      provider:
        prometheus:
          address: http://prometheus.monitoring:9090
          query: |
            histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket{service="{{args.service}}"}[2m])))
```

```yaml
# Argo Rollouts strategy: analysis gates, a human promotes, abort rolls back.
apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata: {name: api}
spec:
  strategy:
    canary:
      steps:
        - setWeight: 10
        - analysis: {templates: [{templateName: success-rate}], args: [{name: service, value: api}]}
        - pause: {}   # human runs the promote; the agent never does
---
# Flagger alternative: same gate, a confirm-promotion webhook a human controls. (probe at runtime)
apiVersion: flagger.app/v1beta1
kind: Canary
metadata: {name: api}
spec:
  analysis:
    interval: 1m
    threshold: 2
    maxWeight: 50
    stepWeight: 10
    webhooks:
      - name: human-approval
        type: confirm-promotion
        url: http://approval-gate.internal/api/approve
```

```python
import yaml,sys; m=yaml.safe_load(open(sys.argv[1]))["spec"]["metrics"]; r,f=list(yaml.safe_load_all(open(sys.argv[2]))); s=r["spec"]["strategy"]["canary"]["steps"]; a=f["spec"]["analysis"]; assert all("successCondition" in x and "interval" in x and "failureLimit" in x for x in m); assert m[-1]["dryRun"] is True; assert {"pause": {}} in s and all(x.get("setWeight", 0) < 100 for x in s); assert a["maxWeight"] < 100 and any(w["type"] == "confirm-promotion" for w in a["webhooks"]); print("ok: metrics=%d dryRun-new=%s pause=yes flagger-confirm=yes" % (len(m), m[-1]["dryRun"]))
```
