---
name: logo-and-svg-asset-rules
description: "Use when placing or exporting a logo, or an SVG turns black, off-centre or loses detail on dark grounds. Covers variants, clear space, minimum size and SVG traps."
---
# Logo and SVG asset rules

Read when: you place, convert or export a logo or other SVG artwork, or one renders wrong.

## Start from the symptom

| What you see | Likely cause | Section |
|---|---|---|
| Logo is black, ignores text colour | SVG loaded as an image | Colour |
| Knocked-out detail vanishes on dark | plate painted with the text colour | Colour |
| Part of the art moved or resized | a group transform was lost | Converting |
| Missing gradient or clip | broken or duplicated id | Converting |
| Drawing sits off-centre in its box | box ratio differs from the viewBox | Layout |
| White box around a cut-out | no real transparency | Export checks |

## Variants and placement

- Name each variant and its place: full lockup, symbol alone, wordmark alone, stacked for square or narrow spaces; each in full colour, one colour and reversed for dark grounds.
- Define clear space from a part of the mark, such as the symbol height or a letter height, so it scales with the logo.
- Set a minimum size per variant, in px for screen and mm for print. No standard number fits all marks: ask for the brand's figure or test down until detail breaks. Below it, use the symbol alone.
- Misuse list: stretch, rotate, recolour outside the variants, add effects, redraw, crowd, or place on a busy or low-contrast ground.
- Judge a newly received or generated mark on white first, then on dark.

## Colour

- `currentColor` follows the page text colour only when the SVG is inline in the document. Through an img element or a CSS background the file is its own document, so the colour usually resolves to black. Inline it, or ship one file per colour.
- Split the mark into what changes with the ground (often the wordmark) and what must not (a plate behind knocked-out shapes). Never paint the plate with `currentColor`: on dark it turns light and the detail disappears.

## Converting and cleaning

- Read the transform on every group before flattening or copying paths.
- When rewriting attributes by pattern, match the whole attribute name: a rule for `width` also hits `stroke-width`.
- A design tool's node export can carry parent groups, backgrounds and clips. Keep the node's own group and its definitions, confirm every `url(#...)` reference still resolves, and check the viewBox frames the art.
- Several inline SVGs on one page share one id space. Prefix ids per file, or one logo picks up another's gradient or clip.
- Exported text is often outlines, so it cannot be read by a screen reader. Give the image an accessible name.

## Layout

- By default `preserveAspectRatio` keeps the ratio and centres the drawing, so a box stretched by a flex parent makes the mark look offset. Size the box to the viewBox ratio, or set the attribute on purpose.
- An image hidden with CSS is normally still downloaded. Do not ship every variant hidden.

## Export checks

- Read the corner pixels of a cut-out. A file can have an alpha channel that is fully opaque.
- After any change, render on light and dark at the minimum size and look at it.
