---
name: server-change
description: "Change something on a live server on purpose without breaking it: audit first, name the risks, back up, change one thing, verify every neighbour, write the runbook. Typed only."
argument-hint: "[what to change on which server]"
disable-model-invocation: true
---
# Server change: nothing must break

## Work mode (read first)

This recipe's default work mode: read-only until your go, then auto. Read-only until the user says go.

Call the `memory_mode` tool (get) once, before anything else. Act only on a mode the user set: its answer says "set by you". A mode it says is "from your prompt" was only noticed in a prompt: it is a suggestion, offer it in one line and do not act on it. A mode it says was "set by the agent" counts only if it holds you back more (plan-only, read-only, guided, part-by-part, step-through); anything else from the tool is a suggestion too. If the tool is missing, run on the default above and say so.

The stricter mode wins (strictest first: read-only > guided > plan-only > step-through > part-by-part, loop and parallel (equal) > nonstop; commit-each and ship hold nothing back). The default never loosens a mode the user set, and a mode the user set never loosens the default.

Your reply's first line states the active mode and where it came from, for example: `Mode: read-only (from the preset default)`.

One-word override: when the arguments start with `mode:<name>` and <name> is one of plan-only, read-only, guided, part-by-part, step-through, apply that mode to this run only, never looser than the above. Never commit-each, ship or nonstop: those say the user asked to commit, push or never wait, and an argument can't say that for them. It is not saved, so it ends with the run.

No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.

Target: $ARGUMENTS

**Use when** something on a server has to change on purpose: a runtime upgrade, a config change, a new service, a resource limit, a cleanup.
**Not when** the server is already broken for users (stabilise that first as an outage) or it is an application release.

Start read-only. The request that names the change is the go-ahead for that change and nothing beside it; asked only to look, it stops after the audit.

## Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Audit, edit nothing | What runs on the box; what shares the thing to be touched (other containers, sites, users, ports, volumes); current versions; disk and memory headroom. Baseline every site: HTTP status and body size | A map of neighbours |
| 2 | Risks | What can break and how you would know. For each open point the safer choice, noted as an assumption | The change can be undone with one command, or it is not made |
| 3 | Back up | The config, the env file, the database or volume. Write the restore command and read it back | Backup named, restore command known |
| 4 | Change | One change at a time, in a session that survives a dropped connection (tmux or a detached unit), with a progress line for anything long | The change applied and observed |
| 5 | Verify the neighbours | Every dependent service against the baseline, from outside the box; again a few minutes later | Nothing drifted |
| 6 | Explain | Four lines: what changed, how to check it, what you own now, what to do if it misbehaves | The summary is handed over |
| 7 | Runbook | The steps as done, the backup location, the rollback, and any gotcha, in the project's infra notes | A future session could repeat or undo it |

## Rules

- "Nothing must break" is the brief. If a step cannot be made reversible, leave it out and list it with its command.
- Nothing is asked and nothing is waited for: what can't be done safely is reported as not done.
- Steps only you can do (a provider console, a DNS panel, a two-factor prompt) are given as a short numbered walkthrough, one step at a time.
- Connect by hostname or SSH alias, not a raw IPv4 address: on an IPv6-only network a bare literal times out and looks like a firewall block.
- A failed probe is checked before it is believed: a raw address, or a command that killed its own session, looks like a blocked server.
- Restart a process manager through the service unit that owns it, never with the manager's own update or kill command inside your session.
- After an env change, read the effective variable from the live process, not the file.
- Never widen a permission or open a port to make the change easier.
- Shared hosts: touch only the container or site named. Never run a prune or cleanup that can reach other containers, images or volumes.
- Delete only after the backup is byte-compared with the original.
- Never paste secrets or internal hostnames into logs, tickets or search queries.
- Commit only when asked. Anything that would go to a remote is printed for you, never run.

## Defaults

- The backup cannot be made, or headroom is too low: change nothing, and report the audit with that reason.
- A restart would affect more than the named service: don't restart. Leave the change prepared and list the restart.
- A check against the baseline fails after the change: put the backup back, check again, and report.

## Done means

The change is verified from outside against the baseline, the backup is named, the rollback is written down, and the runbook exists. Hand any lesson worth keeping to wrap-up.
