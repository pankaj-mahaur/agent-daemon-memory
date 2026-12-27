---
name: parallel-builder-rules
description: "Use when several agents or workers build at the same time and must not overwrite each other's edits. Sets which files each may edit, when to stop and how to report."
---
# Parallel builder rules

## Rule

1. Edit only the files your brief lists. A shared file (lock file, registry, route list, config, global style) is yours only if the brief names it.
2. Need a change outside your list? Do not make it. Put the exact edit in your report.
3. Do not install, commit, push or switch branches unless the brief says so. Never switch the branch of a checkout others use. In a shared checkout, no `git stash`, `reset`, `checkout` or `restore` of files, and no `clean`: they wipe other builders' work.
4. Import only across the boundaries the brief allows. Do not copy another unit's unfinished code; code against the agreed signature.
5. Stop and report when the brief and the code disagree, a decision is open, or a dependency is missing. Do not guess.
6. Run only the checks for your unit, with no full build and no dev server unless the brief says so. Stop only the processes you started, and free your ports.
7. For each guard you add, break it only in a file you own: save the original first, see a named test fail, then restore from that save, not with git. If others run against the same tree, do this in a disposable copy or report it as not done.

Report in this shape, nothing more:

```text
Unit:
Status: done, partial or blocked
Files changed:
Run: command and result
Inferred: claims you did not execute
Blocked: what could not be run, and why
Edits needed outside my files:
Open questions:
```

## Why

Builders cannot see each other. A small "harmless" edit to a shared file overwrites another unit's work at integration, where it is hardest to trace. Separating Run from Inferred stops an unexecuted claim from being merged as tested.

## Exceptions

A brief may widen any rule by naming the file or action. A later general "go ahead" does not.
