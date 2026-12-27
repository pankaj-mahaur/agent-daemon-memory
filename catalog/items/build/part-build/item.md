---
name: part-build
description: "Use when implementing the next step, stage, phase or milestone of a plan or roadmap: build only that piece, run tests, open a pull request and get it reviewed. It never merges on its own."
---
# Part build

Carry one part from its plan row to a reviewed change. The trap that costs most is building on a part that is not finished: an open decision or a red test underneath gets buried under new code.

## When to use

- A written plan exists and one part of it is next.

## Not for

- Planning, or changing scope. A scope change goes back to the plan.
- A one-off fix with no plan.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one plan part |
| scope | the files the part's brief allows |
| roles | none |
| gate | plan before the build starts; per-action before push, change request, merge and deploy |
| isolation | worktree |

Settle first: plan and part id, target branch, check commands, review bar (default: nothing medium or worse open), deploy probe.

1. **Pick.** Read the plan's order and status notes. Do not start if the part waits on a decision of the user's, or if the part before it has a red test or an open finding of medium severity or higher.
2. **Brief.** Copy scope and done-when from the plan word for word. Add the base commit, allowed files, files other running parts are changing, reserved migration numbers and what is off limits. `part-brief` has the shape. Show it and get a yes.
3. **Isolate.** New worktree and branch from the base commit, clean dependency install there. Leave the shared checkout on its branch; other sessions use it.
4. **Map, then slice.** Before adding an abstraction, find who calls the code today and where the state lives. Build thin vertical slices (schema or migration, then service, then screen), not one whole layer after another.
5. **Build.** Small steps. Test first for pure logic; show a bug with a failing case before fixing it. A delegated builder does its one part and reports; only the main session ticks the plan.
6. **Check.** Run types, tests, build and the part's own commands, then use the real flow and watch the result. A clean type check proves nothing about behaviour. Review your own diff and fix down to the bar.
7. **Break the guards.** Commit the part first, or save a copy of the file. Then, for each protection the part adds (auth, quota, delete, consent, feature flag), one at a time: remove it in your worktree, see a named test fail, restore from that commit or copy, confirm the diff against it is empty and see the test pass again. Do all of this before publishing. No failing test means a test is missing. Keep a table: guard, change made, test that failed.
8. **Publish.** Push the branch by its full ref name, never a bare push: name the remote, then give `HEAD:refs/heads/<branch>` as what to push, so the current commit goes to that branch and no other. The change request states scope, each done-when as met, not met or blocked with evidence, the commit tested, the guard table, decisions for the user and risks.
9. **Fresh review.** Someone who did not build it follows `fresh-eyes-review`. Fix and have the new head reviewed; after three rounds still open, stop and report.
10. **Merge** only on the user's word, pinned to the reviewed head, so a later push cannot slip in: pass the reviewed commit id to the host's head-match option, or compare the current head with that id just before merging. A project setting may allow merge on green instead. With several changes waiting, test them together in merge order first.
11. **Watch the deploy** to its end, then probe one page or flow and one health endpoint.
12. **Close.** Note what was done, evidence, decisions and next step; update the plan status; remove the worktree. Keep a short state file so a reset session can resume. Report part N of M.

Mark every claim in reports as Run (seen), Inferred (reasoned) or Blocked (needs something missing, such as a device or a key).

## Stops

- Scope grows, an approval is missing or access is refused.
- The same failure twice with no progress: isolate the cause and report it instead of retrying.
- Committing is not allowed: save a patch or stash and say how to restore it.

## Done means

Every done-when line is marked with evidence, the reviewed head is named, the merge happened or is waiting on the user, and the plan status is current. A note never overrides a failed acceptance line. Hand lessons to wrap-up.

## Failure modes

- A list many parts append to (flags, routes, keys) merges cleanly in the wrong order. Read every shared list after a merge.
- One slow file times out under a loaded full run. Rerun it alone before calling it a failure.
- A check turns green because a test was weakened, a permission widened or a dependency changed. Report that, not a pass.
- A failure that shows only after merge or in CI: see `build-gotchas`.
