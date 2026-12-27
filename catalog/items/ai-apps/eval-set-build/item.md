---
name: eval-set-build
description: "Use when a prompt or model change needs measuring, not guessing. Builds an evaluation dataset: real inputs with expected results, graders for the outputs, held-out split, baseline."
---
# Eval set build

Use this to judge a change to a prompt, a model or a model-driven workflow by numbers recorded before the change. You end with cases, a grader per case, two splits and a recorded baseline.

## Frame it

- Write the decision the set serves: ship this change, pick between two, or guard against breakage.
- Describe the behaviour as something you can observe. "Better answers" cannot be graded; "cites the policy section it used" can.
- Tag each case as capability (should now work, did not reliably before) or regression (works today, must stay working).

## Collect about 20 cases

Take real inputs where you can. Before one becomes a case, remove or replace names, contact details, account data and secrets, and check that you may use it. Cover all of these:

| Case type | Example of what it catches |
|---|---|
| Common path | the everyday request breaks |
| Edge input | empty, very long, wrong language, odd format |
| Should refuse or ask | the system guesses instead |
| Near miss | looks like the target, needs different handling |
| Past failure | a bug you already saw comes back |

Add each new real failure as a case.

One case is one record:

```text
id:       refund-07
kind:     regression, critical
input:    the message, plus any starting files or state
pass if:  offers no refund after the window; names the window
grader:   rule check, then rubric
```

Write "pass if" before you build the change. If two people would judge it differently, rewrite it.

## Attach a grader

Choose the cheapest grader that can judge the case (an exact check, then a rule, then a model with a rubric, then a person), and prove that it can fail. In the set itself, keep beside each case what the grader needs:

- the expected value, pattern or schema for a check by code or rule;
- for a model grader, a written rubric: one question per criterion, a fixed scale, a stated pass score;
- for a person, why review is needed and how risky the case is.

Give each case at least one deterministic check where you can, because model graders add noise. Before trusting a grader, feed it one good and one bad answer; if both get the same result, it is broken.

## Split before tuning

Fix about 12 cases for tuning and 8 held out, each part with both kinds and some hard cases.

- Do not read held-out failures while you tune, and never paste a held-out input into the prompt.
- A held-out case you did use moves to tuning. Write a replacement.

## Baseline first

Score the current system on both parts before touching it. Record the model id and settings, the prompt version or commit, the date, cost and time per case, and the score of each case, not only the total.

One case moves the tuning score by about 8 points and the held-out score by 12.5, so compare case by case and do not trust small gaps.

After the change, rerun the same way, then check the held-out part once. Keep cases, graders, baseline and run history in the repository beside the code.

## Instruction following

Whether a system obeys a written procedure is a separate measurement. Use <<item:skill-compliance-probe>> for it.

## Where it goes wrong

- The costliest trap: changing cases or graders in the same step as the system. The two scores no longer compare. Change one, then re-baseline.
- Tuning until the known cases pass while real inputs fail.
- Comparing runs made on different model versions or settings without saying so.
- A set too slow to run. Keep a small fast subset for frequent runs.
