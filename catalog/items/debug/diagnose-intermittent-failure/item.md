---
name: diagnose-intermittent-failure
description: "Use when the same request works one time and fails the next, or a setting seems ignored while the file looks right. Finds which process answered and what value it holds."
---
# Diagnose an intermittent failure

A value read once at process start cannot change inside that process. Two different answers mean two processes, two environments or two backends. Ask "who is answering?" before "why is the code wrong?".

## When to use

- A feature reports itself disabled, for example a 503 naming a flag, although the environment file has it on.
- The same request works in one tab or terminal and fails in another.
- A response that the current code and settings should not be able to produce.
- A connection is refused now and then although the server is listed as running.

## Not for

- A test that passes and fails: <<item:flake-hunt>>.
- A browser cross-origin or fetch error: <<item:diagnose-fetch-failure>>.
- Something broken every time, with no clue yet: <<item:debug-triage>>.

## Steps

### Parameters

| Parameter | Meaning | Default |
|---|---|---|
| Roles | none | none |
| Setting | the flag or value that seems wrong, and its environment file | ask |
| Endpoint | port and health path of the server | read from the project |
| Repeats | identical requests needed to call it fixed | 10 |

Go top down and stop at the first step that explains the symptom.

1. Name the backend of the failing request. Read its host and port in the browser's Network tab or the client log, and compare them with the client's configured API base address, including the client's environment files. Two tabs on two hosts is the whole answer.
2. Read the expected value. Search the environment file for that one key, never print the whole file. Note which directory it is in, the exact spelling and when it last changed. Look for an override: shell variable, process manager, container file.
3. Load the setting in a fresh process, with the same interpreter or virtual environment and the same loading code as the server, and print only that value. Right value: the running process is the problem, go on. Wrong value while the file looks right: wrong working directory, misspelled key (a loader that ignores unknown keys hides this), a dropped line or an override. Fix that first.
4. List server processes and the listener on the port, with start time and command line. Red flags: several sets with different start times, or a process older than the file's last change, which still holds the old value.
5. Request the health path and print the status. An answer: that process is what the user sees, so match its value against step 3. Refused while a process is listed: a reload child has probably crashed while its watcher sits idle. Read the server terminal.
6. Compare containers with local servers. Both claiming one port means one failed to bind, or the old one still answers.
7. Restart cleanly, after asking: stop every server process, parent and children, then start once from the project root.

| File | Read when: |
|---|---|
| references/process-commands.md | you need to list, date or stop processes and ports |
| references/startup-log.md | the flap came back after a clean restart |

### If one process answers both ways

Ask the same question one level out: mixed versions behind a load balancer, a DNS or CDN cache, per-user or percentage flags, clock skew between machines, or a first request after idle time, where a timeout and stacked retries look random.

### Quick table

| Seen | Likely cause |
|---|---|
| File right, fresh process right, port refused | Crashed or orphaned reload worker |
| Fresh process reads the wrong value | Directory, key spelling, dropped line or override |
| Differs by tab or terminal | Two backends or two environments |
| Refused now and then | Reload child crashing on start |
| Began after a container started | Port collision |

## Stops

- Ask before stopping any process: show the list and name the one. Someone may have a debugger attached. Print the stop command unless the user asked you to run it.
- Never print a secret. Read one key at a time.
- Do not change a schema default, or force a value that is already right, to hide the flap. It hides real misconfiguration where the flag is left out on purpose.

## Done means

- The process that answered wrongly is named, with its start time and the value it held, or the outer cause is shown with evidence.
- After the fix, the same request sent the set number of times gives one answer (use a harmless request, or a test account), and does so again after the next edit or restart.

## Failure modes

- Restarting first: the evidence of which process was wrong is gone, and an orphan may keep the port.
- Trusting reload: file watchers often watch source files only, and a child that died on startup (import error, port race, database down, memory) may stay dead until another change. Check your version's options.
- Reading the config library before knowing which process answers.
- Turning reload off and calling that the fix.
