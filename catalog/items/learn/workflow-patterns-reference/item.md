---
name: workflow-patterns-reference
description: "Use when you want the right shape for a whole job before it begins. Compares nine workflow patterns side by side: stages, checkpoints, stop rules and usual failures."
---
# Workflow patterns

Read when: you are picking or designing the way a task will be run, before any of it starts.

Pick by the shape of the risk. Every loop needs a stop condition and a cap before its first round.

## Choose

| Situation | Pattern |
|---|---|
| A feature worth a design | 1 gated pipeline |
| Unfamiliar or large codebase | 2 research, plan, implement |
| Behaviour must be agreed first | 3 spec-driven |
| Many small tasks with a machine check | 4 autonomous loop |
| Many independent items to judge | 5 fan-out with verification |
| The same mistakes keep returning | 6 compound loop |
| Work lives in an issue tracker | 7 ticket slicing |
| A pull request is failing checks | 8 green-check loop |
| Something is broken | 9 bug loop |

Small, clear changes need none of these. Too much ceremony is the common cost of 1 and 3.

## 1. Gated feature pipeline

- Phases and artifacts: design agreed; isolated worktree with a passing baseline; plan of small tasks with file paths and a check each; execution with a progress ledger; test first inside each task; task review (spec, then code quality); whole-branch review; finish.
- Gates: you sign off the design and say go on the plan; baseline passes; each test is seen failing, then passing.
- Stop: the task list is empty. Give each task a fixed limit on fix attempts, set before the run. If it is reached, change something (a fresh worker or more context) or decide the point yourself and write down why.
- Fails when: "close enough" counts as done, the controller fixes code itself and fills its own context, or someone trusts that one more round will converge.

## 2. Research, plan, implement

- Phases: research notes that you correct; a plan file that you review; implementation phase by phase, writing status back into the plan.
- Gate: you correct the research and approve the plan before implementation.
- Each phase starts from the previous artifact, not the chat, so the context stays small.
- Stop: all plan phases verified.
- Fails when: research or plan goes unread. A mistake there is copied into everything built on it, so it costs far more than a mistake in one piece of code. Artifacts also go stale if code changes between phases.

## 3. Spec-driven development

- Phases: specify, plan, tasks, implement, then merge the change back into the living spec. A light variant is explore, propose, apply, verify, archive.
- Gate: a person reviews the proposal before code.
- Stop: implementation and convergence checks repeat until spec and code agree, or a round cap set beforehand (for example three) is reached; then report what still differs.
- Fails when: long generated specs go unread, or the merge-back step is skipped and spec drifts from code.

## 4. Autonomous loop with stop and budget

- Phases: requirements with you; a planning pass that writes a gap list and no code; then a building loop where each round starts with fresh context, does one task, and commits only when tests and type checks pass.
- Gate: the gap list exists before building starts; a commit needs passing tests and type checks.
- Stop: every item passes and the agent says so (require both signals), or the iteration cap, rate limit or a stall breaker trips.
- Write the condition as one measurable end state, the check that proves it, and the constraints that must hold. A judge that reads the transcript sees only what the agent showed. In Claude Code such a goal condition holds up to 4,000 characters (checked 2026-12-24).
- Fails when: there is no cap (set one yourself), completion is claimed falsely, weak checks let broken code in, or one round takes several tasks. Run it in a sandbox or worktree.

## 5. Fan-out with adversarial verification

- Phases: list the items; one agent per item; other agents try to refute each finding; one report with only confirmed findings.
- Gate: the list is not empty; a failed agent leaves an empty slot you must count.
- Stop: every listed item has a verdict or is counted as failed; then one report, with no further rounds.
- Fails when: empty slots go uncounted, or verifiers only repeat what the first agent said.
- Give verifiers the raw evidence, not the first agent's reasoning, or they rubber-stamp.
- Try a small slice first: cost grows with items. In Claude Code workflows (checked 2026-12-24) up to 16 agents run at once by default, fewer on small machines, a run over 25 agents is flagged as large, and there is no mid-run user input, so sign-off between stages means separate runs.

## 6. Compound loop

- Phases: plan, work, review, then record the lesson in the cheapest durable form: a test or lint rule first, then a coding standard, then a written learning.
- Gate: record only when verified work produced reasoning the code, tests and docs do not hold.
- Stop: one pass per finished task; it ends once the lesson is recorded or judged not worth it.
- Later cycles read the learnings; prune stale and overlapping ones.
- Fails when: a lesson a check could enforce stays prose, or capture on every session bloats memory.

## 7. Ticket slicing

- Phases: question the idea; write a spec; cut thin end-to-end tickets with explicit blocking edges; implement the ready ones; look back.
- Gate: blocking edges make "ready" computable. Stop: no open tickets on the spec.
- Fails when: tickets are cut by layer instead of end to end, or blocking edges are missing, so work starts before what it depends on.

## 8. Green-check loop for a pull request

- Loop: push, wait for checks, read failures and review comments, fix, push.
- Gate: each round starts from the actual check output and review comments.
- Stop: actionable checks pass and serious comments are addressed. Human approval and merge are not part of the loop.
- Fails when: a flaky check retries forever or a "fix" weakens a test. Set a retry cap and leave tests alone unless the test itself is wrong.

## 9. Disciplined bug loop

- Phases: a feedback loop that goes red on this bug; minimize; hypothesize; instrument; fix; regression test; verdict.
- Gate: no fix before the feedback loop goes red on this bug.
- Stop: the verdict is verified, partial or failed, or a cap on fix attempts set beforehand (for example three) is reached. Only verified counts, meaning the original symptom is shown gone, not just that tests pass.
- Fails when: the fix follows a guess that was never reproduced, or attempts pile up on the same wrong idea.
