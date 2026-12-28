---
name: parallel
description: "Plan a change in independent parts, build the parts in parallel workspaces, integrate and review, then apply when the checks pass. Typed only: /{{f}}:parallel <task>."
argument-hint: "<task>"
context: true
script: parallel-run
---
# /{{f}}:parallel: plan → parts in parallel → integrate → review

Task: $ARGUMENTS

{{> rules}}

{{> context}}

{{> mode}}

## Steps

{{> size-up}}

### Plan

Spawn `{{f}}:planner` (`deep`). Parts own files with no overlap, name their dependencies, tier (a part marked high-risk may be `deep`) and skills; parts in one wave are independent; at most 6 parts.

Nobody approves the plan: it goes above the summary, and the work starts.

{{> choices}}

The summary also says that parts are edit-only: tests are written, and run at integration.

{{> workspace}}

{{> recall}}

### Parts, integration, review

1. A precondition agent (`tester`, `fast`) checks the snapshot.
2. Waves of at most 3 parts, each in its own worktree made from the snapshot. A part that depends on earlier parts first applies their owned files' diffs. Implementers never commit; each part ends with a snapshot.
3. The `integrator` applies each part's owned files into the run's workspace (never the user's tree), reports out-of-scope files and does not apply them.
4. Verify and diff in the workspace; review (find, then validate); fix and verify again. Caps: {{caps}}.

{{> workflow}}

{{> verify-steps}}

With the `ad` runtime, background workers are an alternative for next time; print it, never run it:

```print
ad tc <team> && ad sp <team> <part>
```

{{> finish}}

{{> fallback}}
