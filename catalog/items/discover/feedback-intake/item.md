---
name: feedback-intake
description: "Use when someone sends feedback: a screen recording, voice note, screenshots or a message mixing several asks. Separates each ask and question into a numbered list you confirm before any fix."
argument-hint: "<feedback file, folder or pasted text>"
---
# Feedback intake

Feedback: $ARGUMENTS

Listing is not permission to fix. Change no code or design until the user has picked numbers from the list.

## When to use

- A stakeholder sends a screen recording, voice note, marked-up screenshots or a loose checklist.
- A message mixes several asks, complaints and questions.

## Not for

- Parking ideas for later with no fix planned.
- Sorting an existing tracker.
- Writing only the reply to the sender.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | standard |
| scope | one batch of feedback |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. **Take it all in.** For video, take both the speech transcript and the frame at each remark's timestamp, to the end; transcribe voice notes in full; open every image. If you cannot view frames, say so and put each pointing remark ("this one", "here") in as a question. Keep the sender's own words and a locator (timestamp, image name, line) for each remark. If you cannot read a file, say so and do not reconstruct it.
2. **Number the list.** One row per ask, as below. Something you are unsure you understood goes in as a question, not as your best guess. Two asks become one row only if they share a root cause, and the row says so.
3. **Flag conflicts.** Mark any ask that goes against the design system, an earlier decision or the agreed scope or cost.
4. **Check coverage.** Walk the source once more and tick each remark against a row number. A remark with no row is added now.
5. **Record** the rows in the project's existing backlog or review file. Look for it first; do not start a second one.
6. **Confirm.** Send the list and wait. The user answers by number: build, needs a decision, park, or decline with a reason.
7. **Fix one at a time**, in the agreed order. For each: change, check the result where the sender would see it, commit if the user allows commits, mark the row, report `item N of M`.
8. **Late arrivals** get new numbers at the end. They are confirmed like the rest and do not jump the queue unless the user says so. Never renumber.

```text
| # | Sender's words (locator) | Where | What I think is wanted | Size | Open question | State, date |
|---|---|---|---|---|---|---|
```

Size: small, medium, or needs design.

## Stops

- After the list, every time.
- An item needs a design or product decision.
- An item would change scope, cost or delivery date.
- A fix for one item would undo another.

## Done means

- Every row is done, parked or declined, with a date; declined and parked rows carry the reason.
- Each done row was checked in the running result.
- The user has the list of what was done and what was not, by number.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- Starting on the first clear item while the list is half made. A later remark often changes it.
- Summarising the sender's words so far that the complaint turns into a different one.
- Stopping at the first half of a long recording.
- Batching fixes into one commit, so that one rejected item cannot be taken back alone.
