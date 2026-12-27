---
name: agent-ops-runbook
description: "Use when running agents on schedules or as services, setting limits and metrics for a fleet, or when the failure rate or cost of runs suddenly rises."
---
# Agent operations runbook

Rules for agents that run as services, on schedules or without a person watching: what to control, what to measure, what to do when failures jump. It does not cover one run's budget, the format of the run record or debugging one failed session.

## Controls

- Start, pause, stop and restart each agent, and try each one. A kill switch must halt every run without the agent cooperating.
- Give every run an id, a log, a record of its tool calls and the versions of prompt, model, tools and code.
- Use least-privilege credentials per agent. Inject secrets from the environment, never into prompts, images or logs.
- Set a hard time limit, retry limit and spend cap per run.
- Keep an audit log for high-risk actions, and require a person to approve irreversible ones.
- Build once and deploy that exact artifact. Change one of prompt, model, tool or code at a time, roll out in stages, name the rollback, record who changed what.

## Measures

Compute these from a per-run record: id, outcome, retries, cost, failure class, and start and recovery times.

- Success rate, judged by checking the output. A process that is up is not a task that succeeded.
- What one good result costs: all spend, wasted attempts included, divided by the tasks that passed.
- How often a task has to be tried again, on average.
- How long it takes from the first failure until work is healthy.
- Which kinds of failure occur, and how big a part each one is.

Set alert lines from your own past baseline. No universal threshold exists.

## When failures spike

Work in this order: contain, learn, repair, return.

**Contain.** Find what the failing runs share, such as an agent, a tool, a model or a kind of input, and switch off that path only. If you cannot tell yet, pause the fleet. Hold back every unrelated change until the cause is known, so that new noise does not hide it.

**Learn.** Save a handful of failed runs with their inputs and tool calls while the logs still exist. Compare them with a good run and with the change record.

**Repair.** Prefer returning to the last good version. Otherwise make the narrowest fix that explains the saved failures, then replay them, along with the usual cases and the safety cases. A replay can write, send or delete all over again, so run it against test data or with the write tools stubbed.

**Return.** Let a small share of traffic back first. Widen it only while the measures above hold, because a backlog released all at once can bring the failure back.

Afterwards, write down the cause and keep the saved runs as permanent test cases.

## Examples

**Success drops after a model change.** Switch off that path, save failed runs, return it to the previous model and replay them against both, with write tools stubbed so no action happens twice. If prompt and model changed together, you cannot tell which did it.

**Cost climbs while output is flat.** Retries per task have risen: an action fails and is retried without limit. Cap retries, and make the action safe to repeat or stop retrying it, or side effects multiply with the cost.

**Every run of one agent fails at the same call.** Check for an expired or revoked credential before touching the prompt. Stop its retries, rotate the credential, run one case, then resume.

## Cheap check

Once a month, or on the period you choose, use the kill switch on a test run and confirm that nothing continues. A switch never tried is not a control.
