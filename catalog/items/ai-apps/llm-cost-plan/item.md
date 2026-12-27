---
name: llm-cost-plan
description: "Use when a product feature calls a language model and the bill matters: send easy requests to a cheaper model, cap inference spend per user or account, and set retry and caching rules."
---
# LLM cost plan

Decide what a model feature costs and how it stays inside that, before writing it. The output is a short plan file.

## When to use

- A feature will call a model on every request, or batch items of uneven difficulty.
- Spend per user or per day must be capped.
- Easy requests should go to a cheaper model.

## Not for

- A one-off script or a handful of calls: set a spend cap, pick a sensible model, stop.
- Changing model code that already exists: review that change instead.
- Approving one billed run.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one plan per feature |
| scope | the model calls of that feature |
| roles | none |
| gate | the user confirms the budgets; a paid call waits for a yes from the user |
| isolation | none |

1. Describe the traffic: calls per request, requests per day, input and output size, and the share of input that repeats. Give a low and a high cost and say what drives the gap. Take prices from the vendor's current page.
2. Put model names, prices, thresholds and limits in configuration. Code names tiers by role: `small`, `strong`.
3. Route on signals known before the call (input length, item count), starting cheapest, with a forced override. Thresholds are guesses until the log tunes them.
4. Before moving work down a tier, run one fixed set of examples with expected qualities on both and compare. A cheap answer that gets redone costs more.
5. Record every call: tier, input, output and cached tokens, cost, from the usage the response reports.
6. Set budgets per run, per user and per day, and an output cap on every call. Before each attempt, retries included, require spent + worst case of that attempt (input plus output cap) to fit; otherwise fail with a clear error. Parallel calls all pass one check, so reserve first and settle after, in a shared store if there are several processes.
7. Retry only connection, timeout, rate limit and server errors, with exponential backoff, a small fixed attempt count, and any wait the server asks for. Authentication, permission and invalid request fail at once. Turn off the client library's own retries, or the layers multiply and hidden attempts never reach the budget check. Failed attempts may be billed: if one reports no usage, keep its reserved amount as spent.
8. For caching, put stable material first and per-request text last; a timestamp early in the prefix breaks it. Read the vendor's current rules (marking, minimum size, lifetime, write price) and confirm hits from usage figures.
9. Log signals, tier, override, tokens and cost. Keep user text out unless there is a reason and permission.
10. Order in one function: route; then for each attempt check the budget, reserve, call, record and settle; finally return the result.

Write the plan with estimate, routing table, budgets, retry list and open questions. Look for an existing design note for the feature and add to it.

## Stops

- Current prices cannot be read: mark the estimate unpriced and ask.
- No budget figure is given: propose one from the high estimate and wait.
- The cheaper tier fails the comparison: keep the stronger one and show the cost.

## Done means

- Low and high estimate with the price source and date.
- Budgets, routing thresholds, attempt count and quality bar written down.
- Offer any lesson about traffic or pricing at wrap-up.

## Failure modes

- A budget that only adds up past spend: one large call overshoots it.
- Assuming the cache hits while the cached token count stays at zero.
- Routing on something known only after the call.
