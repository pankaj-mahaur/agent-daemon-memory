---
name: server-ops-safety
description: "Use for hands-on SSH work on a Linux server: systemd, nginx, process managers, env files, file permissions, killing processes, limits, manual deploys. What breaks, and how to do it safely."
---

# Server ops safety: commands that look harmless

Each rule below covers a command that looks safe to type and can still take a service down, lose data or expose a secret.

## When to use

Read this ahead of any server action that restarts a service, edits an env file or a permission, ends a process, uploads files or sets a limit. During an outage that users can feel, get things stable first and apply these rules to each separate step.

## Not for

- A planned change that needs an audit, a backup and a written runbook.
- A set deploy or rollback routine for one app: use the project's own, and keep applying the steps here while its deploy script runs.

## Steps

1. **Reach the box by its name or SSH alias**, not by a raw numeric address. An address may be out of date or unreachable from your network, and the timeout is easy to mistake for a firewall.
2. **Write down how things stand before you start**: which services run, and what each site returns, both status code and size of the body. A 200 on its own can be an error page.
3. **Copy whatever you are about to overwrite** (env file, config, or the database ahead of a migration), and have the restore command ready.
4. **Respect the supervisor above the process manager.** When a systemd unit owns the manager, do restarts with systemd. The manager's own update, kill or resurrect, typed in your SSH shell, moves its daemon out of the unit and into your session, which can take all the apps with it.
5. **After an env change, trust the running process over the file.** The manager stores its own copy of every app's variables, its update flag merges into that copy and never replaces it, and whatever the process already has wins over `.env`. Read the variable that is actually in force from the process's environment under `/proc`. For a clean replacement, remove the app entry and start it again from its config file, having first made sure that file and the script it points to are there.
6. **Ship through the project's deploy script.** Its exclusion list is there for a reason. An archive you pack yourself pays no attention to `.gitignore` and may put a local `.env` on production. Where the script cannot be run, reuse its exclusions and its test that the archive holds no env file.
7. **To compare two env files, hash every value** on each side. Differences show up by key name and no secret is printed.
8. **Judge a permission as the user who needs the access.** Do not open up a folder of credentials recursively just so one tool can read it: mode 711 on a parent still lets people pass through, so anyone local who knows the path can then read the files. Hand over a copy of the one file, or run the tool under the owning account, and confirm from the other account with `sudo -u <user> test -r <file>`.
9. **Before you end a process over SSH, find its PID by something free of your search text**, for example the port it listens on or the unit's main PID. Matching on the command line also catches the remote shell that carries your command, which then kills itself and returns exit 255.
10. **Check a limit where the kernel holds it.** Leave the section header out of a drop-in and systemd ignores the setting; it logs a warning, but the reload prints nothing on your terminal. The unit's cgroup files give the real value.
11. **A tool that runs as a service is updated in this order:** stop the unit; run the update detached from the SSH session; check that unit paths with a version number in them are still right; reload, restart and confirm.
12. **On a machine others use, stay inside your own container or site.** No prune or cleanup command that could remove their containers, images or volumes.
13. **Delete only after a backup that you have compared byte for byte** with the original. Until then you are only hoping it is good.
14. **Silence proves nothing.** An empty log may only mean your account is not allowed to read it, and a status command tells you what is configured rather than what is happening. Go to where the truth is stored.
15. **Do not assume an SSH alias forwards the ports you expect.** Look at its definition before you decide a service is down.
16. **Put long or dangerous work where a lost connection cannot stop it** (tmux or a detached unit), printing progress you can follow.
17. **Once a change is made, measure again against your notes** from outside the server, and repeat after some minutes.

## Examples

### A rotated API secret "is not working"
Every env file holds the right value, yet the provider refuses it. The running process still shows the previous one in its environment, because the manager's stored copy took priority. Remedy: rebuild the app entry from its config, leaving the file as the only source.

### A memory cap that does not apply
You wrote the drop-in and reloaded, but "show" lists no limit and `memory.max` in the cgroup says `max`. The `[Service]` header was missing, so the file counted for nothing. Put it in, restart and read the cgroup once more.

## Stops

- No backup you can restore, or a backup that does not byte-match: do not write or delete (steps 3 and 13).
- The action would reach something that is not yours on a shared box: stop (step 12).
- The last change is not verified yet: do not make a second one.

## Done means

The re-check against the baseline passes from outside the box, and again a few minutes later (step 17). A value you changed is read back from the live process or the kernel, not from the file.

## Failure modes

- Calling a site up because it answered 200.
- Believing a private home folder keeps others out.
- Skipping the deploy script for the sake of a single file.
- Reading a restart as a crash while a CI deploy is in progress.
- Believing a status command instead of the thing it reports on.
- Stacking a second change on an unverified first one.
