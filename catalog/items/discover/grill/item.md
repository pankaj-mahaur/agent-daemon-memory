---
name: grill
description: "Use when an idea, plan or design is still vague or needs a stress test. Asks one question at a time with a recommended answer; a docs option checks it against what the project has written."
argument-hint: "[idea or plan] [glance|full] [docs]"
---
# Grill

Question the user about an idea until every open branch is settled. You bring a recommendation to each question; the user decides.

## When to use

- An idea arrives in a sentence or two and the important choices are not made.
- A plan or design should be stress-tested before work starts.
- The user asks to be questioned or interviewed until nothing is left open.

## Not for

- Choosing between known, close options. Compare them side by side instead.
- Breaking a tie between judges or views.
- A go or stop verdict on whether an idea is worth doing.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | full, or glance |
| scope | brief |
| roles | none |
| gate | decision |
| isolation | none |

1. Read the idea as given. List the decisions it depends on, and order them so that a decision others rest on comes first.
2. Pick the size. Glance asks only the few questions that could change the direction. Full walks every branch. Default to full.
3. Decide on docs mode. Turn it on when the user passes the docs option or a decisions folder exists.

| File | Read when: |
|---|---|
| references/docs-mode.md | docs mode is on |

4. Before each question, look for the answer in the code and documents. If it is there, say what you found and where, drop that question and take the next branch. Then picture the work under each likely answer. If it comes out the same every time, do not ask: list the point as open with your default, where the user can overrule it. Of the questions that remain, take the one whose answer would remove or reshape the most others; on a tie, the one that is hardest to undo later.
5. Ask exactly one question, then wait. Give your recommended answer and a short reason. When the choices are known, letter them so one character answers. Shape:

```text
Who can delete a shared record?
A. Only its creator
B. Anyone who can edit it
Recommended: A, because a delete cannot be undone here.
```

6. Follow the branch the answer opens before moving to its neighbour.
7. After each answer, check it against earlier ones. If it changes one, say which and reopen it. When a branch is settled, restate it in one line: number, choice, reason, source.
8. Keep going until every branch is settled or listed as open. There is no target number of questions. Before you stop, imagine starting the work from your notes alone: a choice you would have to guess, and that matters, is one more question. The user can end at any point by saying "wrap up".
9. Close with the idea as it now stands, in two or three sentences that say what changed since the start, then two lists. Give them in the reply, and in a file only if the user names one.
   - Decisions: each with a plain number (1, 2, 3) so later text can point to it, then the choice, the reason ("none given" if there was none) and the source: the user, or the file. List only what the user actually chose or what you found in code or documents.
   - Open items: a table with the item, its options and a suggested default.
   - If the session showed a lesson worth keeping, offer it to the user after the lists.

A recommendation the user never answered is an open item, not a decision.

When the list is agreed, it can feed a requirements document, a decision record or <<shipped:plan>>.

## Stops

- The user asks to wrap up: stop asking and write the two lists.
- Two answers contradict each other: show both and ask which stands.
- A project file the user has not named: do not write to it.
- An answer needs someone who is not present: record it as open, with who has to answer.

## Done means

- Every branch is decided with a number or listed as open.
- Every question carried a recommendation, and its answer could have changed the work.
- Nothing was asked that the code or documents could answer.
- In docs mode, each conflict with a written convention was named when it appeared.
- Any lesson worth keeping was offered at wrap-up.

Check before you close: walk your list from step 1 and point to the decision number or open item for each entry. An entry with neither means you are not finished.

## Failure modes

- The easy questions come first, the user tires, and the one that decides the rest is never asked.
- A decision is kept without its reason, and the next reader asks the same question again.
- Every small choice becomes a formal decision record and nobody reads them.

## Project add-on

Empty by default. A project can add its decisions folder, glossary file and the branches it always wants asked.
