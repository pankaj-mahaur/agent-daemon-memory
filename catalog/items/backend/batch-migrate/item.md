---
name: batch-migrate
description: "Use when the same change must be made to all callers, imports or handlers, about 5 to 24 files. Plans units, tries three first, isolates each, retries failures alone and integrates in order."
argument-hint: "[the change to apply]"
---
# Batch migrate

One change, many similar places. The main thread plans and integrates; one worker handles one unit in its own workspace.

## When to use

- A rename, API swap or removed-name replacement across 5 to 24 files under version control. For records or live pages, work on an exported copy, save the originals first and apply the checked result in one reviewed step.
- The units are alike enough that one before-and-after example explains the job.

## Not for

- Parts that differ and each need their own design.
- A schema change: that has its own order of work.
- Restructuring a module while keeping behaviour.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | fanout |
| size | 5 to 24 units |
| scope | the units in the saved list |
| roles | none |
| gate | plan before launch; per-action for merge |
| caps | 3 workers at once; perRun 31 |
| cost-line | 3 + 21 + 1 |
| isolation | worktree |

The cost line reads: 3 trial units, the remaining units (21 at most), 1 integration pass. Retries and repeat trials count against the cap of 31.

1. **Baseline.** Run the check suite before any edit and record what already fails. Note which tests use a fake stand-in: green against a fake does not prove the real integration, so name the real check too.
2. **Define the change once**: before, after, and what must stay as it is.
3. **List the units** by searching for the old name or pattern, and save the list. Each unit has its files and its check command. Units that share a file become one unit.
4. **Use a deterministic tool first** (rename tool, codemod, anchored pattern) where it gets the bulk right. Give only the leftovers to workers. Commit the bulk result and create every workspace from that commit.
5. **Show the cost**: units, agent runs, rough time. Wait for the go-ahead.
6. **Trial three** varied units. Read their diffs and fix the brief until they are right. Then run the rest.
7. **Brief each worker** as a contractor with no context: goal and done, exact files and off-limit files, the example, the check command, no commits, what counts as a blocker, reply OK or FAIL with the check output. Never write "as above".
8. **Run in waves**, one workspace per unit.
9. **Verify each result**: read the diff, re-run the check yourself, confirm only its files changed. A wrong worker sounds as sure as a right one.
10. **Retry failures alone** with a better brief. Look first: a failed worker may have left edits behind.
11. **Integrate in one place**, in list order: take each verified unit's diff, new files included, apply it to the main workspace, run its check and commit it alone. Remove a worktree only after its unit is integrated. Then run the full suite.
12. **Search for the old name again.** Each remaining hit is intentional and listed. Report unit, result, verified or discarded.

## Stops

- The baseline is broken and you cannot say why.
- The three trials cannot be made right.
- The same unit fails twice: do it by hand or report it.
- The run cap is reached: launch nothing more and report the units left.
- Spend or quota errors twice: stop launching and say so. Do not silently switch model or tool.

## Done means

- Every unit is OK or listed with its reason.
- The full suite result is stated next to the baseline.
- No unintended use of the old name remains.
- Anything learned that would help the next batch goes to wrap-up.

## Failure modes

- A test edited to make the change pass hides a behaviour change. Keep bug fixes out of the batch.
- A worker running about three times the median with no output: check it, do not wait.
- A review done while files are still being edited is void: review a finished state.
