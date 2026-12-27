---
name: dead-code-sweep
description: "Use when abandoned modules and folders are spread all over a repository or app, often after a rewrite or a removed system, with many suspect files. Audits in parallel, then deletes batch by batch."
---
# Dead code sweep

The proof rules, never-delete list and recipes are those of <<item:dead-code-review>>. This adds area planning, split passes, a batch queue and a run record, and never relaxes a rule.

## When to use

- A package, app area or repository has collected leftovers.
- A big removal or migration left many suspects.

## Not for

- One file or a quick check: use dead-code-review.
- Tidying recent changes, or restructuring live code.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| area | entry points inside, consumers outside (required) |
| roles | none |
| gate | plan; per-action for each deletion batch |
| stop.check | the safe list is empty and a fresh search finds no new orphan |
| stagnation | a search round that adds no candidate ends the run |
| isolation | workspace: a separate branch or working copy when the project allows |

1. Write the area in one line with its entry points and what lies outside it.
2. Baseline: run {test command} with build, type check and lint. Record failures that exist already. Leave uncommitted work alone.
3. Split the area into passes that do not overlap, for example: pages and routes; components and hooks; styles and assets; dependencies; endpoints and tasks; docs and artifacts. Run them in parallel if you have helpers, otherwise in turn. Passes only read. Each row returns path, kind, proof command with result, safe or risky, reason. A claim with no repository evidence is rejected.
4. Merge and remove duplicates, then search references again across the whole repository: a pass sees only its part, and the only user may sit in another one, itself dead or alive.
5. Apply the never-delete list from the review.
6. Plan batches: one root cause each, leaf items first, a dependency removed only after the code importing it. Show the queue and wait for approval of the plan.
7. For each batch: get its approval, delete, run the checks, compare with the baseline. Green: record it, and commit once if commits were asked for. Red: restore this batch, mark its items risky with the failure, go on.
8. After each batch search for new orphans. Add them to the table with new proof, never into a running batch.
9. Stop when the stop check holds. Report counts of candidates, removed, restored and risky; one check line per batch; one proof line per removal; what was not searched.

## Stops

- The plan or a batch is not approved.
- The baseline cannot run, so a broken batch could not be detected.
- Someone else is editing the same files: deletions happen in one place only.

## Done means

- Safe list empty, risky items still in the report with reasons.
- Each batch has a check result and each removal a proof line.
- Lessons go to the project's wrap-up: false positives worth remembering, and names that are built at runtime.

## Failure modes

- Two helpers edit one tree and overwrite each other.
- A dependency goes before its last import, and the whole batch fails.
- Orphans are chased forever because no round is allowed to be the last.
