---
name: decide-council
description: "Use when you want a council to weigh in on a hard choice, such as rewrite or patch, stay or move, go or no-go: three fresh subagents argue from different angles, then you get one verdict."
argument-hint: "[the decision to make]"
---
# Council to decide a hard call

Four views that cannot anchor on each other: yours, written first, and three fresh subagents that never see the conversation.

## When to use

- You have weighed the options and more than one still holds up.
- Something costly to reverse is about to start, or the user asks for an outside check.
- An opinion formed early in a long exchange has not been tested since.

## Not for

- Code review or checking that output is correct.
- Producing a plan, implementation steps or an architecture from scratch. Choosing between options already drafted, architectures included, does fit.
- Questions with a checkable answer, or obvious tasks.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | panel |
| size | light |
| scope | brief |
| roles | none |
| stop | check: the verdict block is written from all three answers; caps; stagnation: a follow-up brings no new argument |
| caps | rounds 2, perRun 6, wave 3 |
| cost-line | 3 agent calls |
| gate | decision |
| isolation | none |

1. State one question: what is being decided, the constraints, what success looks like. If it is vague, ask one question.
2. Collect only context that could change the answer, a few snippets or numbers. Never the transcript.
3. Before any other voice, write your position, its three strongest reasons and its main risk. Label it the in-conversation view, weighted to maintenance and the long term.
4. Say that 3 subagents will run. Launch them together on the default model tier, never above the user's own, each given only the question, the context and one angle:
   - challenger: doubt the way the question is put and name a plainer option
   - practitioner: what it takes to do and to live with, and what users will notice
   - risk checker: where it breaks, what that costs and how hard it is to undo
5. Ask each to answer briefly and to commit: the choice, the reasons that carry it, where that choice is weakest, and anything the question left out.
6. Show the raw positions before the verdict. Drop no view without a reason, say whether any changed yours, and quote the strongest dissent word for word. If most of the fresh voices reject what you wrote first, reopen your position instead of explaining them away.
7. Close with a few lines: where the voices agree, where they still differ, what you recommend, and which new fact would change it. Say so if a voice showed the question itself was wrong.
8. A second round asks a narrower question; pass the first verdict only if needed, and not to the challenger. End as converged when the recommendation stands, or capped at the limit with the disagreement stated.
9. Offer to record the decision only if it changes something real.

## Stops

- Subagents are not available: say so. Do not play the voices yourself and call them independent.
- The question turns out to have a checkable answer: check it instead.
- Two rounds are used: report as capped.

## Done means

- A written first view, three independent answers and the verdict block are shown.
- A lesson worth keeping was handed to wrap-up.

Check: no subagent prompt contains your position or the conversation.

## Failure modes

- Skipping the first written view, so the summary echoes the others.
- Hiding disagreement to look decisive.
