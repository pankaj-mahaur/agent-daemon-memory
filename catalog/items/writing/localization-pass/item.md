---
name: localization-pass
description: "Use when a help page, manual, signup or onboarding screens need a version in another language, or someone's translation needs checking for mistakes. Keeps product terms and placeholders intact."
argument-hint: "[files or text] [target language]"
---
# Localization pass

A translation can read well and still rename the product, drop a placeholder or burst a button. Check those by count and by eye.

## When to use

- Pages, interface strings or documents need another language, or an existing translation needs checking.

## Not for

- Cleaning up a dictated message.
- Captions for a video.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | medium |
| scope | brief |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Get the term sheet (<<item:glossary-sheet>>). If there is none, draft it from the source text and have it confirmed before translating.
2. Choose per text: machine draft marked for review, translation the user supplies (use it as given), or source language only with a stated fallback.
3. Before writing, look for an existing translation. Show the files, target language and option per text, where the output goes and what it would replace, then wait for a yes.
4. Translate meaning, not word order. Keep placeholders, markup, links and variables unchanged, and keys identical across language files except for the plural forms each language needs. Do not stitch sentences from fragments that another language cannot reorder. List unsure terms as open instead of inventing them.
5. Back-check: for each sheet term found in the source, confirm the output holds it unchanged or in its preferred form. An inflected form counts as a match and is listed for the reviewer. Report the count found and matched. Compare the set of placeholders per string or plural branch, not a raw total.
6. List missing strings, which often fall back to the source language without a warning. Run the parity check if the project has one.
7. Check dates, times, numbers, currency, plural forms (languages have different numbers of them) and text direction.
8. Flag each string more than 30 percent longer than its source. Render and look at phone and desktop width. Rebuild a per-language search index if there is one.
9. If one build wraps differently from another with identical computed styles, compare the font files actually served, since a provider's copy can differ in metrics. Then check balanced-wrapping settings and sizes tied to screen width. Measure rendered text in the page, not on a drawing canvas.
10. Record in one place which locales are drafts and who reviews them. Never claim native quality. Report the locales done, terms checked, strings flagged and what was not rendered.

## Stops

- A term's treatment is disputed or unknown and it appears in prominent text.
- Legal or safety wording has no qualified reviewer: leave it marked as a draft.
- The source text is still changing.

## Done means

- Terms match, each string or plural branch holds its set of placeholders, and no string is silently missing.
- Flagged strings were rendered, or are listed as not seen.
- Drafts are marked, with a reviewer or "none yet".
- Offer new terms and layout lessons at wrap-up.

## Failure modes

- A product name is translated because it is also an ordinary word.
- One plural form is assumed for every language.
- A tag or variable is translated and breaks the page.
