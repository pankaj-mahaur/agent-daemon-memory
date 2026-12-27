---
name: now-next-later
description: "Use when you need to show your team or stakeholders what you are working on now, what comes next and what waits until later, on a one-page roadmap without promised dates."
---
# Now-next-later roadmap

It shows order, not dates. Look for an existing roadmap or backlog first and update it.

## Fill in

- {product}: what the roadmap covers.
- {updated}: date of this version.
- {goal}: the one aim these items serve.
- {now_outcome}: work in progress, at most 3 items and no more than the team can staff. Written as a result, "new users finish setup alone", not "setup wizard".
- {now_measure}: how you will know it happened.
- {committed_date}: only for a real external date, written as "(committed: date, reason)"; otherwise leave it out.
- {next_outcome}: up to 5 problems chosen to follow, solution still open.
- {next_unknown}: what must be learned before it can start.
- {later_idea}: directions worth keeping, rough and unestimated.
- {not_doing}: requests you decided against, with the reason.

## Skeleton

```markdown
# Roadmap: {product}

Goal: {goal}. Updated {updated}. Order may change. Only dates marked committed are fixed.

## Now
| Outcome | Done when |
|---|---|
| {now_outcome} {committed_date} | {now_measure} |

## Next
| Outcome | Still to learn |
|---|---|
| {next_outcome} | {next_unknown} |

## Later
- {later_idea}

## Not doing
- {not_doing}
```

Review every two to four weeks. Pull from Next only when a Now slot frees up; an urgent arrival pushes something out, never makes a fourth. An item untouched in Later for two reviews moves to Not doing or gets a reason to stay. If a real external date exists, mark it committed on that item, in any horizon, and leave the rest undated.
