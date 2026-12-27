---
name: licence-and-provenance
description: "Use when you ask if you can use, copy or ship someone else's code, library, font, icon, image, music, dataset or model, what MIT, GPL or another licence allows, or what credit and notices you owe."
---
# Licence and provenance

Read when: something made by someone else is about to be copied, bundled, adapted or released.

Two questions: may this be shipped or copied, and where did it come from. These are check points, not legal advice. The licence text itself decides, and unclear cases go to a qualified person.

## List what is really there

The package list misses the usual problems. Look also for:

- pasted snippets and copied files
- bundled assets: fonts, icons, images, audio, video
- sample data, datasets and model weights
- text adapted from elsewhere

Give each one a row. Skip build-time tools that are never shipped or distributed, unless their output carries their material.

## Find the licence in the thing itself

Read the licence file, file header, model or dataset card, or the asset's terms page. A registry label or your memory is a lead, not evidence. A package manager's licence listing is a start; confirm unclear entries in the files.

When label and file disagree, write down both and treat the licence as unknown.

No licence or grant found means all rights reserved. Public visibility is not permission to use.

## Check the parts separately

One repository can carry several sets of terms. A code licence does not automatically cover:

- model weights, including limits on what their outputs may be used for
- training or sample data
- fonts, images and media
- a vendored subfolder with its own licence file

A free download or a "free font" page is not a licence. Desktop, web and app embedding may each be granted separately.

A project's own statement about where its content came from can be wrong when it copied that content too.

## Name the family, then read for it

| Family | What it usually means for you |
|---|---|
| permissive | broad use; the notice duty remains |
| weak copyleft | changes to the covered files or library stay under its terms; rules on how it is combined |
| strong copyleft | distributing a combined work can require releasing that work under the same terms |
| network copyleft | offering it over a network can trigger the duty with no distribution at all |
| source-available | readable source with use limits; not open source |
| non-commercial | no commercial use |
| no-derivatives | no sharing of modified copies |
| content attribution | credit, a link to the terms, a note of changes |
| content share-alike | credit, plus adapted versions shared under the same or a compatible licence |

The family only tells you what to look for. The exact text, version and exceptions decide.

## Check the fit

Compare each row with:

- your project's own licence
- how it reaches people: hosted service, shipped binary or app, published source
- the intended use: internal, commercial or distributed

Indirect dependencies count: one can bring stricter terms than anything you picked.

Where combined or derivative work begins under copyleft, and how model output relates to a model's licence, varies by licence and place. Do not decide it from this page.

## Carry out the duties

A licence name on its own is not a notice.

- Ship the licence text and the copyright line with the material.
- Keep a notice file and mark changed files where the licence asks.
- Put credit where a user of the product can find it.
- Where a copyleft licence is triggered, provide the source it asks for, in the way and for the period its text states, or do not ship until that is arranged.
- Light rewriting does not remove the credit owed.

## Check who owns your own work

Work done for an employer or client may belong to them under the contract. Having written it yourself does not make it reusable elsewhere. Read the contract before carrying code or text across.

## Write the origin record when you copy

Do it in the same change as the copy, because the source and version are hard to recover later. Keep it next to the adopted material; first look for an existing record or third-party notices file and add to it.

```text
source:    where it came from
version:   exact commit or release, never a floating branch
licence:   as read in the files
changes:   what was altered
reviewed:  date
```

Something examined and rejected can be recorded too, with the reason.

## Report the result

End with one table, then state what was not checked.

| Thing | Licence | Allowed use | Duty | Status |
|---|---|---|---|---|
| name and version | as read | for this delivery | notices, credit, source | known, unknown or blocked |

Unknown is flagged and stays not permitted until someone settles it. Blocked items leave the release or get written permission first.

The family list above is dated material: compare it with a current licence guide about every 180 days.
