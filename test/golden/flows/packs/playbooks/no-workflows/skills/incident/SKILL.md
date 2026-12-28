---
name: incident
description: "Production is broken for users now: stabilise first, keep evidence, fix the cause, prove it from outside, then write down what happened so it cannot repeat quietly. Typed only."
argument-hint: "<what is failing, and where>"
disable-model-invocation: true
---
# Incident: stabilise, find the cause, prove it, write it down

Incident: $ARGUMENTS

**Use when** a live system is down, erroring or degraded for real users, or money or data is at risk.
**Not when** the problem exists only in development. Use the `fix` preset.
Read-only first. It writes to production only when your request says to fix or restore the live service; otherwise it works up to that step and hands you the exact commands.

## Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Confirm and scope | Probe it yourself from outside: what is failing, since when, for whom. Is a deploy or CI job running right now? | One line: what is down, what still works |
| 2 | Settle who drives | Read it from the request: asked to restore the service with access at hand, the agent drives; otherwise it prepares each command for you to run. Either way the next touch is named before it happens | One line says which |
| 3 | Preserve evidence | Logs, the failing response, recent deploys and config changes, resource state. Copy before anything is restarted | Evidence saved |
| 4 | Stabilise | The least invasive action that restores service: roll back the last deploy, restart the one service, restore the env file. **Back up before any write** | Users are served again, observed from outside |
| 5 | Find the cause | Reproduce, narrow, one hypothesis at a time, now without the time pressure | Root cause in one sentence, with evidence |
| 6 | Fix properly | Failing test first, smallest change, then your usual ship step | The cause is removed, not just the symptom |
| 7 | Prove and watch | Check from outside, then again after a few minutes | Stable on re-check |
| 8 | Write it down | Timeline, cause, fix, and the guard that would have caught it. Name the lesson in the report | A future session would recognise this failure |

## Rules

- "Don't break anything else" is the brief. One change at a time, each reversible, each stated before it is made.
- Never widen access or disable a check to bring a service back.
- A new guard is trusted only after it has been broken once on purpose.
- Money still burning (a rented machine, a paid API loop) counts as an incident: stop the spend first.
- Short updates while it is open, one line each: what you checked, what you found, what is next.

## Defaults

- Your request did not ask for changes on production: change nothing there. Print the stabilising commands in order, mark them not done, and go on finding the cause.
- A restart beyond the single failing service, or a step that would lose data or drop in-flight work: never run it. List it with what it would cost, and take the next mildest step.

## Done means

The service is observed healthy from outside on two checks, the cause and fix are written down, and the lesson is named; or the report says which step is left for you. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Restarting first, so the evidence is gone.
- Treating "it recovered" as "it is fixed".
- Several changes at once, so nobody knows which one helped.
