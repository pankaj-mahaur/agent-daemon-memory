---
name: safe-file-deletion-checklist
description: "Use when you are about to delete, move or rename a file or module. Lists the hidden references an import search misses and how to prove nothing broke."
---
# Safe file deletion checklist

An import search finds only the callers that use imports. The costly misses name the file as a plain string and fail later, when that path first runs.

## Search by name, not by import

Search the base name without its extension, as fixed text, in tracked and new files:

```text
git grep -n -F --untracked "report-worker"
```

Ignored files are not searched, so look separately in local configuration and build output that something still reads. Then search the folder name alone: a path may be built from pieces, or a whole folder loaded by a loop or a glob.

## Places that load a file without importing it

- [ ] A URL built from the module's own location, such as `new URL("./x.mjs", import.meta.url)`.
- [ ] A worker thread or child process started with a path.
- [ ] A path joined from parts, then run or read: job files, launchers, templates.
- [ ] A loader that picks files by folder or naming pattern: routes, plugins, migrations, test discovery.
- [ ] Manifest entries: entry points, exports, binaries, packaged file lists, scripts.
- [ ] CI steps, container files, scheduled jobs and editor or agent hook settings.
- [ ] Documentation and help text that tells someone to run it.
- [ ] Copies installed outside the repository that still call the old path.

## Entries that must leave with it

Remove allowlists, lint exceptions, coverage exclusions and type or bundler settings that name the file. A stale exception can silently cover a new file of the same name.

## Prove it

1. Delete on a branch and search again; every remaining hit is history or explained.
2. Run `{test command}` and the build from a clean state, so no old output stands in for the file.
3. If you publish a package, build it and list its contents, then start each entry point from that result.
4. Exercise the load path of every script, worker and job that had a hit, only locally or on a disposable copy with test data, as a dry run or an import or resolve check. Do not run anything that deploys, sends, deletes or touches a shared system; check those by reading, or ask their owner. A green suite says nothing about a path no test starts.

## When to stop

If you cannot tell whether something outside the repository uses the file, such as a published path or a deployed job, keep it and ask its owner. Leaving a warning in the file and removing it in a later release is cheaper than a broken consumer.

Deleting does not erase: earlier commits still hold the content. A leaked secret has to be revoked.
