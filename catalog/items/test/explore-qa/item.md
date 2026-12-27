---
name: explore-qa
description: "Use when you want one screen or flow used like a real, restless user: switching modes, abandoning drafts, replacing uploads and going back, to find leaked or lost state with repeatable steps."
---
# Exploratory QA

Target: $ARGUMENTS

Use one screen or flow as a careful user who has a memory of what they just did, and hunt for state that leaks, vanishes or goes stale.

## When to use

- Someone asks you to use a feature like a real user and break it.
- A screen has modes, drafts, uploads or history.
- A bug is described as random, or "wrong only after switching".

## Not for

- An ordered check before a release: use a browser QA runbook.
- Reading handlers to trace what each click writes, without running the app.
- One control that simply does nothing: triage that bug directly.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one route or flow |
| scope | the route or flow given; time box 30 minutes unless another is given |
| roles | none |
| gate | plan before probing; per-action before anything paid, irreversible or on live data |
| isolation | test data and test accounts only |

1. **Start.** Open the real route in a real browser. It loads, the main action is findable, the main flow starts, and state survives leaving and coming back.
2. **Take the persona.** You switch tabs at random, leave drafts half done, upload the wrong thing, return from history, and expect the screen to make sense after you change a mode or option.
3. **Probe state.** After each action ask what carried over that should not, and what vanished that should stay.
   - Change one setting after another with input already entered.
   - Reset or clear. Then check what was left behind.
   - Add something optional, remove it, add a different one, submit.
   - Open something saved earlier, edit the inputs, then submit.
   - Look at empty, loading and disabled states, and controls that should hide when unsupported.
4. **Edge recipes.**
   - Leave mid-draft and return; reload; use back and forward; open a second tab when state is stored on the server.
   - Open and close overlays and collapsed sections; check focus and state.
   - No data, partial input, double submit, input of the wrong type or size, a click while loading.
5. **Surface extras**, only where they exist:
   - Slow actions: cancel midway, start another, and check which outcome lands where.
   - Device permissions: refuse one, stop partway, try again.
   - Undo: reverse a destructive edit, then reload.
   - Linked items: delete one that others depend on, then undo and reload.
6. **Shrink each fault.** Write down the order of actions as you go. Cut it to the shortest path that still fails, repeat it at least twice more, and mark it deterministic or intermittent. Then continue. Narrow reproductions beat a long list of suspicions. Bugs that look random usually mean shared state.
7. **Hand off** when each control works alone but the end state is wrong: trace which state each handler writes and resets.
8. **Report** the faults and what you did not try.

```text
Route:
Steps to reproduce:
Expected:
Actual:
Likely owner (state holder or file):
Deterministic or intermittent (n of m runs):
Evidence: confirmed in local browser | confirmed by HTTP or DOM only | confirmed by tests or build only | not verified live
```

Without browser automation the last three labels still apply; an HTTP success is not a browser check. Say when a key, account or upload you needed was not available.

## Stops

- The route cannot be opened: report that, with what was tried.
- A probe would cost money, delete something or touch real accounts and no yes has been given. If unsure whether it does, ask.
- The time box ends: stop and list the untried probes.

## Done means

- Each probe is run or listed as untried.
- Every fault has repeatable steps or is marked intermittent with its counts.
- Evidence labels are never blended.
- Lessons worth keeping were offered at wrap-up.

## Failure modes

- Calling unit tests or code reading user testing.
- Reporting a single occurrence as certain, or dropping it because it did not repeat.
- Probing from a fresh page each time: the bugs live in what the last action left behind.
