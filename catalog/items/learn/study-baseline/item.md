---
name: study-baseline
description: "Use when starting a study of past sessions or auditing loaded rules: record what instruction files, memory notes and skills claim, as a table to verify against history."
---
# Study baseline

The first step of a study of how someone works with a coding tool. Write down what the instruction files, memory notes and skills already claim, as claims still to be checked. Do it before reading any session history, or the history colours the list and you only rediscover what was written.

## Fill in

Look for an earlier baseline first and update it instead of writing a second one. Read only files the person owns and agreed to have studied. Name files, never paste secrets, contact details or other people's data, and keep the result local.

- {date}: the day you read the sources.
- {sources}, {count}, {state}: global and project instruction files, agent memory notes, memory tool profiles, project context notes, skill folders. Count by listing the folders. Mark sources that are empty or unfilled templates.
- {themes}: start with language and explanation style, autonomy (act or ask), version control and session habits, precision, tool rules, quality bar, engineering patterns the person has validated, how skills should be written and triggered. Add or drop to fit.
- {clusters}: if there are many skills, group them (workflow discipline, debugging, domain work, project specific, learning and handover, design). A big group shows where the pain was.
- {claim}: one behaviour you could see in history. "Commits after each unit of work" can be checked; "cares about quality" cannot. Include what memory notes say about working rhythm, corrections and stale entries.
- {file}, {claim_date}: where it says so, and its date if it gives one.
- {tension}, {question}: two claims that cannot both hold, such as "ask first" and "never stop to ask". Do not settle it; write the question history should answer.
- {max}: rows in the claims table, default 20. Keep the claims that change behaviour, the dated strong rules and the tensions.

Leave the verdict and evidence cells blank: the step that reads history fills them with confirmed or contradicted, and adds "new" rows for behaviour no file claims. A claim is what a file says, not a fact. To judge the notes themselves for rot, use <<item:memory-staleness-patterns>> afterwards.

## Skeleton

```markdown
# Prior-knowledge baseline ({date})

## Sources read
| Source | Count | State |
|---|---|---|
| {sources} | {count} | {state} |

## Claims by theme
### {themes}
- {claim} ({file}, {claim_date})

## Skill clusters
{clusters}

## Tensions
- {tension} -> question for history: {question}

## Claims to verify (at most {max})
| # | Claim | Source file | Verdict | Evidence |
|---|---|---|---|---|
| 1 | {claim} | {file} | | |
```
