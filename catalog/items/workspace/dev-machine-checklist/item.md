---
name: dev-machine-checklist
description: "Use when setting up a fresh development machine or moving to a new one. Two checklists with a check on every line, so no work is lost and no secrets are left behind."
---
# Dev machine checklist

Read when: you set up a new development machine, move to another one or change operating system.

Never write a password, token or private key into this checklist or a copy of it. Logins and password prompts are typed by you, in a real terminal.

## Fresh machine: system and identity

- [ ] Update the whole system and package index before installing, or installs fail as not found. On rolling distributions do a full upgrade, not an index refresh alone. Check: the update ends without errors.
- [ ] Set name and email for each version-control account. Check: print the configured values inside a repository of each account.
- [ ] Give each account its own key pair with a recognisable file name and its own SSH host alias. Point each remote at the matching alias. Without one, a second account silently pushes as the first. Check: an SSH test login to each alias greets the right account, and the remote list shows the alias.
- [ ] Permissions on Linux and macOS: key directory 700, private keys 600, public files 644. Check: list the directory with permissions.

## Fresh machine: tools

- [ ] Version-control settings: default branch name, pull behaviour chosen on purpose, line-ending policy, a global ignore file for env files and editor noise. Check: list the settings with the file each comes from.

```text
git config --list --show-origin
git ls-files --eol
```

- [ ] Shell scripts are checked out with LF endings, pinned by a repository attributes file. CRLF gives a bad-interpreter or carriage-return error. Check: the line-ending listing above shows LF for each script.
- [ ] Know which shell is yours by default and which your tools spawn. Where the console uses a legacy code page, switch it to UTF-8. Check: print a non-ASCII character.
- [ ] Install runtimes and package managers at the versions your projects pin, without root for global packages. Check: print each version, then list every copy on the search path. Two installs of one tool is a common fault.
- [ ] Restore editor and agent configuration from its own repository, reinstall plugins and log in yourself. Check: run each tool's status or doctor command.

## Windows differences

- [ ] PowerShell is the usual shell and does not take Unix-style syntax. Git Bash rewrites arguments that start with a slash into Windows paths. Check: run one such command and read the arguments it received before relying on a script.

## Migration: before you pack

- [ ] List repositories with uncommitted changes, unpushed commits, stashes and extra worktrees.

```text
git status --porcelain --ignored
git log --branches --not --remotes --oneline
git stash list
git worktree list
```

  Check: run these in every repository; each line of output is pushed, packed or dropped on purpose.

- [ ] Include ignored files you need, such as local env files. No remote has them. Check: each needed file from the ignored list is in the bundle.
- [ ] List configuration folders, SSH and token files, editor and agent settings and history, databases and their roles, container volumes and scheduled jobs. Check: each listed entry is marked pack, rebuild or drop.
- [ ] Make a bundle with a manifest: a checksum per archive and counts of files, sessions and rows. It holds keys and tokens, so encrypt it (you type the passphrase yourself) or keep it only on trusted storage that you control. Check: recompute the checksums and compare them with the manifest, and confirm each copy is either unreadable without the passphrase or on that storage.
- [ ] Write the deletion date for the bundle now, for example two to four weeks out. It holds keys and tokens. Check: the date is written where you will see it.

## Migration: on the new machine

- [ ] Preflight: target disk writable, checksums match, enough free space, no duplicate tool installs. Stop on any mismatch. Check: each of the four has a recorded result.
- [ ] Dry run any import script and read its warnings and manual items before the real run. Check: each warning and manual item has a decision.
- [ ] Record each finished step in a state file or done marker so a re-run skips it, and make each step safe to repeat. Keep these step markers. Before a long detached run, remove only the earlier run's overall finished marker, so it cannot pass for the new one. Check: a re-run reports finished steps as skipped, and the overall marker is newer than the start of the run.
- [ ] Back up any file before replacing it. Never unpack over the key directory. Move databases aside instead of deleting them. Check: each replaced file has its earlier copy.
- [ ] Close programs that hold files. Copy a database together with its journal files and run its integrity check. Restore dumps into new databases only. Check: the integrity check passes and each dump landed in a new database.
- [ ] Edit machine-specific values by hand: old drive paths, key locations, fixed addresses. Reinstall plugins and dependencies and rebuild search indexes instead of copying them. Check: search the new home for the old paths.

## Migration: prove it and close

- [ ] Compare counts with the manifest. "It ran" is not a check. Report each step's status, leftover old paths and manual tasks. Check: each count matches or has a written reason.
- [ ] Keep the old machine and the bundle until the date you wrote. Check: both are still there and readable.
- [ ] After that date, delete the bundle yourself and revoke keys you will not reuse. Check: the bundle is gone from every place it was copied, and a login with a revoked key fails.
