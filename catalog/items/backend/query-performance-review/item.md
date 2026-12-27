---
name: query-performance-review
description: "Use when a page, report, list, dashboard or API call takes forever, or a SQL query is slow and was fine when the table was small. Measures it, reads the query plan, fixes one thing and re-measures."
argument-hint: "[endpoint or query] [latency goal]"
---
# Slow query and page performance review

One named statement, one change per round, the same measurement before and after.

## When to use

- A request or query is slow on real-sized data.
- A list page gets slower as rows grow.
- Someone proposes an index without naming the query it serves.

## Not for

- A speed audit of a whole product, or slow drawing in the browser.
- Looking up an index type or a lock level: use <<item:postgres-cheatsheet>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | one change per round |
| scope | one request or statement |
| roles | none |
| gate | ask before touching production, dropping an index or limiting a list |
| stop.check | the round record: goal met, round limit or no gain |
| caps | 5 rounds; perRun 0 |
| cost-line | 0 |
| stagnation | 2 rounds in a row with no meaningful gain |
| isolation | a copy of the data |

On another database, use its own plan and statistics tools in steps 4 and 5.

1. Name the target: the request or statement, its inputs and the latency goal. If there is no goal, ask for one.
2. Reproduce on data of realistic size and shape, including the heaviest case (largest account, longest list). A small development set hides everything. Do not experiment on production.
3. Baseline: run at least 5 times and take the median. Note cold or warm. Record time, queries per request, rows read and rows returned.
4. Locate: log every query for one request, through serialisation, since lazy loads fire there. A count that grows with the result size is one query per row. Across the whole system, sort statement statistics by total time. If database time is a small part of the request, stop, report the split, and look at serialising, outside calls or application code instead.
5. Read the plan of the slow statement with the slow parameter values, using <<item:postgres-cheatsheet>>.
6. Make one change, the first of these that applies:

| Order | Finding | Change |
|---|---|---|
| 1 | query per row | fetch related ids in one query, or the ORM's eager load; chunk very long id lists |
| 2 | unused columns or rows fetched | select only what is used |
| 3 | unbounded result | a server-enforced page maximum; keyset for deep pages; ask before limiting a list callers now receive whole |
| 4 | rows filtered after reading, or a sort on disk | an index for this query; on a live table build it without blocking writes |
| 5 | condition defeats the index | remove the function or type mismatch on the column |
| 6 | row estimates far off | refresh statistics |
| 7 | the query is sound and still too slow | cache, with a stated invalidation rule |

Do not join two to-many relations in one statement: rows multiply. Load them separately.

7. Re-measure exactly as in step 3, and compare with the baseline the rows and order the caller needs, apart from a difference agreed beforehand. No meaningful gain or any other difference: undo the change. Then return to step 4.
8. For a new index, confirm the plan uses it and note its size and its cost to writes.
9. Record the query, before and after time and query count, the change in each round and the data size. Add a check that holds the gain, such as a query-count assertion over several rows.

## Stops

- The goal is met, 5 rounds are used, or 2 rounds in a row give no meaningful gain: report what was measured.
- Most of the time is outside the database: report the split and where to look next.
- The slowness cannot be reproduced: report the data and inputs you still need.
- The next step would touch production, drop an index or limit a list callers receive whole: ask first.

## Done means

- Before and after figures come from the same method and data.
- The rows and order the caller needs are unchanged, apart from differences agreed beforehand.
- A check guards the fix.
- The result is labelled: converged (goal met), capped (round limit) or stalled (no gain). A capped run did not reach its goal; say so.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- A second run looks fast because the cache is warm, and the change gets the credit.
- Several changes at once, so nobody knows which helped and which hurt.
- The plan was read with easy parameter values, not the slow ones.
