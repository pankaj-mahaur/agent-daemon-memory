---
name: gap-taxonomy
description: "Use when you have found something missing or broken in a project's agent setup and need to name its class, the artifact that closes it and how severe it is."
---
# Gap classes

Give each gap one class. The class suggests where to look and what closes it; the severity is a starting value that the evidence can raise or lower.

Severity: **critical** loses data, leaks a secret or breaks the live system; **high** is wrong in a realistic case or forces rework; **medium** is wrong at an edge or will cause the next bug; **low** is clarity or tidying.

## Knowledge

| Class | Detection hint | Closes with | Severity |
|---|---|---|---|
| K1 wrong or missing command | a documented command fails on a clean checkout, or sessions keep hunting for it | fix or add one line in the instruction file | high |
| K2 undocumented trap | a fix commit or repeated failure whose cause is invisible in the code | a line beside the code it concerns, or a learning | high |
| K3 stale instruction | a doc names a path, flag or tool that is gone | edit or delete the line | medium |

## Behaviour

| Class | Detection hint | Closes with | Severity |
|---|---|---|---|
| B1 correction without a rule | the same correction given three times | rule line, or a hook or lint if it can be tested by machine | medium |
| B2 unwritten procedure | the same multi-step chore done by hand from memory | checklist or skill | medium |

## Skills and instructions

| Class | Detection hint | Closes with | Severity |
|---|---|---|---|
| S1 broken or stale skill | its commands fail, or it was not followed when it should have been | repair or retire it | high |
| S2 duplicate or overlap | two items answer one request and the choice varies | merge, or state the boundary in both descriptions | medium |
| S3 over budget | instruction file beyond about 200 lines, or skill descriptions cut short in the listing | move detail into files loaded on demand, shorten, remove | medium |

## Safety

| Class | Detection hint | Closes with | Severity |
|---|---|---|---|
| F1 unguarded risky step | deploy, release or migration with no written steps or way back | checklist with rollback | critical |
| F2 unmarked protected area | generated, vendored or production paths that nothing says to leave alone | rule, plus a permission or hook the user sets | high |
| F3 missing or flaky check | a behaviour nothing tests, or a check that passes and fails on the same code | test or repaired check | high |

## Records

| Class | Detection hint | Closes with | Severity |
|---|---|---|---|
| R1 lost working state | a new session redoes work or asks what was in progress | handoff, session log or backlog habit | medium |
| R2 unrecorded decision | a settled question is reopened, or a choice is undone by someone who did not know why | short decision record | low |

## Field

| Class | Detection hint | Closes with | Severity |
|---|---|---|---|
| X1 absent field standard | work in this field normally has a gate (accessibility, privacy, store review) that no file mentions | adopt an existing item, or an add-on for it | high |

## Before you pick the remedy

- Prefer the cheapest thing that holds: a machine check over a rule, a rule over a skill.
- A rule or doc does not enforce anything. For a critical gap, say what stops the mistake if the text is ignored.
- If a capable agent would get it right by reading the code, it is not a gap.
- When two classes fit, take the more severe one and name the other in the row.
