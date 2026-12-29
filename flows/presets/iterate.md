---
name: iterate
description: "Build in rounds until the checks pass the exit bar, in its own workspace, then apply it to your tree. Typed only: /{{f}}:iterate <task>."
argument-hint: "<task> [--plan]"
context: true
script: iterate-run
---
# /{{f}}:iterate: build until it's right

Task: $ARGUMENTS

{{> rules}}

{{> context}}

{{> mode}}

## Steps

{{> size-up}}

`iterate` needs at least one exit check: a command whose result says whether the task is done. Find it yourself in the project's scripts, CI files and docs (tests first, then type check, lint, build). When there is none, write the smallest test that shows the task is done and use that.

The exit bar is **strict** (no medium-or-worse finding) with **no new failures**. Use **standard** (no critical or high), or **fix everything**, only when the task text says so. With `--plan`, take the plan from `/{{f}}:plan` instead of planning.

{{> choices}}

{{> workspace}}

{{> recall}}

### Rounds

Each round: implement or fix (`implementer`; one escalation one tier up when there is no progress twice in a row, then end with the result so far) → verify and diff (`tester`) → review when the run's diff changed (`reviewer`, `validator`) → when the checks pass the bar, the `evaluator` decides whether to stop. Caps: {{caps}}. When the baseline already fails, say the failing count in one line and go on. A plateau ends as a result: "as good as it got: N medium findings left", listed; it is applied when the checks pass and no critical or high finding is open.

{{> workflow}}

{{> verify-steps}}

For a long run overnight, print the bridge instead of running it (it needs the `ad` runtime):

```print
ad loop "<objective>"
```

{{> finish}}

{{> fallback}}
