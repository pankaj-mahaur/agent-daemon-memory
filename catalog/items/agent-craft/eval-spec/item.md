---
name: eval-spec
description: "Use when pass and fail criteria must be written before an AI feature, prompt, agent or model change. A fill-in eval set: cases, graders, baseline and report."
---
# Eval spec

Fill this in before the work starts: criteria written afterwards describe what was built, not what was wanted. Keep the file with the code under version control. It installs as a new file at `docs/templates/eval-spec.md` and never replaces an existing one.

Include refusals, bad input and near misses, not only the happy path. Use a model judge only where code or a rule cannot decide, and never leave a security judgement to automation alone.

## Fill in

- {feature}: the feature, or the prompt, agent or model change
- {date or revision}: when this set was written, or its revision number
- {baseline}: the commit or checkpoint measured before the change
- {history file}: where run results are appended
- {capability case}: something the system could not do before, with an id
- {input}: the exact text, files and starting state the case runs from, so another person can rerun it
- {success criteria}: what a second person can check and get the same answer
- {expected output}: what a passing answer contains
- {regression case}: existing behaviour that must still hold, with an id
- {check}: the command or observation that shows it
- {decided by}: the command that settles the case, or, where no command can, who reads the output
- {how to judge}: what is run or looked for, written so that a second judge reaches the same verdict; for a score, what each value means and where the pass line is
- {risk level}: low, medium or high
- {release-critical}: yes or no; yes means a failure of this case blocks the release
- {baseline rows}: one row per case, measured before the change, in the run log columns
- {target pass rate}: fix before the first run how many tries each case gets and how many must pass, based on what a failure would cost; a release-critical case passes on every try
- {run log rows}: one row per case per run, with every attempt recorded, for example "1 no, 2 yes, 3 yes"; do not stop at the first pass
- {totals}: per block, cases that met their target, and how many of those passed only after a retry
- {difference}: change from baseline in pass rate, cost and latency
- {verdict}: whether the change can go ahead; if it cannot, the ids that block it and why

A pass on some try and a pass on every try are different claims. Say which one a figure is.

## Skeleton

```markdown
# Eval spec: {feature} ({date or revision})
Baseline: {baseline} | History: {history file} | Target: {target pass rate}
## Capability cases
{capability case}: input: {input} | success: {success criteria} | expected: {expected output}
## Regression cases
{regression case}: input: {input} | check: {check}
## Judging
| Case | Decided by | How to judge | Risk | Release-critical |
|---|---|---|---|---|
| id | {decided by} | {how to judge} | {risk level} | {release-critical} |
## Baseline
| Run | Case | Attempts passed | Result | Cost | Latency |
|---|---|---|---|---|---|
{baseline rows}
## Run log
| Run | Case | Attempts passed | Result | Cost | Latency |
|---|---|---|---|---|---|
{run log rows}
## Report
Totals: {totals}
Against baseline: {difference}
Verdict: {verdict}
```
