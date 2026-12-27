---
name: incident
description: "Use when production is down or broken for real users right now: stabilise the live system, keep the evidence, fix the root cause, prove health from outside, then write it down. Typed only."
argument-hint: "<what is failing, and where>"
---

# Incident: stabilise, find the cause, prove it, write it down

Incident: $ARGUMENTS

## When to use

**Use when** real users are hit by a live system that is down, erroring or degraded, or when data or money is at risk.

## Not for

**Not when** the problem exists only in development. Use the `fix` preset.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one incident |
| scope | the live system that is down, erroring or degraded, as you name it |
| roles | none |
| gate | decision on who drives; per-action: each write on production, a restart beyond the single failing service, and a stabilising step that would lose data or drop in-flight work |
| isolation | none |

Read-only first. You decide who drives; every write on production waits for your yes.

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Confirm and scope | Probe it yourself from outside: what breaks, who is hit and since when. Check for a deploy or CI job still in flight | A single line naming what is down and what still works |
| 2 | Decide who drives | You type the commands, or you hand over access. If you hand it over: read-only first, and the next touch is named before it happens | Explicit |
| 3 | Preserve evidence | Save logs, the failing response, what was deployed or reconfigured lately and the state of resources, all before any restart | Saved copies exist |
| 4 | Stabilise | The least invasive action that restores service: roll back the last deploy, restart only the failing service, put the env file back. **Back up before any write** | Real users get served again, seen from outside |
| 5 | Find the cause | Reproduce, narrow, one hypothesis at a time, now without the time pressure | Root cause in one sentence, with evidence |
| 6 | Fix properly | Failing test first, smallest change, then your usual ship step | The cause is removed, not just the symptom |
| 7 | Prove and watch | Check from outside, and once more some minutes later | Stable on re-check |
| 8 | Write it down | Timeline, cause, fix, and the guard that would have caught it. Propose the lesson for review; save nothing yourself | A later session could spot this failure again |

## Rules

- "Don't break anything else" is the brief. Make changes singly, each one reversible and announced before you make it.
- Bringing a service back never justifies wider access or a disabled check.
- A new guard is trusted only after it has been broken once on purpose.
- Money still burning (a rented machine, a paid API loop) counts as an incident: stop the spend first.
- While it stays open, report in one-line updates: what you checked, what you found, what is next.

## Stops

- Before any write on production, and before any restart beyond the single failing service.
- When stabilising would lose data or drop in-flight work.

## Done means

The service is observed healthy from outside on two checks, the cause and fix are written down, and the lesson is proposed. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Restarting first, so the evidence is gone.
- Treating "it recovered" as "it is fixed".
- Several changes at once, so nobody knows which one helped.
