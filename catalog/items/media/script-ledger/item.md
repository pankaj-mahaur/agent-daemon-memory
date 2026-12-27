---
name: script-ledger
description: "Use when you want a blank table to fill in that lists every claim a narration will make, with evidence, source and dates, before any drafting. Not the script; it also helps choose stories."
---
# Script claim list and evidence sheet

A row for every claim the script will speak, filled before drafting. It is the evidence behind the script, not the script: write that with <<item:proof-script>>. The table that picks the script's stories comes second.

## Fill in

- `{window start}`, `{window end}`: two absolute calendar dates, written first. An explainer has no window: write `none`.
- `{viewer}`: the one kind of person the episode is for.
- `{story count}`: three or four for a short episode.
- `{claim}`: the exact words the script may use.
- `{event date}`: when it happened. `{source date}`: when the page was published. They differ often, and mixing them makes old news pass as new.
- `{status}`: announced, preview, rolling out, or generally available; `not a release` for any other claim. Announced is not the same day as usable.
- `{caveat}`: the limit that must be spoken or shown.
- `{url}`, `{source type}`: primary is first-party (the maker's dated announcement, paper, product page, documentation). Secondary is an accountable newsroom or a third party. Search results and social posts only find candidates.
- `{proof}`: what will be on screen (card, demo, interface, chart, document).
- `{story}`: a candidate story in a few words.
- `{scores}`: 0, 1 or 2 each for consequence (changes what people can do, pay or must follow), new inside the window, relevance to the viewer, evidence (direct, dated, specific) and visible proof. A 2 is met plainly, a 1 only partly. `{total}` is out of 10. An explainer has no new-inside-the-window score: put `-` there, and the total is out of 8.
- `{verdict}`: keep (8 to 10), fill (6 or 7, only to cover a missing category), or reject (below 6). For an explainer: keep (6 to 8), fill (5), reject (below 5).

## Skeleton

```text
Window: {window start} to {window end}    Viewer: {viewer}    Stories: {story count}

| # | Event date | Source date | Claim | Status | Caveat | URL | Source type | Proof |
|---|---|---|---|---|---|---|---|---|
| 1 | {event date} | {source date} | {claim} | {status} | {caveat} | {url} | {source type} | {proof} |

| Story | Scores (C/N/R/E/P) | Total | Verdict |
|---|---|---|---|
| {story} | {scores} | {total} | {verdict} |
```

Rules while filling:

- A story with no usable source is rejected whatever its total.
- A deal, policy action or dispute that only outside reporting covers may rest on a newsroom.
- A company's own benchmark or safety claim is written as its claim, not as an independent finding.
- Keep hedges: research preview, reported and in a simulation never become released, confirmed or works.

Before the script is final, check that every spoken number, date, product name, price and availability claim has a row. Drop a story that resists checking or needs more than two sentences to state accurately. A story covered before returns only with a material update, labelled as a follow-up.
