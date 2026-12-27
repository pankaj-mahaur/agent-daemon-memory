---
name: detached-run
description: "Use when a long install, migration or build must survive a dropped connection or tool timeout, or a script will stop for sudo or a login while your shell has no terminal."
---
# Detached run

Start a long job where it cannot die with your tool call, follow it through files, and leave every password prompt to the user.

## When to use

- A job takes longer than a tool call allows, or the connection may drop.
- A script will prompt for sudo, a login or a confirmation and you have no terminal.

## Not for

- A command that finishes within the time limit.
- Deciding whether a server change is safe.

## Steps

1. **Preflight:** right machine, inputs present (checksums against a manifest if there is one), enough disk space, nothing conflicting already running.
2. **Dry run** in the normal tool: it prints each change without making it and needs no prompts. Report warnings and manual items, fix failures.
3. **Ask to go ahead,** naming what will prompt the user.
4. **Make the script record itself:** a one-line status file (running with its process id, ok, failed with step and code, halted), a log, a marker per completed step. A rerun skips finished steps, each step is safe to repeat, and anything overwritten is copied aside first.
5. **Move the last run's state folder aside** (keep the step markers if you are resuming). An old "ok" must not pass for this run.
6. **Launch detached:** a new terminal window in its own session when someone must type; tmux or a transient unit when unattended. The user picks the tool. No terminal found: give the user the exact command to run. See `references/session-tools.md`.
7. **Watch** the status file and log tail every minute or two, with an overall timeout. No status after about a minute means the launch failed. When a prompt is waiting, say what it asks; never type the answer.
8. **On failure,** quote the error line, fix the cause, resume from that step. After a halt, ask before continuing.
9. **Verify the outcome itself,** not only the exit code, and check services again a few minutes later.
10. **Report** a step table and what is left for the user. Keep staging folders that hold keys or tokens until they are satisfied, then give them the delete command to run.

## Stops

- Preflight fails: say which check and why.
- The dry run shows a change nobody expected.
- A password, login or confirmation is wanted.

## Done means

- A dry run came first and the status file says ok.
- The result was checked directly.
- You answered no prompt.

## Failure modes

- A background child of the tool call dies with the call or the session.
- "command not found" naming a carriage return: the script has CRLF endings. Run a copy converted to LF and pin LF in the repository.
- Matching by command line to find or kill the job can match your own shell and end the remote session. Use the recorded process id or the unit's main process.
- Restarting a service manager from your own session can tie the service to that session.
- An empty log view may mean no permission to read it, not success.
- In a shared tmux session you did not create, detach; do not type exit.
- A yes-to-all flag does not remove password or login prompts.
