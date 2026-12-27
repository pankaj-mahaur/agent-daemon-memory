---
name: instruction-file
description: "Use when you want the instruction file that tells a coding agent how a project works, or must decide whether a line should go into it or not, and to trim a bloated or stale one."
---
# Agent instruction file

The file is loaded every session, so each line costs every time. Keep only what an agent cannot work out from the repository, in at most 200 lines. Around 40,000 characters is far too big.

## Fill in

Read first: manifest, readme, existing instruction files, CI config, package scripts, env templates, recent commit messages and branch names. Search and sample; do not read every file.

- {project name} and {purpose}: the name, and one line on what it is for.
- {build command}, {test command}, {run command}, {lint command}: read what each does, then run it once; stop a server once it is up. Do not run one that would touch live data or deploy. One you did not run is written "unverified".
- {conventions}: only where they differ from the tool's defaults. With a shallow or empty history, say so and draw nothing from commits.
- {never-do}: protected areas and actions that need approval.
- {pointers}: links to deeper docs, not copies of them.
- {twin file or none}.

Where code and config disagree, trust the code. Unknown is written "not determined", never guessed. Do not pad with possible pitfalls.

Cut: the folder tree, obvious folder names, dependency lists, readme copies, code samples.

An existing file: keep its project rules. Propose the lines that are wrong, missing or on the cut list, each shown as a removal, change or addition; never rewrite the file wholesale. A new file: print it all, say it has not been checked line by line, and let the user save it.

## Keep or cut a line

| File | Read when: |
|---|---|
| references/keep-or-cut.md | a line is about to go into the file, or a long file needs trimming |

## Skeleton

```markdown
# {project name}

{purpose}

## Commands
- Build: {build command}
- Test: {test command}
- Lint: {lint command}
- Run: {run command}

## Conventions that differ from defaults
{conventions}

## Never
{never-do}

## More
{pointers}

Twin of this file: {twin file or none}
```

## Twin files

When two agents load separate copies, name the other file in the twin line and change both in the same commit. To compare them or repair drift, use the instruction-sync skill.
