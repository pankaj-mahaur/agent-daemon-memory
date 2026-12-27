---
name: start-project
description: "Use when you are starting a new project or letting coding agents into a repo for the first time: set up the stack, skeleton, instruction file, secret guards, tests and CI before any features."
argument-hint: "[project idea or repo path]"
---
# Start a new project

Project: $ARGUMENTS

Get a repository to the point where a fresh session can run it, check it and know what not to do.

## When to use

- A project is being created.
- An existing repository is about to get its first agent sessions.
- Setup is missing: no instruction file, no run command, no checks.

## Not for

- Planning one feature in a project that is already set up.
- Only learning how a codebase works.
- Only adding guard rules.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | new project, or existing repo |
| scope | setup only, no features |
| roles | none |
| gate | plan at brief and stack; per-action before a remote, push, account setup or deploy |
| isolation | none |

1. **Brief.** One paragraph: what it is, who it is for, what "working" means in two weeks. For an existing repo, read it first (entry points, commands, history) and write the paragraph from what you find. Gate: the user agrees.
2. **Stack.** New: propose one, offer options where the choice is real, and get the user's confirmation. Existing: keep what is there and only list it.
3. **Skeleton.** Scaffold with current versions looked up in official docs, not recalled. You need lint, type check where the language has one, one real test and one run script. Existing repo: add only what is missing. Gate: it runs and the checks pass, output shown.
4. **Instruction file.** Short: what the project is, the commands, conventions, hard "never" rules. If the repo already has one, propose the edit and leave the file until the user agrees. If the tools in use read differently named files, keep one source and point the others at it. Gate: every command in it has been run.
5. **Guards.** Ignore env files, agent scratch folders and build output; add an example env file with names and no values. Check history and the tracked files too: an ignore rule does nothing for a file already committed. A committed secret has to be rotated. Offer git hooks; install on a yes.
6. **CI.** A pipeline that runs lint, types and tests on push. No deploy stage unless asked. It counts as green only once a run is seen, which needs a push the user agreed to; until then report it as not run.
7. **Extras, on request:** search indexing for the docs, memory capture, a row in the user's project list.
8. **Close** with what exists, what was run, what was skipped, and which account would own a remote.

Do not write project-specific skills yet. Add one when the same procedure has been done twice.

## Stops

- Creating a remote repository, pushing, account-level setup or deploy.
- Committing under an account or identity you are not sure is the intended one.
- Overwriting an existing file, config or instruction file.
- A real secret is found in the tree or history: report the file, not the value.

## Done means

- The run command and checks were executed and passed.
- A fresh session could start from the instruction file alone.
- No secret file is tracked, or the exposure is reported.
- Lessons worth keeping were offered at wrap-up.

## Failure modes

- Versions written from memory, so the project starts out of date.
- A long instruction file that nobody follows and every session pays for.
- A CI file called done although it never ran.
- Setting up deploy before there is anything to deploy.
