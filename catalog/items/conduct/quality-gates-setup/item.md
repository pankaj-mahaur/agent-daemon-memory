---
name: quality-gates-setup
description: "Use when a repo needs automatic format, lint and test checks on agent edits, at commit and in CI. After you confirm a plan, prints setup commands and files for your stack; installs nothing."
argument-hint: "[stack or package manager]"
---
# Quality gates setup

Three gates for one project: after each agent edit, at commit, in CI. You get the commands and file contents to run and save yourself.

## When to use

- "Add pre-commit checks", "set up git hooks with a formatter", "lint after every agent edit".
- A project where unformatted or type-broken code keeps reaching the main branch.

## Not for

- A build, release and deploy pipeline.
- Writing the tests themselves.
- Deciding how strictly a rule about the agent must be held: <<item:enforcement-ladder>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | light |
| scope | one repository |
| roles | none |
| gate | plan |
| isolation | none |

1. Work out the stack from its manifests, and the Node tool from the lockfile that is committed.

| Lockfile | Tool |
|---|---|
| `bun.lock` (older: `bun.lockb`) | bun |
| `pnpm-lock.yaml` | pnpm |
| `yarn.lock` | yarn |
| `package-lock.json` | npm |

With several lockfiles or none, name the one you are assuming and why.
2. Look for existing hooks (also the `core.hooksPath` setting), formatter and linter configs, scripts and CI. Extend them. Never add a second formatter for the same files.
3. Show a plan and wait for a yes.

| Gate | Runs | Scope |
|---|---|---|
| after an edit | format, then lint | the edited file |
| commit | format, lint, {test command} for quick tests, type check | staged files; type check on the project |
| CI | the same commands, then the full tests | everything |

Leave out any step whose script or tool does not exist, and say so. CI checks every file, so an unformatted repository fails from the first run: before CI is switched on, plan a full reformat as its own commit, or limit the CI format check to changed files until then.

4. Print the setup from the matching reference.

| File | Read when: |
|---|---|
| references/node.md | the project is Node |
| references/python.md | the project is Python |
| references/go.md | the project is Go |
| references/shell.md | it has shell scripts |
| references/write-time.md | the user wants checks after agent edits |
| references/tamper-guard.md | check configs must not be loosened |

5. Prove each gate can fail. On a throwaway branch add one deliberate violation, see it blocked, then remove it. A gate never seen to fail does not count.

## Stops

- No yes to the plan: print nothing as final.
- An existing hook or config would be overwritten: show the difference and ask.
- A third-party hook bundle: the user reads its code before installing it.
- Committing the setup: that is the user's decision.

## Done means

- Each file and command is printed, with where it goes.
- Each gate has its own failing trial and the expected output.
- Uncovered points are named (languages, slow tests, Windows).
- CI runs the same commands as the local gates.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- The full test suite sits in the commit hook, so people learn to commit with hooks off.
- The first setup reformats the whole repository and buries the real change. Format staged files only at commit.
- A fresh clone has no hooks because nothing installs them. Try it in a new clone.
- A check is made green by switching its rule off.
