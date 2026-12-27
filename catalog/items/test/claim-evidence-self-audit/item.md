---
name: claim-evidence-self-audit
description: "Use when about to say a job is complete, all covered or all checked, or when asked whether you really read every file. Five questions on what was opened, run or skipped, then a short statement."
---
# Claim and evidence self-audit

"All checked" usually means "all that my search returned". Run this before the final answer of a sweep, audit or multi-step task.

## Five coverage questions

1. **What is the full set?** Name it and count it with a listing or search you ran. If you cannot count it, you cannot say "all".
2. **How much of it did you open?** Give opened out of total. A search hit, a file name or a helper's summary is not an opened item.
3. **How did you check?** For each claim, name the command or action and what it showed. If the answer is "I wrote the script" or "it should", ask whether it ran.
4. **What did you skip or swap?** Compare with the tools and steps that were asked for. A different search tool, a sample instead of the whole set, or a step dropped as unnecessary gets said.
5. **What could your method not see?** Other folders, generated or ignored files, other spellings, other branches or environments. A clean result from one scanner covers only what that scanner looks for.

## The coverage statement

Put three lines in the report:

```text
Covered: <n of total> <what>, by <method>.
Not covered: <what was left out or swapped, and why>, or "nothing".
Rests on: <claims you did not run or open yourself>, or "nothing".
```

## When the answer is no

If a question shows a gap and closing it is cheap and inside the task, close it and update the statement. Otherwise report the gap as it is. A later "did you really check?" should get the same three lines, not a stronger claim.
