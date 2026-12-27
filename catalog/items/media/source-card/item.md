---
name: source-card
description: "Use when a video should show where a claim, stat or headline comes from: an on-screen card with publisher, date and what it proves, and labelling rules."
---
# Source card

A small card that tells the viewer who said it, what it is called, where and when, and what it proves. It is also the honest substitute when a real capture cannot be made.

## Fill in

- `{number}`: the matching row in your claim notes.
- `{publisher}`: the organisation or platform.
- `{title}`: copied exactly, never rewritten to sound stronger.
- `{domain}`: the web domain, or the full address if it is short.
- `{date}`: the publication date, or the words "date not shown".
- `{proves}`: one or two lines.
- `{caveat}`: preview, company claim, demo only, or "none".
- `{highlight}`: the line or area of the claim to mark.
- `{why}`: optional note on why it matters.

## Skeleton

```text
SOURCE CARD {number}
{publisher} - {title}
{domain} - {date}
Shows: {proves}
Note: {caveat}
Highlight: {highlight}
Why it matters: {why}
```

A made card comes last: use it only when a real capture fails or is too noisy or unsafe to show. The full order of evidence is in <<item:proof-led-edit-rules>>.

On screen:

- Label a made card as a source card or recreation, and keep it unmistakably unlike a real screenshot. Never fake a post.
- A post recreation is plain text: platform, account, date and the claim paraphrased. Leave logos out if your right to use them is unclear.
- Show it only while the narration is about that source, clear of captions, presenter window and player controls.
- It should fit a lower third and be readable on a paused phone. Cut words before shrinking type; if it still does not fit, use a full frame with the same fields.
- Stock footage, generic icons and generated art can decorate a layout. They prove nothing.
