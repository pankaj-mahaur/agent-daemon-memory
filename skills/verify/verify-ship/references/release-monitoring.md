# Release: monitoring and alerts

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A new service or endpoint ships and needs alerts before it takes traffic.
- Alert or recording rules change.

## Skip when

- The repo does not own its alert rules (a platform team keeps them elsewhere). Write the proposed rule in the PR text instead.

## Steps

1. Cover the four golden signals per user-facing service: latency, traffic, errors, saturation.
2. Alert on symptoms users feel (error ratio, slow requests), not on causes (CPU, one pod restart). Causes go to dashboards.
3. Page only on what needs a human now. Everything else is a ticket-level alert or no alert.
4. Every alert carries `annotations.runbook_url` and a `summary`. Use `for:` so one blip does not page.
5. Labels: no user ids, URLs, IPs or other high-cardinality values (R4 in _safety.md).
6. Check syntax: `promtool check rules rules.yml`.
7. Unit-test the logic: `promtool test rules tests.yml` with an input series that should fire and one that should not.

- Remote gate: validate client-side only by default. Anything that contacts a cluster, registry, monitoring backend, error tracker, flag service or cloud API needs a named non-prod target and a per-run user OK. Check the target first: `kubectl config current-context` for clusters, the Prometheus URL, the tracker org/project, the flag service environment key. If it looks like prod or is unknown, skip the step and report it as not run.
- Never read or use prod credentials or secrets; DSNs, tokens and keys stay in env and out of logs and reports.
- If a tool named here is absent, report `not run: tool absent` and go on. Do not add a tool, dependency or config on your own. Use npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally; any download (first npx/uvx fetch, docker pull, a promtool or kubeconform binary) is skipped and reported, unless the user already asked for it.

## Trust check

- The test feeds a series that crosses the threshold and asserts the alert fires, and one that stays under and asserts nothing fires.
- Each paging alert names a runbook that exists.
- Thresholds come from an SLO or measured baseline, not a guess.
- Any loosened or tuned threshold, deleted or silenced alert, or flipped flag default in the diff is listed in the report for the user to see.

## Exit criteria

- `promtool check rules` exits 0 and `promtool test rules` passes, or the parse check ran and promtool is recorded as absent.
- Every alert has a runbook link and a severity.

## Evidence to report

- Commands and result lines, alert list with severity and runbook, which golden signal each covers.

## Anti-patterns

- Paging on CPU or memory alone.
- Alerts with no runbook, or a runbook that says "investigate".
- `for: 0s` on noisy metrics.
- Testing only the firing case.

## Scaffold

Golden-signal error alert with severity and runbook, and a promtool test with a firing and a quiet case.

**Ran:** `python3 -I -c '<check below>' rules.yml` (temp folder; promtool not run: tool absent, so YAML parse plus runbook and severity check, partial; with promtool run `promtool check rules rules.yml && promtool test rules tests.yml`)
**Result:** `ok: rules=1 all have runbook_url and severity`
**Trust check:** planted bug (runbook_url line removed): the check failed with AssertionError.

```yaml
# rules.yml
groups:
  - name: api-golden-signals
    rules:
      - alert: HighErrorRate
        expr: sum(rate(http_requests_total{code=~"5.."}[5m])) / sum(rate(http_requests_total[5m])) > 0.05
        for: 5m
        labels:
          severity: page
        annotations:
          summary: "More than 5% of requests fail"
          runbook_url: "https://runbooks.example.internal/api/high-error-rate"
```

```yaml
# tests.yml (for promtool test rules)
rule_files: [rules.yml]
evaluation_interval: 1m
tests:
  - interval: 1m
    input_series:
      - series: 'http_requests_total{code="500"}'
        values: '0+10x15'
      - series: 'http_requests_total{code="200"}'
        values: '0+10x15'
    alert_rule_test:
      - eval_time: 12m
        alertname: HighErrorRate
        exp_alerts: [{exp_labels: {severity: page}}]
  - interval: 1m   # under threshold: must not fire
    input_series:
      - series: 'http_requests_total{code="500"}'
        values: '0+1x15'
      - series: 'http_requests_total{code="200"}'
        values: '0+100x15'
    alert_rule_test:
      - eval_time: 12m
        alertname: HighErrorRate
        exp_alerts: []
```

```python
import yaml,sys; r=[x for g in yaml.safe_load(open(sys.argv[1]))["groups"] for x in g["rules"]]; assert all(x["annotations"].get("runbook_url") and x["labels"].get("severity") for x in r); print("ok: rules=%d all have runbook_url and severity" % len(r))
```
