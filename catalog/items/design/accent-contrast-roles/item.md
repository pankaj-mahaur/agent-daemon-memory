---
name: accent-contrast-roles
description: "Use when a brand or accent colour will colour text, icons, borders, a focus ring or a filled button: roles per hue, contrast targets, a ratio formula and the pairs that usually fail."
---
# Accent colour roles and contrast

Read when: a brand or accent colour is about to colour text, icons, borders, a focus ring or a labelled fill.

An accent is first a fill colour. Do not assume it is readable as text. Give each hue named roles and compute every pair.

## Roles per hue

| Role | Used for | Minimum ratio |
|---|---|---|
| solid | shapes, meaningful icons, large text (24 px, or about 18.7 px bold) | 3:1 |
| text | smaller text: usually darker on light ground, lighter on dark | 4.5:1 |
| strong fill | fills that carry small labels, for example the accent mixed toward a darker brand colour | 4.5:1 against its label |
| on-accent | the label colour on a fill | same pair as above |

On dark ground, solid and text may turn out to be one value. White on the raw accent has the same ratio as the accent on white, so a raw accent button with a small white label fails whenever the accent fails as text.

## Targets

- WCAG 1.4.3 covers text; 1.4.11 covers control boundaries, meaningful icons and focus indicators. Check the W3C text before you quote a number.
- For a whole theme, aim body text at 7:1 (stricter than the AA floor) and non-text accent roles at 3:1 or more. Small accent text still needs 4.5:1.
- A decorative hairline at about 1.2 to 1.6:1 is decoration only. A form field or other control boundary needs 3:1 and its own token.
- Set one lightest allowed text value. Do not build structure from muted or see-through text.

## Use

- Spend the accent on the one primary action in a view. Two accents that mean different things never share a fill.
- Colour is never the only signal: add an icon, words or a shape.
- Focus ring: measure it against the surface next to it, not the component. Default to the ink colour with a switch for dark surfaces, a solid line of about 2 px with an offset. A translucent glow is not enough on its own. A ring in the accent colour disappears on an accent surface.

## Compute, do not judge by eye

1. Divide each sRGB channel by 255. If the result is at most 0.04045, divide by 12.92; otherwise add 0.055, divide by 1.055 and raise to 2.4.
2. Luminance = 0.2126 R + 0.7152 G + 0.0722 B.
3. Ratio = (lighter + 0.05) / (darker + 0.05). Never round up to reach a threshold.

Compute on the real ground: tinted page, raised surface, grain or texture (take the worst pixel). Blend a translucent text colour over its ground first. Do both themes. Recompute any ratio a comment or document quotes.

## Pairs to learn from

| Pair | Ratio | Small text |
|---|---|---|
| #FF3D71 on white | 3.41 | fails, although it looks fine |
| #C2185B on white | 5.87 | passes |
| #FFC107 on white | 1.63 | fails, also as a shape |
| #4CAF50 on white | 2.78 | fails, also as a shape |
| #2E7D32 on white | 5.13 | passes |
| #767676 on white | 4.54 | passes, barely |
| white on #6A1B9A | 9.39 | passes |
| #0B57D0 on #F5F1EA | 5.67 | passes |
| #8A8A8A on #F5F1EA | 3.07 | fails |
| #E91E63 on #212121 | 3.70 | fails |

A pair that passes on white can fail on an off-white ground, so compute per ground.

## Traps

- Lightening a green or yellow to make it livelier: those hues fail first on light ground.
- Testing on pure white while the page ground is tinted.
- A shared theme pack should hold data only. Remove or refuse any executable file inside it.
