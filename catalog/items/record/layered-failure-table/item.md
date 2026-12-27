---
name: layered-failure-table
description: "Use when you want a fault lookup for a broken dev environment, from symptom to first check, level by level: connection refused, idle worker, missing table, env file value not loaded."
---

# Layered failure table

Read when: a development stack is not working and you do not know which layer to look at.

## Rule

Read the rows in order, root first. Fix only the lowest broken layer, then run the checks again: failures above it are often just its symptoms.

Restarting or changing a remote service is the user's action. Print the command.

## Rows

| # | Layer | Symptom | First check | Fix |
|---|---|---|---|---|
| 1 | network or tunnel | connection refused or timeout from anything that talks to a remote service | can the host and port be reached at all; is the forwarded local port listening, and by which program | restart the tunnel or link; if another program holds the local port, forward to a different one and change the app setting to match |
| 2 | service and database | link is up but ping fails or login is refused | ping, then login, then read an expected table; ask the service manager on that machine whether it is active | start the service or correct credentials; a unit that failed repeatedly may need its failed state reset before it starts |
| 3 | queue and worker | jobs are accepted and nothing happens, or the client logs repeated retry errors against the queue store | is the worker process running; enqueue one harmless test job and find it in the worker log | restart the worker; restore the link to the queue store |
| 4 | schema drift | missing table or column, or fewer tables than expected | compare applied migrations with what the code expects; print which database the setting points at | apply pending migrations once that database is confirmed |
| 5 | environment loading | a variable is "not set" although it is in the file | is the file where the process looks; is it the file you edited; does the runtime honour the env-file option; does an existing variable override the file | correct the start command, upgrade the runtime or remove the override, then restart the process |
| 6 | workspace links and dependencies | a local package of the same repository cannot be found | does the dependency link point at the local copy | run the package manager's install at the repository root |

## Checks that mislead

- A counter that other processes also write to keeps growing while one component is dead. Ask each component directly.
- A filtered or scoped view can answer with a small or unrelated number. Ask the store that holds the data.
- "Enqueued" proves the sender works, not the worker.
- Shell quoting differs across systems, so the probe itself can fail and report a false outage.
- A service manager's automatic restart does not undo a stop that was issued on purpose.
- A check never seen failing is unproven. On a disposable local setup, stop the component, see the check fail, restore it and see it pass.
- A smoke test that spends money or quota stays skipped unless the user asks for it.

## Your own rows

Add a row only for a failure you have seen or one that official documentation describes.

| # | Layer | Symptom | First check | Fix |
|---|---|---|---|---|
| 7 | (layer) | (what you see) | (command or place to look) | (smallest repair) |
