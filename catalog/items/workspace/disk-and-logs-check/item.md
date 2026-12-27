---
name: disk-and-logs-check
description: "Use when a disk is filling, a write fails for lack of space, log rotation is in doubt, or a check is wanted before a deploy. Reports usage and largest consumers, and only suggests cleanups."
---
# Disk and logs check

A read-only report on a Linux machine: what is full, what fills it, whether logs rotate. Cleanup commands are printed for the user to run; you run none of them.

## When to use

- A write fails with "No space left on device", or a disk alert fired.
- Logs keep growing, or nobody knows whether they are rotated.
- A look is wanted before a deploy, an upgrade or a large download.

## Not for

- Deleting, truncating or rotating anything.
- A failing drive, slow input and output, or growing a volume.
- Finding a bug by reading what the logs say.

## Steps

1. Ask which machine, and at what used percentage to warn and to act. With no answer, propose 80 and 90 and say in the report that they are your proposal.
2. Read both kinds of fullness. A file system can refuse writes with free gigabytes because it has no free inodes (too many small files).

```text
df -hlT
df -il
```

3. For each file system over the warn line, walk down one level at a time, always into the largest directory. Replace `/var` with the mount point. `-x` keeps the count on that file system.

```text
sudo du -xh -d 1 /var | sort -rh | head -n 15
sudo find /var -xdev -type f -size +500M -exec ls -lh '{}' +
```

For inode trouble, count entries instead: `sudo du --inodes -x -d 1 /var | sort -rn | head`.

4. Compare the `du` total with the used figure from `df`. A large gap is the costly trap: deleting more files will not close it. Check for files that were removed while a process still holds them open:

```text
sudo lsof +L1
```

The space returns when that process closes the file, usually on a reload or restart. If nothing is listed, the gap may be files hidden under a mount point, snapshots, or blocks reserved for root. Name what you could not check.

5. Size the usual growers, where the tool exists:

```text
journalctl --disk-usage
docker system df
```

6. Check rotation. Debug mode changes no log and does not update the state file. Never add `-f`, which forces a rotation.

```text
cd /etc && sudo logrotate -d logrotate.conf
cd /var && sudo ls -ld lib/logrotate*
```

Read the state file with `sudo cat`. It sits in the `lib` directory under `/var`: usually `logrotate/status` on Debian-family systems, `logrotate/logrotate.status` on Red Hat-family systems, and `logrotate.status` on others. The timer or cron command may pass another one with `-s`, so read that command too. For each large log, establish:

- Does any rule name it? A log absent from the debug output has no rule in this config. Before reporting it as unrotated, check for rotation by the application itself, by the journal or container log settings, and by another logrotate job with its own config.
- Does the debug run print an error for its rule?
- Is its last rotation in the state file older than the rule's interval? Then check that the timer or cron job runs at all.
- Does the writer reopen the file afterwards (a `postrotate` signal or `copytruncate`)? If not, it keeps writing to the old file.

7. Write the report:

- A table: mount, type, size, used, free, used percent, inode percent, verdict (ok, warn, act).
- The largest consumers per flagged mount, with size and path.
- Rotation findings per large log.
- Suggested cleanups: the command, the space it should free, what is lost, and how to undo it or that it cannot be undone. Put the safest first.
- What was not read, and why.

## Stops

- `sudo` is not available to you: report what you can read, mark totals as partial (`du` skips what it cannot open), and give the user the commands.
- A file system is at 100 percent: say so first, before the long scans. Write no scratch file or report onto it.
- A large directory holds a database, a mail store or user uploads: report it, suggest no file deletion, and point to the owning program's own cleanup.

## Done means

- Every local file system has space and inode figures and a verdict against the agreed or proposed lines.
- Every flagged mount has its largest consumers, or a stated reason why not.
- Nothing on the machine was changed, and every cleanup is only a suggestion.

## Failure modes

- Removing a live log with `rm` frees nothing while the writer holds it. Suggest `truncate -s 0` on the file, after saying the content is lost.
- `du` without `-x` counts other mounts and blames the wrong disk.
- A container engine prune suggestion that includes volumes can destroy data. List volumes separately and say what each would lose.
