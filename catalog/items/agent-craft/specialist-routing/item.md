---
name: specialist-routing
description: "Use when specialist agents or reviewers need an owner for work or a question. Ownership map, tie-breaker for doing it yourself or dispatching, single and paired dispatch, checks on returns."
---
# Specialist routing

When a project has specialists, the main thread routes, checks and merges. It does not quietly do their work because it could. That skips the rules only the specialist loads, and nothing shows that it was skipped.

## Write the ownership map

Keep it in the project instructions, one line per specialist. Route by whose judgement it needs, not by which file changes. Fill in your own.

```text
Specialist: {name} | Owns: {kinds of work} | Reads first: {its rules file}
Main thread keeps: code, data, policy, merging, one-line facts
Needs two: {which pair, for which deliverables}
```

## Tie-breaker

Ask: could a find-and-replace command make this exact change?

| Answer | Examples | Route |
|---|---|---|
| Yes | fix a typo, rename a key, swap a number, delete one phrase everywhere | do it yourself |
| No | new content, tone, composition, "should we also..." | dispatch that specialist |

The trap is mechanical work growing into small creative tweaks. "Should I also adjust this?" means the answer is now no. One session can hold both: renaming a setting key across files is yours, rewriting the help text that explains the setting is the specialist's.

In doubt, dispatch. An extra call costs less than output that ignored the domain's rules.

## Before you dispatch

- Check that every path in the brief exists now. Folders move and old briefs keep the old path. A specialist that cannot open its rules file improvises from memory and does not say so.
- Name the rules file and any notes file it may append to.

## One, two, or two rounds

- One specialist: one call with the full brief.
- Two independent specialists: both calls in one message so they run together. Tell each to stay in its own part; you merge.
- If one needs the other's output, run them in order.
- Where taste decides: round one returns 2 to 4 options with one recommended. Wait for the user's pick. Round two sends the same specialist the locked pick to produce the final work.

## Escalation

Specialists do not call each other. One that meets a question in another domain returns this line and stops that part:

```text
ESCALATE -> {other specialist}: {question}
```

You dispatch the other one, then pass the answer back with the first one's earlier result.

## Check before the user sees it

- [ ] The domain's own validation ran on every field it covers.
- [ ] If options were due, they are there and you waited for the pick.
- [ ] The specialist wrote only what it was allowed to write.
- [ ] Parallel results agree: same item names, same tone, nothing in one contradicting the other.
- [ ] The project's hard limits hold (banned claims, paused channels and the like).
- [ ] The result has the shape that was asked for.

A failed line goes back to that specialist with the reason. Fix it yourself only if it passes the tie-breaker.
