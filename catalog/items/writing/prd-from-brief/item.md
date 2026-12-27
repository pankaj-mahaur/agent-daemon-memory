---
name: prd-from-brief
description: "Use when a thin brief, rough feature idea or one-line ask must become a product requirements document or spec. Agrees what to build and why, and marks guesses and open questions."
argument-hint: "[brief text or file]"
---
# PRD from a brief

A thin brief in, a requirements document out that says what and why. It is not a build plan.

## When to use

- A feature idea, client note or one-line goal has to become requirements before design or build.
- The brief names a solution but not the problem, the users or the limits.

## Not for

- A discussion where the choices are already made: that only needs writing up.
- A blank set of headings to fill in by hand.
- Cutting an agreed document into tickets.
- Ranking a backlog, interviewing customers or writing a construction plan.
- A change you can finish in one sitting: say so and skip the document.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | standard |
| scope | brief |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Read before asking: the conversation, current behaviour in the project, its own domain words, recorded decisions on this area. Use those words. Raise a conflict with a recorded decision; never override it quietly.
2. Settle the problem: who has it, what they do today, what shows it (tickets, usage numbers, complaints, interviews) and what happens if nothing is done. Tag each line `evidence` or `assumption`. If the brief names only a solution, ask what problem it solves.
3. Ask only what you cannot find and what would change the document, 3 at most per turn. Unanswered goes to Open questions, with what it blocks. Never fill it with a guess.
4. Pick the size: one page for a small single-team feature; a fuller document (flows, dependencies, security and privacy, risks, rollout) across teams; a short exploration note when nobody is sure it should be built.
5. Before the solution, set 3 to 5 success measures tied to user value, not to shipping. Each has a current value or `unknown`, how it is measured, and a target only if one was given.
6. Describe the solution from the user's side, with the main flows.
7. Go through each kind of user and what they meet: first use, nothing to show yet, failure, lack of access, backing out and administration. Write what each needs as a numbered story that names who, what they need and why, with acceptance criteria as state, action, visible result. Replace "fast" or "easy" with something observable.
8. Mark the criteria that block release: those whose failure would lose data, money, access or trust. Name automated checks only where the team has agreed to them, following how the project already checks this area. Ask the user to confirm the marked set before calling the document final.
9. Keep settled choices apart from live ones. Record each settled one with who made it, including what data is kept and what must not change; the rest goes to Open questions. State behaviour and limits; how to build them belongs to the construction plan.
10. Out of scope: the nearby things a reader would assume are in, each with a one-line reason. Ideas that surface while writing land here or in Open questions.
11. Review it: every story traces to the problem and can fail a check; every measure can be measured; assumptions are tagged; nothing contradicts a recorded decision. For a large one, have a reader who missed the conversation say what to build and what not to.
12. Look for an existing document on this feature and offer to update it; otherwise save a new file in the project or draft for its {issue tracker}. Show the text, and publish to a tracker only when asked.

## Stops

- Nobody can name who has the problem: stop and write the exploration note instead.
- The release-blocking criteria are not confirmed: mark the document as a draft.
- Publishing waits for your request.

## Done means

- Problem, users, measures, numbered stories with criteria, out of scope and open questions are all present.
- Each claim is tagged evidence or assumption, and no number or quote is invented.
- The review pass in step 11 ran.
- A lesson about this product or its users was offered at wrap-up.

## Failure modes

- A feature list with no problem behind it: it gets built and unused.
- Happy-path stories only; the errors and permissions get decided during the build.
- A plausible number or user quote added to make the case stronger.
- Measures that count activity (screens built, events fired) instead of the user's gain.
