---
name: parity-run
description: "Use when building one platform up to match another or a reference product, such as mobile catching up with web. Builds the missing behaviour in passes with a target and progress log."
---
# Parity run

Close the gap on one surface (a screen, editor or flow) in passes that can each be checked and stopped. The reference is a named outside product or another platform of your own.

## When to use

- A part of your product should do what a reference product or another platform of your own does, such as a mobile client matching the web client.
- The work is too big for one sitting, or another session may pick it up.

## Not for

- Deciding whether to build it at all, or studying the competitor in general.
- A single small fix.
- Copying an outside product's look.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | full |
| scope | one surface |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. **Read both sides.** Your design and product notes, the surface's code, its running screen. Then the reference: an outside product only through access you are entitled to, or your other platform's code and running screen.
2. **Write the target** with <<item:parity-table>>. Look first for an existing table and progress log for this surface and continue them; if there are none, agree a path for each with the user. Rows you could not observe stay marked unverified. The user approves the decisions before any large change.
3. **List the shared files** the surface touches: configuration, stores, shared clients. In these, change only this surface's entries. A change to a shared contract becomes a follow-up item unless the user widens the scope.
4. **Pass 1, shell:** layout, hierarchy, navigation, empty, loading and error states.
5. **Pass 2, depth:** the working flow, options, limits and history.
6. **Pass 3, polish:** the input methods and screen sizes this surface serves, wording, and, where an action costs money, the cost shown first.
7. **In each pass** name one owner of the state. Other components receive values and report events. If behaviour varies by some setting or variant, decide it in one place, not in each component.
8. **Prove the pass** before starting the next: targeted tests for changed logic, a build of the affected package, and the flow used in the running app (browser, device or simulator). An outside call or file path never exercised for real is reported as not tested.
9. **Log it** in that surface's progress log, and record the log's location beside the table. Four headings: complete, in flight, remaining, already broken before this work.
10. **Report** what changed, what was verified, what was not, and what comes next. Update the status column in the table.

Change the pass order if the surface needs it, and say why.

## Stops

- Before large edits, until the target decisions are approved.
- A shared contract has to change shape.
- A behaviour can only be learned by getting round a login, paywall or terms of use.
- A check would spend real money.

## Done means

- Every `ship now` and `adapt` row is done with its proof, or moved to `defer` with a reason.
- The progress file matches the code.
- Unverified behaviour is listed by name.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- Building from memory of the reference. Guessed behaviour behind a sign-in turns into confident wrong features.
- Adding every feature it has. Reject rows that do not serve your users.
- Polishing before the flow works, then redoing the polish.
- Calling a green build parity. It shows the code compiles, not that the flow matches the target.
