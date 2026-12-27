---
name: exercise-scaffold
description: "Use when a course plan needs its exercise folders created, or exercises renumbered or renamed. Builds numbered stubs with readmes and runs the course check."
argument-hint: "[plan or change]"
---
# Exercise scaffold

Turn a course plan into folder stubs that pass the course repository's checks. No lesson content.

## When to use

- A plan lists sections and exercises and the folders do not exist.
- An exercise or section is added, moved, renamed or renumbered.

## Not for

- Planning the course or writing what the lessons say.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | one plan or one renumbering |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Find the conventions: where exercises live, how they are numbered and named, what each one holds, which files code needs and which check command exists. What the course already does beats the defaults below.
2. List every section, exercise and part from the plan and mark which already exist. Ask about any unclear number or name. Then show the folders to create, move and rename, and wait for the user's yes before writing. Ask again before any change that is not on that list.
3. If the course has no naming pattern, prefix each section and exercise with its zero-padded place in plan order, followed by a short readable name.
4. Inside an exercise, create the parts the course or plan names, such as a learner's starting point or a reference answer. If neither names any, keep the exercise as one folder and ask before splitting it.
5. Put a readme in every folder that would otherwise be empty, with a title and, ideally, one line on the topic. Where code is expected, add the placeholder files the course's tooling needs to accept it.
6. Create only what is missing and what the plan or conventions call for. Never overwrite an exercise, and do not add links to missing targets or run commands the course does not provide.
7. To move or renumber, use `git mv`. When shifting numbers up, start at the highest so names do not collide. If exercise names carry the section number, a new section number means renaming them too. Check `git status` right after the moves, then fix links to old paths.
8. Run the check command and fix what it reports in your files, until it passes or the same failure returns twice. Without one, list the new folders and confirm each holds what the plan calls for.
9. When asked to commit, stage the new and moved files by name.

## Stops

- The plan gives two exercises one number, or a target folder already holds different work: ask.
- The check fails on files you did not touch: report it and leave them.
- The same failure returns twice: report the output.

## Done means

- Every planned exercise has its folders and parts, none left empty.
- The check passes, or its remaining failures are reported.
- Moves were made with `git mv`; a short stub edited afterwards may show as delete plus add.
- What already existed is listed.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- Git ignores empty folders, so a skeleton without readmes vanishes on commit.
- Numbers without leading zeros sort out of order.
- Re-running a plan replaces an author's readme with a stub.
