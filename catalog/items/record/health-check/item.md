---
name: health-check
description: "Use when you ask which services are up or down, or whether the dev stack is alive before work starts or the app will not start. Read-only checks, lowest layer first; nothing restarted."
argument-hint: "[full|offline] [paid]"
---

# Health check

Walk an ordered ladder of checks from the root of the stack outward and say where it breaks. It only reads and prints, leaves servers alone, and spends nothing unless you give the paid option.

## When to use

- Before starting work, to confirm the dev stack is up.
- The app does not boot after a pull or a break, and you want to know what is down before changing anything.
- Closing work that changed services or infrastructure, to report their current state.

## Not for

- Proving a setup works by building, testing and running a real job, or repairing it, as on a fresh clone: use env-health.
- Finding why one feature misbehaves while the stack is up.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | project |
| roles | none |
| gate | per-action |
| isolation | none |

Options: offline runs local checks only; paid also runs checks that cost money (off by default).

1. Find the project's stored ladder, wherever it keeps verified commands.
2. If there is none, propose four to seven checks taken from the manifest, scripts and docs that exist. Never invent a command you cannot find in the project. Show them, and store them only after the user agrees.
3. Give each entry: name, layer, command, expected output, next command on failure, local or network, free or paid. Keep addresses, key names and credentials out; point to the project's configuration.
4. Order root first: network or tunnel, database and services, queue and worker, schema, environment loading, workspace links, then the app.
5. Run in order and compare the real output with the expected output, not only the exit code. A reply of "request accepted" is not proof: look for the effect too, such as the job in the worker log. If causing that effect changes anything, print the command for the user and mark the check not run until they have run it.
6. Commands that only read or print may run. Print, for the user to run, anything that starts a long process, restarts a service, applies migrations, installs packages or acts on a server. Report git state; do not commit or push.
7. Stop at the first failing layer. Confirm the probe itself is sound (quoting differs across shells), then name the root layer and the next command. Layers above are marked not run.
8. After a fix, rerun from that layer.
9. Report on one screen: check, result (pass, fail, skipped, not run), evidence, next command. In offline mode say which network checks were skipped.

## Stops

- Before storing or changing the ladder.
- At the first failing layer.
- Before anything that costs money, unless the paid option was given.

## Done means

- Every ladder entry has a result and evidence.
- "All clear" appears only when nothing was skipped or left unrun; otherwise say what was not checked.
- You may add one or two next things the user can do, and hand any lesson (a new failure, a misleading check) to wrap-up.

## Failure modes

- A check that cannot fail: a shared counter stays green while one component is down. Ask each component directly.
- A scoped view answers for the wrong data. Ask the place that holds it.
- A quiet tool exits successfully while its service is unreachable. Check for a growing local backlog.
- A new check is trusted before it was ever seen to fail: mark it unproven.
