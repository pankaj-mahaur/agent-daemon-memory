---
name: touchpoint-recipe
description: "Use when adding another field, role, enum value or screen type means editing the same several files and one gets forgotten: write the steps down as a recipe with checks."
---
# Touchpoint recipe

A short skill for one repeating kind of change: another upload type, job type, endpoint or saved form. It turns the change into a checklist. If the file list differs each time, it is not a recipe.

## Fill in

Look for an existing recipe for this change first and edit it. Pick one finished, ordinary instance as the reference and read all of it. With history, list the files that changed together when it was added. Then search for its name to find registrations (enums, maps, index files, lists): edited lines are what people miss, not new files.

- {change}: a short lower-case name for the change, with hyphens.
- {triggers}: the phrases that ask for the change. They go in the description.
- {reference}: path of the instance to mirror.
- {count}: the number of touchpoints; state it in the description.
- {preflight}: the few files to open each time and what to look for.
- {touchpoints}: numbered in dependency order (data shape, contract, pure helpers, handler, registration or client). Each has a path, only the lines that differ, its own check, and when to skip it. Mark generated files so nobody edits them; say where the type checker catches a missed entry.
- {variants}: if there are two shapes (say, local or delegated), the rule to choose and the reference for each.
- {conventions}: rules a copy easily breaks, each with its consequence: the one way to build a key or name; a value that must match across two steps; write the record before the external call so a failure can be swept up; a job may run twice, so check for finished work first.
- {states}: what a person sees: idle, working, success, error.
- {smoke}: exact commands and expected output, ending in proof of the effect (the row, file or message). A passing build proves nothing about that.
- {out}: tempting follow-ups and where they belong. Label temporary shortcuts and when they must change, so they are not copied as rules.
- {truth}: the files that win if the recipe disagrees. Update the recipe when the reference changes.

Before saving, confirm every path and command exists, leave open only what the recipe's user supplies at use time, and show the draft to the user.

## Skeleton

```markdown
---
name: add-{change}
description: "Use when adding {change}: {triggers}. {count} touchpoints."
---
# Add {change}

Reference: {reference}
## Read first
{preflight}
## Touchpoints
{touchpoints}
## Variants
{variants}
## Keep
{conventions}
## User-visible states
{states}
## Smoke test
{smoke}
## Out of scope
{out}
## Source of truth
{truth}
```
