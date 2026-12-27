---
name: scope-brief
description: "Use when a project needs its limits set before planning. One page for what it includes and excludes, a measurable goal that says what done looks like, constraints and open questions."
---
# Scope brief

One page, filled before any plan. Unknowns go under open questions, not guessed into the goal.

## Fill in

- {title}: the piece of work.
- {problem}: who has it and what it costs them now.
- {goal}: a result you can check, with number and date, such as "checkout errors under 1 in 100 by March". "Improve checkout" fails.
- {proof}: how and where you will measure it, and today's value (or "not measured yet").
- {in_scope}: the few things that will be delivered.
- {out_scope}: things a reader would reasonably expect and will not get. If this is empty, you have not found the edge.
- {constraints}: deadline, budget, people, systems that must not change, legal limits.
- {taste_calls}: choices that stay with the requester, such as name, look, wording and pricing. Offer options for these; do not settle them.
- {open_questions}: each with who answers, by when and the default if nobody does.
- {agreed_by}: who said yes, and the date. Leave blank until they have.

## Skeleton

```markdown
# Scope: {title}

Problem: {problem}
Goal: {goal}
Measured by: {proof}

In
- {in_scope}

Out
- {out_scope}

Constraints: {constraints}
Requester decides: {taste_calls}
Open questions: {open_questions}
Agreed by: {agreed_by}
```

Once agreed, this is the input for a requirements document or a plan. A later addition changes this page first, with what moves out or slips to make room.
