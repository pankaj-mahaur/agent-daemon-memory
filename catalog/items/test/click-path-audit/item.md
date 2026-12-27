---
name: click-path-audit
description: "Use when a click or save has no visible effect, or the screen keeps an old value, and nothing is logged. Traces what each control calls and writes, in order, to find overwrites and gaps."
argument-hint: "[page, feature, store or whole app]"
---
# Click path audit

A screen can end up wrong although no single function is at fault. The fault then sits between functions, in the order in which they write and overwrite data. Finding it is a reading job: follow each write from the control to what is finally shown.

## When to use

- What is on screen after an action does not match the action, and nothing is logged.
- Several features now write to the same state, or that state was reorganised.
- Before shipping, you need to know that flows which move money or data leave the right values behind.

## Not for

- An exception, or a control with no handler at all: start from the error with <<item:debug-triage>>.
- A problem that client state does not cause: if the values held there are right all along, look elsewhere.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | standard |
| scope | project |
| roles | none |
| gate | plan, per-action |
| isolation | none |

With React, also read [the React notes](references/stack-react.md).

1. Set the scope, because tracing is expensive: one page or feature; after a store change, every caller of the changed actions; the whole app only before launch or after a large refactor.
2. Build the action map before looking at any control. For each store, context or reducer in scope, list each action or setter with the fields it sets and the fields it clears on the side. Flag any action that clears a field another action owns.
3. For each control (click, submit, change, key press) write its handler's calls in order. Note what each reads, writes and resets, then follow effects and subscribers watching those fields.
4. For each field the control should change, put the trace to these questions in order and stop at the first "no".

| Question | Where a "no" comes from |
|---|---|
| Is the write reached? | a condition that is false at that moment, a path that ends after validation, a call to something removed |
| Is the value built from current data? | a callback or awaited code still holding what it read earlier |
| Does the write last until the user sees it? | a later call in the same handler, an effect or subscriber, a slower request that answers last |

5. Then compare the whole end state with the label. Writes can all succeed while a promised one, such as the actual save or send, was never written.
6. Report one entry per finding: severity, control and file with line, the question that failed, numbered trace with what each call sets or resets, expected result, actual result, fix. Rank severity by what the user loses, with data or money first.
7. In a large app, finish the action map in one pass, then work one page or feature at a time with the map beside you.
8. After the findings are agreed, fix them one at a time with a regression test each. Before reordering calls or changing an action, check its other callers.

Example: the "page 3" button of a result list stores the new page number. An effect meant to return to page 1 on a new search watches the whole query object, page included, so it fires too and the list stays on page 1. The fix makes the effect watch the search text only.

## Stops

- The store or action source cannot be read: say which paths are unaudited.
- A fix would change what other callers of a shared action see: show them and ask first.

## Done means

- Every control in scope has a trace or is listed as skipped.
- Each finding names the conflicting calls, and each fix has a test seen failing before it.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- Auditing controls before the action map exists, so resets stay invisible. This loses the most.
- Judging functions one by one.
- Ignoring effects and subscribers, which act after the handler returns.
- Auditing the whole app for one broken button.
