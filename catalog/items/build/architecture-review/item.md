---
name: architecture-review
description: "Use when a project's structure makes changes or tests hard. Rehearses a few real changes on paper to see what makes them costly, then ranks what to reshape first; edits no code."
argument-hint: "[area of the code, or a change you expect to make]"
---
# Architecture review

Structure is only bad in relation to a change somebody has to make. So this review picks a few changes, rehearses each one on paper, and lets the bill decide what is worth reshaping. If a word such as boundary or layer means different things to the people involved, settle it with <<item:architecture-vocabulary>>.

## When to use

- You plan the next months of work and want to know what to restructure first.
- Small changes touch many files and break something elsewhere.
- Part of the code is too hard to test and you want to know why.

## Not for

- Doing the refactor. This ends with a ranked list.
- A style or bug review of one change.
- Choosing an architecture for something not built yet.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | project |
| roles | none |
| gate | decision |
| isolation | none |

### 1. Pick the changes

Choose 4: two that really happened and hurt, from the history or the user's memory, and two that are likely next, from the plan or open requests. Take them from different kinds of work, so that one noisy area does not decide the result. In a new project with no history, use four likely ones and say so.

Ask what is fixed: a public contract, a stored data format, code another team runs, a date. A proposal that needs one of these to move is priced with that included.

### 2. Rehearse each change

Follow the change through the code as if you were about to make it, and fill in one bill per change.

| Line on the bill | What to write |
|---|---|
| Places | every file that must be edited, and why each one |
| Lookups | what had to be read elsewhere before the edit was safe |
| Lockstep | edits that break something if one is forgotten, with nothing to warn you |
| Proof | the smallest test that would show it works, and what has to be running for it |
| Release | what has to go out together or in a set order |

For a change that already happened, compare the bill with its real commits and the fixes that followed. If they differ much, you misread the code: correct that before the next one.

### 3. Find the cause of each expensive line

| What you see | Likely cause | Reshaping that removes it |
|---|---|---|
| the same edit in several places | one fact is written down more than once | give the fact one home and have the rest read it |
| many lookups for a small edit | the rule is split over files that each hold a piece | bring the pieces together, even if one file grows |
| an edit in one feature breaks another | both write the same data or share a helper with switches | give the data one writer, or split the helper |
| a test needs the whole system | the decision and the outside call sit in one function | compute the decision first, make the call afterwards |
| parts can only be released together | a contract that has no version or tolerance | let the receiving side accept old and new for a while |

A line that is expensive because the problem itself is hard stays. Say so and move on.

### 4. Price the reshaping

Rehearse the same 4 changes again as if the reshaping were done, and write both bills side by side. Keep a proposal when it makes at least 2 of the 4 cheaper, or removes a lockstep edit that has already caused a fault. Then estimate its own cost: files moved, tests to write first, and whether it can land in steps that each leave the software working.

### 5. Report

Give at most 3 proposals, best return first. For each:

```text
<what to reshape, in the project's own names>
Cheaper: <which changes, bill before and after>
Costs: <files, tests needed first, steps>
Could go wrong: <the likeliest damage, and how you would notice>
Based on: <a change that happened | a change expected>
```

After them, list what you looked at and would leave alone, one line each with the reason. This keeps the next review from starting over. Ask which proposal, if any, should be planned as its own piece of work.

## Stops

- No code to read, or no change can be named even after asking: say what is missing.
- Nothing passes step 4: report the bills and say that the structure is good enough for these changes.
- The report is given: wait for the choice. Edit no code.

## Done means

- 4 bills, each traced through real files.
- Every proposal shows its before and after bill and its cost.
- No source file changed.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- Picking the changes to suit a proposal you already had in mind.
- Counting files alone. Ten edits the compiler finds cost less than two that nothing connects.
- Pricing the gain and leaving out the move.
