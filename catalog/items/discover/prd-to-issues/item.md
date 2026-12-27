---
name: prd-to-issues
description: "Use when a plan, spec or requirements document has to become tickets or cards. Splits the work into thin end-to-end slices, shows what waits on what and who can do each."
argument-hint: "[document path or tracker item]"
---
# Split a plan or spec into tickets

Cut a plan into thin vertical slices that can each be built and checked alone, in dependency order.

## When to use

- A requirements document, plan or specification must become tickets.
- Work has to be shared between several people or agents.

## Not for

- Writing the requirements document; use <<item:prd>> for its shape.
- Writing a single item; use <<item:issue>>.
- Sorting items that already exist; use <<item:issue-triage>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | standard |
| scope | doc |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Take the material from the chat or the named document. For a tracker item, read the body and every comment.
2. Read the related code and recorded decisions, so titles use the project's own words.
3. List what the document promises, user stories or outcomes, as the coverage list.
4. Cut slices that each cross whatever layers one visible result needs, tests included, and can be tried on their own. When unsure, cut smaller. Phases are a better cut for research, or where the project already works that way.
5. Note what each slice waits for. Where slices wait on each other in a circle, merge them or move the shared part into an earlier one.
6. Tick the coverage list against the slices and name whatever is left over.
7. Give each slice at least one acceptance check. Then mark who can carry it to done: an agent working alone, or one that needs a person, naming what the person adds, such as access only they hold or a call on risk or taste.
8. Show a table: title, waits for, covers, mark. Under it, name the cuts you are least sure of and why. Revise until the user approves.
9. Create items in an order where everything an item waits for already has a real identifier. With no tracker, write one numbered file per slice in a documentation folder, after checking which numbers exist. With a tracker, print the commands for the user to run in batches, wait for the identifiers they return, then fill those into the next batch. Never guess an identifier.
10. In each body say what will work when it is done, how to check that, what it waits for (or that it can start now) and the source item if any. Describe behaviour, not code locations, which go stale; where a decision is a data shape or a rule, state it exactly.

Ask once which tracker and labels to use; save them in the project's instruction file only with consent.

## Stops

- The user has not approved the draft: publish nothing.
- A story fits no slice: ask whether it is out of scope.
- Write only to the new items. The plan behind them is input: link to it, and leave its text and status to the user.

## Done means

- Every story is in a slice or explicitly dropped, and the dependencies have no cycle.
- Every item has a check, a mark and its blockers.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- All schema first, then all screens: nothing can be verified until the end.
