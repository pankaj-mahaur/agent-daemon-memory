---
name: ops-dashboard-plan
description: "Use when a service needs a monitoring board, or a big one did not help in an incident. Plans panels from on-call questions, lists missing metrics and drafts JSON; changes nothing."
argument-hint: "[service, metrics list or board file]"
---
# Ops dashboard plan

A board that answers the person on duty, planned from questions, not from whatever is exported.

## When to use

- A service needs a dashboard, or a metrics list must become a usable board.
- A board is large, unread or did not help in the last incident.

## Not for

- Watching a release just after it ships, and its thresholds; that is a separate job.
- Writing up an incident, or analysing business figures.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | brief |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Name the reader and the service type. List the decisions first: are users affected, what is slow or full, was it a release or traffic, what next. Add this service type's usual failure from `references/panel-sets.md`.
2. Read existing boards, their format, query language, variables and threshold styles. Label each metric `seen` (recent data), `config only` or `absent`. A name in config is not data.
3. Lay out four bands, top down: a summary readable in seconds, speed and volume, closeness to limits, signals only this service has.
4. Give each panel a title, unit, query or metric, the question it answers, the alert it backs (or `context only`), a threshold and the action when crossed. Latency as p50, p95 and p99, not an average; errors as a ratio and a count. No baseline: write `set after observing`.
5. Cut any panel that answers no question or would change no action.
6. Add filters (environment, instance, route), a time range and refresh that fit, deploy markers and a data-age panel.
7. List questions no metric can answer, with where each would be emitted.
8. Hand over questions, panel table, gaps and JSON. Parse the JSON. Save under a new name. Importing it is your action.

The skeleton is tool-neutral data; adapt it to a real schema only after reading an existing board:

```json
{
  "title": "",
  "variables": ["environment", "instance", "route"],
  "time_range": "",
  "refresh": "",
  "deploy_markers": "",
  "bands": [
    {"name": "summary", "panels": [
      {"title": "", "unit": "", "query": "", "data": "seen",
       "question": "", "alert": "", "threshold": "", "action": ""},
      {"title": "data age", "unit": "s", "query": "", "data": "seen",
       "question": "is data still arriving", "alert": "", "threshold": "", "action": ""}
    ]}
  ]
}
```

The `data` field takes `seen`, `config only` or `absent`.

## Stops

- No one can say what the person on duty decides: ask before drawing panels.
- No metric is `seen`: deliver the gap list, not a board.

## Done means

- Every panel maps to a question and has a unit; each threshold has an action or is marked to be set.
- Each query names a metric with its label, and the JSON parses.
- A lesson about this service's signals was offered at wrap-up.

## Failure modes

- A flat zero read as healthy while the source stopped reporting. The data-age panel catches it.
- Thresholds invented without a baseline, then ignored after the first false alarms.
- A query written for a metric name never checked against live data.
