---
name: part-brief
description: "Use when writing the prompt that hands one part of a plan to a builder session or subagent. A brief template with scope, done-when, allowed files, checks and report."
---
# Part brief

Fill a copy and send it as the opening prompt of the builder, whether a new session or a subagent. It installs as a new file at `docs/templates/part-brief.md`. The builder knows only what is written here.

The trap that costs most is a brief that does not name the files other running parts are changing. Two builders then edit one list, and git can merge it cleanly in the wrong order. Name those files, and after merging read every shared list, not only the conflicted ones.

## Fill in

- {part id and name}: as written in the plan
- {scope} and {done when}: copied from the plan, not retold; each done-when line can be checked
- {base commit}: the commit hash to start from, read now
- {branch}, {work folder}, {target branch}: the builder's own branch and separate checkout, and where the change goes
- {approvals}: sign-offs the part relies on and already has, or "nothing to approve"; if one is still open, hold the brief
- {allowed paths}: files and areas the part may change
- {busy files}: files other parts are changing, or "none"
- {shared lists}: lists several parts add to, such as an index or registry, or "none"
- {reserved numbers}: migration or sequence numbers kept for this part, or "none"
- {off limits}: actions and areas, such as merging, deploying, pushing shared branches, old migrations
- {inputs}: plan sections, designs, earlier changes to read
- {checks}: exact commands, including {test command}
- {test command}: the command that runs the tests
- {guards}: each protection this part adds that must be shown to fail when removed, or "none"

## Skeleton

```markdown
# Build one part: {part id and name}
Scope: {scope}
Done when: {done when}
Base: {base commit} | Branch: {branch} | Folder: {work folder} | Into: {target branch}
Sign-offs in hand: {approvals}
May change: {allowed paths}
Do not edit, others are on it: {busy files}
Shared lists, append only, at merge time: {shared lists}
Reserved: {reserved numbers}
Off limits: {off limits}. Do not switch the branch of the main checkout.
Read first: {inputs}
Work: small steps, tests first for pure logic, run the checks, then review your own diff and fix anything medium or worse before you report.
Checks: {checks}
Guards to break on purpose: {guards}. Use your own checkout, never live, save the original first.
Data: made-up only. No real user data or production keys, and no secrets in commands, files or logs.
Stop and hand back if scope grows, an approval is missing, access is refused, or done-when is met.
## Report back
1. Branch, change link if one was allowed, and what changed
2. Each done-when line: met, not met or blocked, with evidence
3. Commands, marked Run (seen), Inferred (not executed) or Blocked (why)
4. Each guard: how it was broken, which test failed, restored yes or no
5. Decisions needed, risks, next action
```

Before sending, check that the base hash exists, the busy files and shared lists are current, and someone other than the builder is set to review.
