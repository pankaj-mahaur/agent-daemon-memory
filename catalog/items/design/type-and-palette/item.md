---
name: type-and-palette
description: "Use when a site, app or newsletter needs a look: which fonts (lettering) and which colours (shades) suit its readers and mood. Gives three of each, contrast checks, font licences and a loading plan."
---
# Type and palette

Choose both together from the product, then prove them: a ratio for every text pair and a licence for every font.

## When to use

- "Pick fonts and colours for this" with a product, audience or mood.
- An existing palette fails contrast or has no dark theme.
- A font is chosen on looks and nobody checked scripts, axes or licence.

## Not for

- A whole identity with voice and guidelines: <<item:brand-kit>>.
- Only a shortlist of pairs: <<item:font-pairings>>.
- A variable font that renders thin or narrow: <<item:variable-font-audit>>.
- Writing token files, installing a named font or changing one button's colour.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | full |
| scope | one product |
| roles | none |
| gate | concept |
| isolation | none |

1. Read the brief and any fixed brand colours or faces. Ask only for what is missing: product type, audience, three to five mood words, languages and scripts, themes, and what text sits on (flat colour, photo, gradient).
2. Decide what the type of product demands before the mood: a dense tool needs clear digits and small sizes, a reading product long-text comfort, a money, health or legal product restraint.
3. Draft three palettes by role: background, foreground, primary, secondary, accent, muted, border, destructive, focus ring. Every filled role also gets the colour of content on it. Each accent keeps one job.
4. Calculate a contrast table: every text role on every ground it can land on, including raised surfaces, in every theme. Default WCAG 2.2 AA: 4.5:1 for normal text; 3:1 for large text (24 px, or about 19 px bold), control edges and focus rings. On a photo or gradient, sample the real ground at its worst spot.
5. When a pair fails, change a colour and recalculate. A colour lightened to look livelier is a new pair.
6. Draft three type pairings (display and body, or one family with enough range). For each give the source, what the licence file allows (web, app, self-hosting), fallback stack, coverage of every script and a named fallback for gaps, and why it fits.
7. For a variable file, check its axes, declared ranges and rendering with <<item:variable-font-audit>>.
8. Plan loading: self-host where the licence allows, preload only files used on the first screen (with `crossorigin`, or the file is fetched twice), pick `font-display`, and tune the fallback with `size-adjust` and metric overrides so the swap does not shift layout. Remove static files a variable file replaces.
9. Show three and three with a specimen of real content, recommend one of each with reasons, and wait for the pick.

## Stops

- A licence cannot be found or does not cover the use: do not name that font as final.
- A required script or numeral style is missing and no fallback covers it.
- A text role still has no passing pair: report it rather than lowering the target.

## Done means

- Each font has a licence line and coverage for every script.
- Every text role passes on every ground in every theme, with the numbers shown.
- One pairing and one palette are recommended and the user has picked.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- Only the light theme is checked.
- Muted text passes on the page and fails on a card.
