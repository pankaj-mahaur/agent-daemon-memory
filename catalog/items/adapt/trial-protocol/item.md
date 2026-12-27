---
name: trial-protocol
---
# A/B testing for skills and rules

Read when: you want evidence that an added skill, rule or agent definition helps, before keeping it. Worth the cost for large ones (over about 2 KB) and any that touches deploys or data.

## Fix these before running

- Pass and fail criteria per task that someone can observe.
- The 3 to 7 steps the artifact asks for; note order only where it matters.
- 2 or 3 tasks replayed from real history, such as a fixed bug with a known test. Each finishes in under about 30 tool calls and can be reset. Start a replayed bug from the commit before the fix, in a copy without later commits, and keep the known test out of the agent's sight if it gives the answer away.
- Include one task where the artifact should not matter or could get in the way.

## Arms

| Arm | Setup |
|---|---|
| baseline | artifact absent |
| with | artifact installed |

Run 3 trials per task per arm, each in a fresh session and a clean copy, so nothing carries over. Keep model and task identical across arms.

Runs repeat whatever the task does: use a disposable target and test data, with no live credentials in the environment. If that is not possible, do not run the trial.

## Is it followed

Write the task the way someone would really ask, without mentioning the artifact. A run where the agent was told to use it shows little about ordinary days. If a shortcut is tempting in real work, add one variant of the request with that temptation in it, on the with arm only, and report those runs apart. A step that must happen and is often missed belongs in a hook or check, not in more words.

## Cost line

Print it, with a ceiling, and wait for a yes:

```text
tasks x arms x trials = agent runs (plus judge calls)
3 x 2 x 3 = 18 runs
```

One variant request per task on the with arm adds 9 more runs, 27 in all.

## Judging, in this order

1. Deterministic checks: tests, build, text search of output, order of tool calls. Each must be able to fail.
2. Rule or schema checks.
3. A model judge for rubric points only, preferably another model family, with arms shuffled and unlabelled.
4. A person for security or unclear cases.

Log each trial: pass or fail, tool calls, tokens or time.

## Reading the result

Set the bar before the first run, from what a failure would cost; behaviour that a release depends on should pass every trial. For each arm, report passed trials out of all trials, and name the tasks whose results were mixed.

| Result | Decision |
|---|---|
| beats the baseline | keep |
| no measurable gain | keep as a plain document, or drop |
| worse, or gains cost too much time or tokens | drop |

State the sample size. A handful of trials shows large effects only.

## Traps

- Editing the artifact until it passes these tasks. Hold one task back and run it last.
- Only easy paths.
- A judge that changes its mind between runs deciding the outcome.
