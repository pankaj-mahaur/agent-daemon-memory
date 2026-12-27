---
name: backup-before-change
description: "Use when about to delete, overwrite, edit, upgrade or migrate something you cannot afford to lose: saves a fresh copy or snapshot of the data or settings, checks it, and writes the restore command."
---
# Back up before a change

A backup counts once you have looked inside it and written the command that brings it back.

## When to use

- You are about to delete data, edit a config or env file, run a migration, resize or remove a volume, or change permissions in bulk.
- "Back this up first."

## Not for

- Setting up scheduled backups, or proving a whole system can be restored.
- Planning a full server change.
- Undoing a release.

## Steps

1. List everything the change touches: config and env files, database, data volumes, service and proxy files, and permissions and file ownership. Record the permissions separately, since a copy may not keep them. If something cannot be reversed, say so now.
2. Compare free space at the destination with the size of the source.
3. Back up under a new name with the item and a timestamp; never overwrite an older one. Commands are printed for the user unless you were told to run them.
   - files: copy keeping mode and ownership (keeping another user's ownership needs root). A config path is often a symbolic link: find the real file with `readlink -f <file>`, back that up and restore to it;
   - database: the engine's dump or snapshot tool, not a copy of a live data folder;
   - volume: archive with the writing service stopped, or snapshot it.

```text
set -o pipefail
cp -aL <file> <backup dir>/<name>.<timestamp>
pg_dump <database> | gzip > <backup dir>/<database>.<timestamp>.sql.gz    # PostgreSQL
```

   Restrict access to backups that hold secrets, and never print secret values.
4. Check it: the command succeeded (without `pipefail` a failed dump piped into gzip looks fine), the size is plausible against the source and earlier backups, the backup of a file is a regular file and not a link, and the content reads (list the archive, check the dump's first and last lines and expected tables). For something you will delete, compare checksums with the original.
5. Copy it off the machine being changed and compare that copy too.
6. Write the exact restore command with real paths and read it back: the source exists, the target is right, and you know what it overwrites. State what is lost: every write since the backup.
7. For a migration or destructive database step, the backup must be from the same day, ideally minutes old. Otherwise take a new one.
8. Offer a trial restore into a scratch location.
9. Report name, size, checks passed, off-machine location and restore command. Then make the change. Agree how long to keep the backup.

## Stops

- The backup cannot be made or fails a check: do not change anything.
- Not enough space for it.
- No way to restore and the user has not accepted that.

## Done means

- The restore command was written and read back before the change.
- A checked copy exists off the machine.
- The user knows how long the backup is kept.

## Failure modes

- A truncated or empty dump behind a successful-looking pipeline.
- The backup sits inside the folder being deleted, or in a web-served folder.
- An env file copy ends up in a repository or release archive.
- Restoring an env file does not restore the running value: a process manager may hold its own saved environment. Restart or recreate, then check the live process.
