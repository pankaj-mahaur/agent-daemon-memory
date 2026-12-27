---
name: performance-audit
description: "Use when an app, dashboard or API feels slow or laggy, crawls under more users or keeps people waiting, and nobody can tell if server, browser or data is to blame. Ranks causes, changes no code."
---
# Performance audit

Run it after behaviour is correct and safe. "Leave it as it is", with numbers, is a valid result.

## When to use

- Something is slow or will not scale, and the cause is unknown.

## Not for

- Fix and re-measure until a target: use perf-loop.
- A quick check of one web page: use web-perf-pass.
- Profiling one known operation: use <<item:perf-profiling-method>>. Queries only: use query-performance-review.

## Steps

1. Read existing budgets and notes on known bottlenecks.
2. Name the workflow as a finished task ("open the order list") and its budgets: load, interaction, server time, bundle size. Take them from the project; if there are none, ask, and label any you propose.
3. Choose a realistic input plus an empty or tiny one. Check the data first: empty or stale seed data makes a page look broken, or falsely fast. Write an independent check of correct output (source data or a second method, not a wrapper around the same code).
4. Baseline: revision, data size, host, entry point, cold or warm. Use repeated runs and percentiles, not one number. Production is read-only.
5. Time the phases of one real task: sign-in, lookup, computation, decoding, serialisation, render, cleanup.
6. Front end: what runs on the server or the client; sequential requests that could run together; debounce and cancel on typed input; long lists without virtualisation; heavy imports and missing code splitting; needless re-rendering: count renders during one interaction with the framework's profiler and find what triggers the ones that change nothing.
7. Back end: queries inside loops; unbounded lists and oversized responses; indexes against the filter and sort columns; cache key, owner and invalidation on writes; job batching, retries, idempotency, timeouts. A database claim needs a query plan or a query log with a count.
8. Point each cost at the earliest unnecessary work, then the smallest structural change: reuse a result instead of rescanning, filter and select fields earlier, page or stream large transfers, batch reads while keeping each item's identity and failure. Propose a cache, index or batch endpoint only if you can name the repeated work it removes and the upkeep it adds. A cache states key (including data and code versions), owner, invalidation, size and lifetime; shared in-flight work must survive one caller giving up.
9. Table, one row per finding: front end, back end or infrastructure; impact as measured or inferred; risk (low: additive, medium: behaviour change, high: architecture); file and line; fix; the measurement that will prove it; quick win or measure first. Order by user impact, quick wins first.

For language model pipelines, count tokens per finished task including tool definitions, replies and retries, plus repeated or mergeable calls, cache hit rate and context growth per step. Keep tokenizer estimates apart from billed usage, compare quality on the same cases, and cap billed runs.

## Stops

- No representative data or no way to measure: report that first and label everything inferred.
- A measurement would write to production or run up a bill: ask.

## Done means

- Each finding says measured or inferred, and how to prove the fix.
- The report gives phase times, total and CPU time, peak memory and how it was counted, failed runs and what was not measured.
- No project code changed.

## Failure modes

- A gain in one phase is reported as a gain for the whole task.
- The average improves and the slow tail stays.
- Saves are made parallel on a back end that cannot take concurrent writes.
- Pagination or caching is removed without reading what the data contract needs.
- Smaller output is taken to mean less computation.
