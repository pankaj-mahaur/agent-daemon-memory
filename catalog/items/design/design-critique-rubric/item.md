---
name: design-critique-rubric
description: "Use when a design needs scoring or options need comparing. An evidence rule, a ten-part interface audit and ten critique criteria with ship thresholds."
---
# Design critique rubric

Read when: you score a design or page, compare options, or decide whether one can ship.

## Evidence rule

Score only what you saw live, measured or read in source, and write one line of evidence per score. Anything else is "not checked", never a high or low number. Check each theme in scope and a phone width, and look at the screenshot itself.

## Audit: is the interface healthy

Score 0 to 10 each. Give one fix per weak score, naming the place (file and line if you have code).

| Dimension | Look for |
|---|---|
| Colour consistency | one palette or token set, or stray values |
| Type hierarchy | headings, body and captions clearly ranked |
| Spacing rhythm | one scale, such as steps of 4 or 8 |
| Component consistency | similar things look and act alike |
| Responsive | works at 320 to 375 px, simplified rather than shrunk |
| Dark theme | designed, not inverted or half done; n/a if none planned |
| Motion | has a purpose, calm, off under reduced motion |
| Accessibility | contrast, visible focus, target size, labels, keyboard |
| Density | neither cluttered nor empty |
| Polish | hover, focus, loading, empty and error states |

Under polish, note signs of a generic generated look: gradients everywhere, a default purple-to-blue, glass blur with no purpose, everything rounded, every block animating on scroll, a centred headline over a stock gradient, type with no character.

## Critique: is this option good enough

Score 1 to 5 each, against the current version if there is one.

1. First-screen clarity: what this is and the one primary action.
2. Real content visible fast.
3. Distinctiveness.
4. Typographic craft.
5. Motion with purpose.
6. Accessibility.
7. Performance.
8. Content honesty: samples labelled; no invented data, claims or features.
9. Mobile quality.
10. Respect for the existing brand.

## Ship thresholds

Defaults from practice, not a measured standard. Agree changes before scoring.

- Reject first: the criterion for the page's main job (by default the first) scores 1 or 2, whatever the average.
- Every criterion 3 or higher.
- Content honesty 5.
- Accessibility and mobile 4 or higher.
- Average 4 or higher.
- Average only the scored criteria and list the rest. A failed threshold still rejects. Otherwise a criterion not checked means no ship decision yet, unless it cannot apply at this stage (such as performance of a static mockup): then name it as a check to do before release.
- Nothing below the current version, unless the trade is agreed and written down.

## Comparing options

- Give all options the same copy, data and tokens, or the scores measure the content.
- Score one criterion across all options before the next, so the scale does not drift.
- Report findings by severity with a fix each. A taste with no observable reason gets no score.
