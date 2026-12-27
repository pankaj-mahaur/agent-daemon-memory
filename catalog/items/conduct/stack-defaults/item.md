---
name: stack-defaults
description: "Use when starting or reviewing a Next.js or Django feature and you want quality defaults: page states, input checks, stack basics."
argument-hint: "[nextjs|django] [feature]"
---
# Stack quality defaults

Pick one stack and hold new work to its defaults. This sets the bar; your normal build or review does the work.

## When to use

- Starting a feature in a Next.js or Django app.
- Reviewing new code there against a baseline.

## Not for

- Choosing a framework.
- Fixing one CSS or runtime bug.
- Project-specific facts, or a stack's deeper traps.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | 1 feature or diff |
| scope | one stack |
| roles | none |
| gate | plan (the stack choice) |
| isolation | none |

1. Pick `nextjs` or `django`. If not named, read the project manifest. Still unclear: ask. Never choose for the user.
2. Read the project's own standards and layout. Where they differ from these defaults, theirs win; say where.
3. Apply the common defaults:
   - every data view has loading, error and empty states, including lists and forms inside a page;
   - data from outside, content services included, is checked before use;
   - with a UI: semantic markup, keyboard use works, smallest screen designed first;
   - types where the language offers them;
   - no dead code and no abstraction for a need that does not exist yet.
4. Read and apply only the matching file: `references/stack-nextjs.md` or `references/stack-django.md`.
5. Report each default as met, not met (with file) or not applicable.

## Stops

- The stack is unknown and the manifest does not settle it.
- Meeting a default means restructuring the existing project: propose it, do not do it.

## Done means

- One stack was chosen and only its file applied.
- Every default has a verdict, and "met" means you saw it: the state rendered or the code read, and you say which.
- Deviations kept for the project's sake are listed.
- Lessons worth keeping were offered at wrap-up.

## Failure modes

- States added to the happy-path page only; the list and the form inside it stay blank on error.
- A preset read as facts about this project.
- Version behaviour stated from memory. Check the installed version's official docs.
