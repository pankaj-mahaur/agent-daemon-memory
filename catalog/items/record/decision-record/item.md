---
name: decision-record
description: "Use when nobody remembers why a tool or architecture was picked, a choice needs writing down with reasons and rejected options, or you want advice on explaining it. Writes only with your yes."
---
# Why did we pick this? Record the decision

Keep the reasons behind expensive choices where the next person can find them, so a later reader sees the forces, the other options and the price paid. Records are short, numbered and never rewritten.

## When to use

- A tool, data store, architecture style, sign-in method or hosting choice reaches a conclusion.
- A choice touches several parts, was argued over or would surprise a newcomer.
- Someone asks why something was done this way, or the same argument starts again.
- A draft record is thin, one-sided or too long, or you are unsure the choice is big enough to write down.

A choice you only notice in passing gets a suggestion, never a file.

## Not for

- Version picks, code style, bug fixes, naming and anything cheap to undo.
- Implementing the choice. This workflow decides and writes.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | light |
| scope | project |
| roles | none |
| gate | plan, per-action |
| isolation | none |

### Answering "why"

1. Look in the decisions folder and its index. If the project keeps records elsewhere or in another format, use that.
2. Open the matching records and follow superseded links to the current one. Report its context and decision.
3. If nothing matches, say there is no record. Code and history may give hints; label them as your inference.

### Advice only

Asked how to explain or record a choice well, and not for a file: answer from steps 2, 3 and 7 and the check under Done means, and write nothing.

### Writing

1. Check that it qualifies: costly to reverse, surprising without context, a real trade-off, argued over or narrowing later choices. A proposed draft that already exists keeps its number and file: hold it against steps 2, 3 and 7 and the check under Done means, show the changes and edit it in place after a yes, skipping steps 5 and 6.
2. Write the forces before any option. Test: could someone who was absent predict which options were in play? Weak: "We needed a database." Strong names them: about 200 tenants, each one's data isolated, two of three developers know only SQL, most reads join four tables.
3. If the choice is still open, state it in one sentence and list the files, data, interfaces and users it touches. List every option, odd ones too, since they expose assumptions. Always list keeping things as they are. Weigh at least two real options besides it, each with how it fails and what undoing it costs. If they are close, take the cheaper to undo. If you score them, fix the criteria and weights before scoring.
4. When research settles it, stop once the decision can be made. If two summaries disagree, read the primary document. Mark claims from secondary sources.
5. The first time, ask before creating the folder, index and template.
6. Scan the existing files and take the next number, four digits, never reused. Take the date from the system.
7. Draft from <<item:adr>> or the project's own format:
   - Decision: one to three sentences, no hedging. If you cannot write them, name the missing fact and get it with a time-boxed prototype or measurement.
   - Context: include the honest constraints.
   - Rejected options: each with its real strength and the concrete reason it lost ("two copies of the data path", not "not as good").
   - Consequences: what gets easier and what harder, at least one of them negative.
   - Risks: with mitigation, plus an observable event that would reopen the decision.
   - Dissent: keep it in.
   - Length: about two minutes of reading. Past two pages, move design detail out or split it into several decisions.
8. Show the draft. Write it only after a yes, then add the index row: number, title, status, date. If declined, discard it.

| File | Read when: |
|---|---|
| references/worked-example.md | you want to see the context, rejections and cost of one finished decision |

Options put off go in a small table with the event that would unlock each.

### Changing a record

Status is proposed, accepted, deprecated (with date and reason) or superseded by a number. Write while the reasons are fresh. In an accepted record only the status and superseded-by line change, and an old record is never deleted. A reversal is a new record that links the old one. A choice recorded after the fact says it is retrospective and carries its original date. At design reviews and onboarding, ask whether old assumptions still hold and which decisions were never written.

At the end of a session, propose a record only if alternatives were really weighed and the user settled on one.

## Stops

- No yes to the draft: write nothing.
- Only one option besides no change: it is not a decision yet; find a second or skip the record.
- The user has not settled: record it as proposed only if asked.

## Done means

- The record or the answer is delivered, and the index matches the files.
- Before the record is merged: concrete context, a short decision, two or more options with reasons, one negative consequence or more, status and date.
- No accepted text was rewritten.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- A straw option, one with no strengths, makes the winner look obvious and hides the real trade-off.
- A replaced record has no link forward, so readers follow the old rule.
- A record says "probably" and hides an open question.
- A reason is reconstructed from memory and presented as recorded.
