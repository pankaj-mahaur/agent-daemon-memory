---
name: feature-doc-folder
description: "Use when a feature spanning interface, backend and state is about to be built and its prep documents need one home. Gives the folder layout and skeletons for plan, spec, contract and states."
---
# Feature doc folder

One folder per feature, written before the code and read by whoever builds it, including a later session with no memory of this one. Use it when the feature touches more than one layer. A one-file fix needs none of it.

## Fill in

Read the manifest, the folder layout and the nearest existing feature first. Then ask the three to five questions whose answers would change the design, such as sign-in, saved state or small screens.

Before writing, list `docs/{feature}/`. If a file is already there, read it, keep what it records and show the change before replacing any of it.

Write only the files that have content, in this order, since each leans on the one before:

| File | Write it when |
|---|---|
| `PLAN.md` | always |
| `API-CONTRACT.md` | the backend is touched |
| `STATE-MACHINE.md` | the interface or a job has more than two states |
| `VISUAL-SPEC.md` | there is an interface, with its design tokens and user-facing text |
| `PROMPTS.md` | the feature calls a model |

- {feature}: folder name under `docs/`. Say whether it is tracked in version control.
- {goal}: one sentence about what a user can do afterwards.
- {decisions}: choices settled, with the reason.
- {steps}: a checkbox list in build order, each step with its test and a review point, each safe to ship alone. As work lands, tick the step and note which is next.
- {out of scope}: what this version will not do. Never leave it empty.
- {risks}: input validation, permissions, secrets, rate limits, accessibility, each with its handling or "not applicable".
- {endpoint}, {request}, {response}, {errors}: exact shapes and id formats.
- {transitions}: from, event, to, and what the screen shows.
- {screens}: each in empty, loading, success and error states, on a narrow and a wide screen.
- {tokens}: the fonts, colors and spacing the product already uses, read from the repository, with where each is defined.
- {prompts}: for each model call, its purpose, the prompt text, the inputs, the expected output and what happens when it fails.

## Skeleton

```markdown
# {feature}: PLAN.md
Goal: {goal}
| Decision | Choice | Why |
|---|---|---|
{decisions}
## Steps
{steps}
Each as: - [ ] step | test | review point
Next: the first unticked step
## Out of scope
{out of scope}
## Risks
{risks}
```

```markdown
# API-CONTRACT.md
## {endpoint}
Request: {request}
Response: {response}
Errors: {errors}
```

```markdown
# STATE-MACHINE.md
| From | Event | To | Shows |
|---|---|---|---|
{transitions}
```

```markdown
# VISUAL-SPEC.md
## Design tokens
{tokens}
## Screens
{screens}
Exact text: headings, buttons, placeholders, error messages
```

```markdown
# PROMPTS.md
{prompts}
```

After writing, give the file paths, the locked decisions and the open questions, and wait for the go-ahead before production code. When the build shows a file is wrong, correct the file first. To resume later, open with: continue from `docs/{feature}/PLAN.md`.
