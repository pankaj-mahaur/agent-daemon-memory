---
name: server-change
description: "Use for changing a live server without breaking it (upgrade, config edit, new service, limit, cleanup): audit, back up, change one thing, check the other sites, write the runbook. Typed only."
argument-hint: "[what to change on which server]"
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

## When to use

**Use when** a server needs a deliberate change, such as moving to a newer runtime, editing configuration, adding a service, setting a resource limit or clearing things out.

## Not for

**Not when** users already see it failing (treat that as an outage and steady it first), nor for releasing an application.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one change |
| scope | the named change on the named server |
| roles | none |
| gate | plan, per-action |
| isolation | none |

Begin without writing anything, as the work mode above sets out, and stay so until the go arrives.

In the gate row, `plan` is your one go after the audit, and auto follows it. `per-action` covers only the listed stops and any commit, push, deploy, delete or spend: each of those needs its own yes.

### Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Audit only | List what the machine runs and what else depends on the thing you will touch: sites, containers, users, volumes, ports. Note versions and spare disk and memory. Record each site's HTTP status and body size as a baseline | Neighbours mapped |
| 2 | Risks, questions | Say what could break and what would reveal it. Number your questions for answering by number | **You say go** |
| 3 | Back up | Copy the database or volume, the config and the env file. Put the restore command in writing and reread it | Backup and restore command both named |
| 4 | Change | Alter one thing at a time, from tmux or a detached unit so a lost connection does no harm; long jobs print progress | Effect seen |
| 5 | Check neighbours | Probe all dependants from outside the machine and compare with the baseline, then repeat some minutes on | No drift |
| 6 | Explain | In four lines: the change, the way to check it, what is now yours to look after, the move if it acts up | Summary delivered |
| 7 | Runbook | Into the project's infra notes go the actual steps, where the backup is, how to roll back and any surprise | Repeatable and reversible later |

## Rules

- The brief is that nothing breaks. A step with no way back is announced before it is taken.
- Where only you can act (two-factor prompt, DNS panel, provider console), you get a brief numbered guide, delivered step by step.
- Reach the machine through its SSH alias or hostname; a hard-coded address can be stale or unreachable from where you are, and the timeout then looks like a firewall.
- A process manager is restarted via the service unit in charge of it. Do not call its own kill or update command from your session.
- When env values change, confirm them on the running process, since the file alone does not show what it loaded.
- Making the job easier is no reason to loosen a permission or open a port.
- On a shared host, only the named site or container is yours. Never run a cleanup or prune command whose reach covers any other containers, images or volumes.
- Nothing gets deleted until a byte comparison shows the backup matches.
- Keep secrets and internal hostnames out of search queries, tickets and logs.
- Commits wait for a request. A command aimed at a git remote is shown to you, not executed.

## Stops

Stop and ask the user:

- Always once the audit is finished.
- Ahead of a restart that reaches further than the service named.
- When no backup can be taken.
- When spare capacity is too small.

## Done means

An outside check against the baseline confirms the change, the backup has a name, the way back is written and the runbook is there. Pass any lesson that deserves keeping to wrap-up.

## Failure modes

- Believing a failed probe too soon: a bare address, or a command that ended its own session, can pass for a blocked server.
