---
name: multi-repo-status
description: "Use when you want the state of all your projects at once: reads a registry, gathers local notes or fetch-only git facts, and writes a dated table without touching working trees."
argument-hint: "[registry file] [local or git]"
---
# Multi-repo status

One dated table over every repository you watch, built without changing any of their working trees.

## When to use

- You want the state of all your projects at once, or a refresh of an old board.
- A session starts and the last report is older than the staleness age.
- You are planning the day or week across several repositories.

## Not for

- Continuing one piece of unfinished work: that is a handoff note, <<item:handoff-notes>>.
- Changing anything: no pull, merge, commit, push, stash or branch switch in a watched repository.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one sequence |
| scope | every repository in the registry |
| roles | none |
| gate | plan, per-action |
| isolation | none |

Settle these first: the registry file, the report file, the run mode (local notes by default, git refresh only on request) and the staleness age (default 2 days).

1. Read the registry: one line per project with name, path and whether it is a git repository. For a new, moved or retired project, edit the registry first. Folders that are off limits never go in it.
2. Show which repositories will be read, the mode and the report path, and wait for a yes.
3. Local notes mode (no network): read each project's status file. Without one, take the latest dated heading in its session notes and say that you did.
4. Git mode, for each repository. Run the fetch once the person has agreed to network access, with prompts off so that it fails instead of waiting for input.

   ```text
   GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND="ssh -o BatchMode=yes" git -C <path> fetch --all
   git -C <path> log -1 --format="%cs %s"
   git -C <path> status --porcelain --branch
   ```

   The variables are written for a POSIX shell; in another shell, set them first. `GIT_SSH_COMMAND` replaces a custom SSH command for this run.

   The first line of `status` names the branch, its upstream and any `[ahead N, behind M]`; every further line is a changed or untracked file. Without a fetch (offline), label both "as of the last fetch".
5. Give every odd case its own cell value, never `0`: path missing, not a git repository, detached head (`HEAD (no branch)`), no upstream (no `...` in that line), upstream gone, fetch failed (counts are stale). One failing repository does not stop the run.
6. Find the existing report and update it: one row per repository, local notes and git in separate sections, each with its own date. A run without git refresh leaves the old git section and its date untouched. Optionally add one line to a run log.
7. Read back only what needs action: uncommitted files, behind the remote, and anything the notes flag.

## Stops

- A path written for another operating system does not resolve: say so, fall back to local notes, and do not report it as clean or missing work.
- A fetch fails because it needs a password or key passphrase: record "fetch failed" and move on. Never run it with prompts on.
- The report would land inside a tracked folder: ask first, since it holds project names and commit subjects.

## Done means

- Every registry line has a row, or a stated reason.
- Each section carries the date its own data was taken.
- No watched working tree or branch changed.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- File modification times are read as freshness. Use the dates inside reports and the commit dates.
- "0 behind" is reported after no fetch.
- Ahead and behind cover only the current branch against its upstream; work on other branches is invisible.
