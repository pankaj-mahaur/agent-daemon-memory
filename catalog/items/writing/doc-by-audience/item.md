---
name: doc-by-audience
description: "Use when deciding what kind of document to write, or splitting a mixed page by who reads it: tutorial, how-to, reference or explanation, with what each should contain."
---
# Which document to write, by reader

A page written for everyone serves nobody. Choose one reader and one job first. Writing the page is <<item:write-doc>>; keeping it true after a change is <<item:docs-update>>.

## Choose the shape

1. Name one reader and what they must be able to do after reading.
2. Pick the type: **tutorial** (learn by doing), **how-to** (finish one task), **reference** (look a fact up), **explanation** (understand why).
3. Take that cell below for length, content and exclusions.
4. Add one line saying what the page does not cover and where that lives.

## The four readers

- **New contributor:** from clone to something visibly working in about ten minutes. No history. Having to read other pages before the first run means the page failed.
- **Daily developer or user:** an answer in under a minute. Tables and examples, little prose.
- **Operator:** no ambiguity. Exact setting names with the shape of a value, health checks, failure signs, rollback.
- **Future maintainer:** why it was decided, what was rejected, what is fragile, what would reopen it.

Lengths below are starting points, not measured rules.

## Common names

| Name | Reader and type |
|---|---|
| README | new contributor: a short tutorial plus the orientation table, with links onward |
| Runbook | operator how-to |
| Operator guide | operator reference plus how-to entries |
| Decision record | maintainer explanation |

## Tutorial

| Reader | Length | Must contain | Never |
|---|---|---|---|
| New contributor | one or two screens | prerequisites, pasteable setup and run commands, expected result after each, how to run tests | design history, every option, forks in the path |
| Daily user | short; new features only | one worked example on realistic input, with the result | basics they know |
| Operator | one rehearsal on a safe environment | full deploy and rollback with expected output | production values or live targets |
| Maintainer | one guided path | entry point, reading order, one trap per stop | file-by-file listing |

## How-to

| Reader | Length | Must contain | Never |
|---|---|---|---|
| New contributor | under a page | goal, numbered steps, how to tell it worked | background essays |
| Daily developer | under a page per task | task as the title, commands, the common failure | several tasks mixed |
| Operator | one runbook entry | trigger symptom, checks, exact commands, verification, rollback, escalation role | steps that need guessing, untried commands |
| Maintainer | one change recipe | files to touch in order, how to test | line numbers |

## Reference

| Reader | Length | Must contain | Never |
|---|---|---|---|
| New contributor | one orientation table | folders, main commands, glossary | exhaustive lists |
| Daily developer | as long as the surface | per entry: what it does, parameters with type, limit and default, return shape, errors, one example | internals, reasons for existing |
| Operator | tables | settings, ports, health endpoints, limits, alerts | secret values |
| Maintainer | generated where possible | invariants, interfaces, data shapes | hand copies of code |

## Explanation

| Reader | Length | Must contain | Never |
|---|---|---|---|
| New contributor | half a page | what the project does, not how; main parts | full architecture |
| Daily developer | a few concepts | what is needed to predict behaviour | step lists |
| Operator | short | how parts depend on each other and fail | internals with no operating effect |
| Maintainer | one decision record each | context, options rejected, choice, consequences, what reopens it | plans stated as facts |

Write a decision record when the same "why" is asked twice or reversing the choice would be costly.

## Keep out of every page

- Secrets and credentials.
- Intentions written as if shipped.
- Copied code that will drift.
- Commands nobody has run.
- A placeholder that does not say where its value comes from.
- Badges and decoration nobody maintains.

## Common wrong turns

- A README that holds architecture, API reference and changelog instead of linking to them.
- A new parallel page because finding the old one took effort.
- Keeping a page about a removed thing. A mostly right page costs debugging time, so delete it.

## Before you publish

- Reader and goal are clear from the first lines.
- Each command was pasted and run, on a safe environment for anything that changes data.
- Each abstract idea has one example; links and versions are current.
- Someone, or you in a clean checkout, followed the steps from the start.
- The page sits next to the code it describes, and whatever can be generated is.
