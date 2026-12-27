---
name: docs-update
description: "Use for stopping docs drift from the code: after a tested change, correct in place only what the change made stale, in the README, API reference, changelog, architecture notes and agent files. Typed only."
argument-hint: "[the change that shipped]"
---

# Docs update: say what the code now does

Target: $ARGUMENTS

## When to use

**Use when** a change is done and verified, and the docs should match it. Do this as part of finishing, so nobody has to ask.
## Not for

**Not when** the work is a documentation rewrite. This touches only what the change made stale. Catching up a changelog that has fallen behind on many merged changes is separate work.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | only the docs the change made stale; no file count is set |
| scope | the README, the docs folder, the changelog, agent instruction files, the backlog and any plan part just finished |
| roles | none |
| gate | per-action: commit only when asked, the push command is printed, never run; a stop when a doc needs mostly rewriting or two docs disagree |
| isolation | none |

### Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Find the stale | Search the docs for every name the change touched, whether added, renamed, altered or removed: routes, commands, env vars, config keys and file paths, plus version numbers and screenshots of changed UI. Include agent instruction files, the README, the docs folder, the backlog and any plan whose part you just finished | A list of files and the lines that are now wrong |
| 2 | Update in place | Edit the existing file. No `-v2`, no new summary file, no parallel copy | No new files created |
| 3 | Write what exists | Describe behaviour as shipped and verified. Intent and "will" go in the backlog, not the docs | Every claim was seen working or read in the shipped code |
| 4 | Add the changelog entry | Where the project keeps a changelog and users can see this change, add one line for it under the unreleased heading, in the file's own style. No line for internal-only work | The entry matches what shipped, or you say why there is none |
| 5 | Keep instruction files in step | Where a project has more than one agent instruction file, a change to one is a change to the others | The files agree |
| 6 | Mark plan and backlog | The finished part is marked done with the date and commit; the next step is stated | The next reader knows where to start |
| 7 | Record decisions | A decision is written as a decision: what was chosen, why, and what would reopen it | Each decision has its reason |
| 8 | Check links and commands | Check that every path you touched exists. Run a touched command only if it is read-only or a safe local check; ask before any that changes data, deploys, spends or deletes. Check the rest against the code or their help text | Nothing dangling; commands not run are named |
| 9 | List | One line per updated file | The list is handed over |

## Rules

- Only docs the change touched.
- Do not rewrite an instruction file wholesale; edit the lines that changed.
- Shared docs are plain English.
- No secrets, credentialed hostnames or personal details in docs.
- Commit only when asked, staging files by name. When the docs ship, print the push command for the user to run; never push.

```print
git push -u origin <branch>
```

## Stops

Stop and ask the user when:

- The only fix for a doc is to rewrite most of it.
- Two docs disagree and the code does not settle which is right.
- Checking a documented command would change data, deploy, spend or delete.

## Done means

A reader of the docs would describe the system the way the code now behaves. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Writing up what was planned rather than what came out.
- A new file created because finding the old one took effort.
- Unshipped work listed in the changelog.
- The README gets updated while the agent instruction file stays stale, and the next session follows the old map.
