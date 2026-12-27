---
name: content-edit
description: "Use when wording on the website must change: a button label, tagline, paragraph, price figure, opening hours, address or photo. Edits the files where each fact lives and compares before and after."
argument-hint: "[what should change, old and new]"
---
# Content edit

The usual miss is the second copy: a fact fixed on the page you looked at and left stale somewhere else.

## When to use

- Text, contacts, labels, prices or photos on a file-based or generated site need to change.

## Not for

- A live content system with stored versions, where saving publishes.
- Writing or redoing a page's copy so it persuades: <<item:copy-first-pass>>.
- A new news item or profile: <<item:collection-entry>>.
- A page-wide accessibility audit: <<item:a11y-pass>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | brief |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Open the project's "where each fact lives" table: page copy, contacts, media description and crop, navigation, interface strings, forms, generated documents. If there is none, find the homes, ask about the unclear ones and offer to write it into the docs.
2. Name the single home of this change. If the fact is typed in several places, say so and plan to move it to one, or list every copy. Never hand-edit a generated file. A fallback data file changes nothing while the live source answers.
3. Check the field's type: plain label, plain text or markup. Do not type values the code derives (ordinals, forced capitals, defaults, formatted phone numbers, built file paths); change the raw value.
4. Copy approved wording exactly, punctuation included. Where wording is missing, a visible [bracketed placeholder] may stand in a draft or preview only: list it in the report. The change is not done or published while one remains.
5. Section ids and anchors are public addresses: rename one only with a redirect.
6. Before editing, save a view of the unchanged page at desktop width and near 390 px.
7. Search the tree for the old value and its other shapes: raw, formatted, link form, a distinctive fragment, each language. Words inside an image need a look. List each hit with old and new value, wait for a yes, then edit. A replaced live image gets a new file name; rewrite its description.
8. Run the site's check, `{test command}`, and quote errors as given. Never loosen a schema to make it pass. Regenerate generated docs if data keys changed, rebuild, and rebuild any per-language search index. Search the built output for the same variants.
9. Compare a local preview with the saved view, in every affected language: no sideways scroll, no broken image, descriptions present, longer text wraps, text over a photo still readable. A translation can run about 30 percent longer. Do not submit real forms.
10. Report old value, new value, where edited, check results and what was not looked at.

## Stops

- You cannot tell which of two places is the source.
- New wording is needed to publish or finish and none was supplied.
- The check fails for a reason outside this change.

## Done means

- A search for every variant of the old value, in source and built output, finds only intended leftovers, each named.
- No bracketed placeholder remains.
- The check and build passed.
- Before and after were compared, or the report says "not verified visually".
- Offer a new row for the location table at wrap-up.

## Failure modes

- A hand edit disappears at the next generation.
- The check passes and the phone layout breaks.
- "Looks right" is claimed for a page nobody rendered.
