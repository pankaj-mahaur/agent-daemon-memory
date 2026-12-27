---
name: decision-review
description: "Use when old architecture or tech choices may no longer make sense. Lists each accepted record's assumptions, tests them against today's code, and marks it holding, changed or to replace."
---
# Decision review

Read when: accepted decision records are old, a named dependency changed, or someone cites one you doubt.

A record holds one decision with its reasons and consequences. An accepted record is history: do not rewrite it. A changed choice gets a new record that supersedes it.

## Pick the records

Review records with status accepted. Skip superseded and rejected ones. Start where change is likely: a dependency had a major release, a named path is gone, a provider or plan changed, or an incident involved the area. Without such a signal, a yearly pass is a reasonable default.

## List the assumptions

For each record, write one row per thing that must stay true for the decision to make sense:

| Assumption | Where it comes from | How to check | Result |
|---|---|---|---|

Look in the context and consequences sections for:

- paths, modules and service names;
- versions, limits, prices and quotas;
- load, team size or deadline ("low traffic", "one person maintains it");
- the rejected options and why they lost.

The last is the one most often missed, and it costs the most: the chosen option can still work while the reason the other lost (no support for a feature, too expensive) has disappeared.

An assumption you had to read between the lines is marked `inferred`.

## Check each one

Use current evidence: the code, lock file, running configuration, the vendor's own documentation with the date read. A path that still exists proves little; check that it still does what the record says.

See what changed near a named path since the record's date:

```text
git log --oneline --since=YYYY-MM-DD -- path/named/in/record
```

This shows where to look, not whether the decision is followed: a quiet log proves nothing. For that, open the current code and look for the chosen option in use, and for the rejected option or a way around the decision, for example in imports and the lock file.

Results: `true`, `false`, or `unknown` with what would settle it. Unknown is not true.

## Verdict per record

| Verdict | When | Do |
|---|---|---|
| holds | the assumptions that carry the decision are true | note the review date in the log or index |
| context changed | something is false, but the choice would still be made | add a dated note beside the record or in the index; leave its text as written |
| replace | a false assumption would change the choice | draft a new record, status proposed, naming the one it supersedes |
| undecided | an assumption that carries the decision is unknown, and none that carries it is false | name what would settle it and who can answer; the record stays in force |
| not followed | the code does otherwise | report it: either the code or the decision is wrong, and the deciders choose |

Mark the old record superseded only after the new one is accepted. Until then it still applies. Then link both ways.

## Report

One line per record: identifier, verdict, the failed or unknown assumption with its evidence or what would settle it, next step. List records you did not review, so silence is not read as "holds".
