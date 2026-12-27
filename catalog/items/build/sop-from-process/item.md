---
name: sop-from-process
description: "Use when a team routine should be written down so a new hire or stand-in can do it the same way. Makes an SOP from notes or talk: steps, who does each, checks and exceptions."
argument-hint: "[process name or notes]"
---
# SOP from process

Write down the process as it is done, mark what you did not see, and have someone else walk through it.

## When to use

- "Write an SOP for client onboarding" or any repeated routine.
- One person is the only one who knows how something is done.
- Notes or a voice transcript about a routine need to become a procedure.

## Not for

- A one-off task.
- A process still being designed. Decide it first.
- Automating the routine.
- A policy that states rules without steps, or product documentation.
- Passing on the state of unfinished work to the next session or person.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one process |
| scope | doc |
| roles | none |
| gate | plan (scope), per-action for publishing |
| isolation | none |

1. Search for an existing procedure on the same thing. If there is one, update it; keep one canonical copy.
2. Fix the scope: name, the trigger that starts it, the result that ends it, who reads it, what is outside it.
3. Gather from what exists: notes, messages, forms, a walkthrough with whoever does it. Ask only for what is missing: who does it, with what, how they know it worked, what goes wrong.
4. Mark each statement observed, told or assumed. Unknowns stay as open items with who can answer. Invent nothing.
5. Draft in this order: purpose, document owner, version, review date; roles; needed before starting (access, files, inputs); procedure; end state; exceptions; never do; open items.
6. Write one action per numbered line, with one role, its input and its output. Add a check wherever a mistake is costly. Write branches as "if X, go to step 7". Name each handoff.

```text
4. Accounts: send the first invoice.
   Input: signed quote. Output: invoice number in the client record.
   Check: amount equals the quote. If not, go to exception E2.
```

7. With several roles, add a small table of who does, who signs off and who is told, with exactly one accountable role per step.
8. For each exception: how to notice it, what to do, how to undo it, when to stop and whom to ask.
9. Test it on paper or a test record. Someone who did not write it walks a recent real case using only the text, comparing each step with what happened; do not repeat sends, payments or account changes. A live run waits for the next real case, with the usual owner present. Fix each place they had to guess. With no second reader, do a fresh reading against the case yourself, mark the document "not yet tested by a second person" and add that to the open items. When you run it with the person, give one step and wait for the result.
10. Set the review interval (ask; suggest six months) and the events that force an earlier review: a tool change, a role change, a failure.

## Stops

- Nobody can say what starts or ends the process.
- Two sources describe a step differently: show both and ask.
- A step needs a password or key in the text: write where it is held instead.
- No role will own the document.

## Done means

- A reader who did not write it got through a real case without guessing, or a fresh reading against one was done and the document says it is not yet tested by a second person.
- Every step has one role; every costly step has a check.
- Open items and assumptions are visible.
- An owner role and a review date are on the first page.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- Writing the official process rather than the one people follow. Record the gap.
- Verbs with no visible result, such as "handle" or "process".
- Screen and button names everywhere, which go stale first.
- Reasons mixed into steps until nobody can follow them. Move them to notes.
- Personal names instead of roles.
