---
name: prd
description: "Use when a product change needs a written requirements document: headings for what is being built, for whom, what is left out and how success is judged. Blank skeleton, adapted by shape."
---
# Requirements document

One file that states the problem, the solution from the user's side, the decisions taken, the tests and what is left out, in enough detail to cut into slices. It installs as a new file at `docs/templates/prd.md` and never replaces an existing one.

Choose a shape by what the reader has to decide. Extra headings on a small change only slow that reader down.

| Shape | Fits | Adds to or trims from the skeleton |
|---|---|---|
| Full | several teams or high risk | adds qualities to hold (speed, safety, access), rollout and dangers |
| Short | a small change | keeps the need, the behaviour, the measure and what is left out |
| Trial | an idea not yet proven | swaps behaviour for the belief, the way to try it and the result that ends it |
| Rounds | delivery in stages | groups the behaviour by stage and names what each stage waits for |
| Interface | other code calls it | adds calls, replies, failures, who may call and what must keep working |

Write "none" under a heading with nothing to say, and "unknown" for a figure you do not have. Never invent demand, income or effort numbers. Describe behaviour, so the text stays true when code is moved or renamed. Where the exact shape of data matters, add a small example and label it as illustrative.

## Fill in

- {title} and {version}
- {status}: exactly one of draft, ready for slicing, sliced
- {need}: who is stuck, what shows it, and what happens if nothing changes
- {measure}: today's value, the wanted value, by when, and one thing that must not get worse
- {behaviour}: numbered lines, each naming who, what they can do and why, including refusals and failures
- {choices}: what is already settled about parts, data and promises between them
- {proof}: what must be seen working before release
- {excluded}: what is left out, each with its reason
- {open}: questions, dangers and things waited on

## Skeleton

```markdown
# {title} (v{version})
Status: {status}
## Who needs this and why
{need}
## How success is judged
{measure}
## What people can do afterwards
{behaviour}
## Settled so far
{choices}
## Evidence needed before release
{proof}
## Left out
{excluded}
## Still open
{open}
```
