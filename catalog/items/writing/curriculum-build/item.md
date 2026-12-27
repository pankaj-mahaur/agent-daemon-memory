---
name: curriculum-build
description: "Use when you want a lesson, course section or training pack, often from your own notes, with exercises and an answer key. Sets testable goals, cites sources and checks answers cannot leak."
argument-hint: "[topic, notes or folder]"
---
# Curriculum build

A lesson or training pack that can be checked: what the learner can do afterwards, where each claim comes from and whether the answers stay hidden.

## When to use

- A lesson, course section, workshop or training pack is wanted, from a topic or your notes.
- Exercises with solutions or an answer key are needed.

## Not for

- Explaining one thing simply.
- Only outlining a whole course.
- A tutor or quiz feature that answers learners live. Use <<item:grounded-answer-design>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | full |
| scope | brief |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Frame. Ask for audience, level, session length and prerequisites if they are not given.
2. Goals. Write outcomes a learner can be checked on, with a verb you can watch: build, compare, spot the error. "Understand" fails this. Show goals and outline; wait for a yes. A section of several modules also gets a map: module, outcome, prerequisite, assessment.
3. Source pack. Collect the passages the lesson may draw on, and point each claim to one. Read the passage against the claim: a source in the pack on the same topic may not support it. Where sources are silent, cut the claim or mark the gap, as in <<item:no-invented-facts>>.
4. Lesson, in this order: objective, hook, explanation, worked example, practice, check for understanding, homework, materials. Give each part minutes and add them up against the session length.
5. Exercises. Order and name them the way the material already does; otherwise pick one plain scheme. Give each a task, a starting point for the learner and a worked answer, plus a note on the idea behind it where that helps. Keep answers and keys out of learner files, and leave nothing unfinished. For code, the worked answer runs and passes, and the starting point fails only for the intended reason. After any reorder, check the links again.
6. Leak check. Search everything the learner receives (pages, page source, data files, metadata, file names) for solution text. Hidden on screen is not absent. For a web or app exercise, follow <<item:hidden-data-leak-check>>.
7. First-time walkthrough. Follow only what is on the page, using nothing you know from writing it. For a web page, also try keyboard only and a narrow screen. Show an unsupported option as unavailable, with the reason.
8. Review against a rubric written from the goals: each goal is taught, practised and checked.

## Stops

- Goals and outline not agreed: write no content.
- A claim has no supporting passage: it does not go in as fact.
- Solution text reaches the learner: do not hand over.

## Done means

Answer each yes or no.

- Each goal maps to teaching, practice and a check.
- Timings add up.
- The leak search found no solution text.
- The walkthrough was done, and what it could not cover is named.
- Corrections worth keeping were offered at wrap-up.

## Failure modes

- Sounding sure where the sources are silent.
- Skipping a step in the walkthrough because your memory fills it in.
- A key left in a data file or in a file name the learner can see.
