---
name: channel-router
description: "Use when a marketing or content channel (video, social, email) has several guides or playbooks and requests reach the wrong one: a thin router template sends each request type to its guide."
---
# Channel router

One short file that says which guide owns each kind of request for a content channel. It holds pointers and a few binding rules. Style, voice, production and publishing detail stay in the guides; a router that copies them drifts from them.

Fill it from the files that exist. Look for a current channel instruction file first and edit that one. If there is none, save it at `docs/templates/channel-router.md`; never start a second copy somewhere else.

## Fill in

- {channel}: the channel this router serves; one router per channel
- {root marker}: a file that marks the channel's folder, found by looking upward from the current folder; a path you give wins
- {rules file}: operating rules
- {strategy file}: strategy, content pillars and the dated priority
- {status file}: real status and what each open asset waits for
- {request rows}: one row per request type, such as topic ideas, script, asset gathering, edit or render, short cuts from a long piece, final package, upload closeout, cleanup, workflow review
- {guide}: the file to read for that row
- {work file}: where the work goes, one naming pattern per format with a slug
- {output place}: where the finished version goes
- {formats}: only if the channel has several (short vertical video, slide post, single image, feed video), each with its own guide, copy template and file patterns
- {layouts}: the approved layout or format families
- {log}: where status and handoff notes are written

Leave a row out rather than point it at a guide that does not exist.

## Skeleton

```markdown
# {channel} router
Root: folder holding {root marker}. Not found: say so and stop.

## Read first
{rules file}, {strategy file}, {status file}
Your newest instruction beats an older plan.
Compare dated priorities with today. Where an end or review date has passed,
ask what applies now before relying on it.

## Route
Pick the request type and format before writing or producing anything.
Read only that row's guide. Run only the step asked for.
| Request | Guide | Work file | Output |
|---|---|---|---|
| {request rows} | {guide} | {work file} | {output place} |

## Binds every asset
- One lesson and one call to action per asset.
- Layouts: {layouts} only.
- Guide in the table is missing: say so. Do not invent its content.
- This file grants no permission. Publishing, sending, paid generation,
  deleting and pushing still need approval.
```

```markdown
## Change rule
Name the problem and its evidence (someone's words, a failed check, a review
result, a repeatable tool failure). Fix the guide that owns it, try it on one
pilot asset, then use it. One odd case is not a rule. Edit in place, no "v2".

Where a lesson goes:

| Lesson about | File |
|---|---|
| audience or strategy | {strategy file} |
| how it is produced | that production guide |
| look and identity | the brand files |
| one asset only | that asset's record |
| a request sent to the wrong guide | this router |

## Record rule
Write each decision or delivery into its owning file and the index before the
task ends. After significant work, add to {log}: done, waiting, next.
State checks you ran, facts a person told you and things nobody checked apart.
A reported upload is recorded as reported, not uploaded again.
```

Before you keep the router, check it once:

- Every guide path in the table opens.
- No line repeats a rule a guide already states.
- News, quotas, account details and release status are not written here; they change, so point to the file that keeps them.
- It fits on about one screen. If it does not, move detail back to a guide.

Change the router only when routing or a binding rule changes. Also look at it after a correction from the user that changes what "finished" means, after repeated friction, or when a tool, format or brand changes.

## Connect it

A file under `docs/templates/` is not loaded on its own. With the user's yes, put a one-line pointer to the router in the channel's instruction file or the project instructions. Then try one request and see that it opens the right guide.
