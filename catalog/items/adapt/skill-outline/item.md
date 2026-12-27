---
name: skill-outline
description: "Use when you want a blank SKILL.md file for a project skill, or one format for its skills: headings for trigger, when not to use it, steps, stops, done checks and example requests."
---
# Project skill file

For a skill that lives in one project. First check that no existing skill covers the job; if one does, extend it. A rule for every task belongs in the instruction file, not in a skill.

## Fill in

Put one folder, named after the skill, in the project's existing skills folder, with a `SKILL.md`. Show the draft to the user before writing it.

- {name}: the folder name.
- {what}, {triggers}, {not for}, {neighbour}: the description is all the agent sees when choosing. Use the words, file types and situations a request would carry. At most 200 characters, third person. A vague line such as "Useful for assorted data chores" never loads right.
- {source}, {date}, {drafted by}, {check}: the session, incident or document; the system date; who wrote it (name a model only if one did); how to tell it is still true.
- {when}: the situations it serves, and the near cases it does not.
- {inputs}: what must be given or found before starting.
- {steps}: ordered actions, as a checklist when complex. Verify every command and path now.
- {stops}: what needs a person, and what the skill never does.
- {done}: checks someone can observe.
- {failures}: only those the steps do not already cover.
- {should load}, {should not}: a few real requests and near-misses.

## Skeleton

```markdown
---
name: {name}
description: >-
  {what}. Use when {triggers}.
  Not for {not for}: use {neighbour}.
---
# {name}
Source: {source}, {date}, drafted by {drafted by}. Still current if: {check}

## When to use and not
{when}
## Inputs
{inputs}
## Steps
{steps}
## Stops
{stops}
## Done means
{done}
## Failure modes
{failures}
```

Beside it, keep the examples:

```markdown
Should load: {should load}
Should not: {should not}
```

Keep the main file near 100 lines. Move rare or separate-area detail into reference files one level deep. Add a script only for exact work that would otherwise be rewritten each time. Leave out general knowledge, what the instruction file already says, secrets and machine paths.
