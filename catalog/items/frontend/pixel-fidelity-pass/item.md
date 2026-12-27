---
name: pixel-fidelity-pass
description: "Use when a page must match its design to the pixel, or a claim that it looks right is disputed. Measures boxes and ink in a real browser and ends in a parity table with deltas."
---
# Pixel fidelity pass

## When to use

The result has to match a reference within a stated tolerance, and "looks right" is not enough. Needs a browser you can script and a shell.

## Not for

- Building a page section by section from a design.
- Comparing a rebuild with an already built original.
- Checking contrast and nothing else.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | full |
| scope | one page or section |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Write at the top of the report: the reference (a design export), render width and height, and tolerance (default 1 px). Ask once for anything unknown, then agree the list of elements to measure.
2. Read the node and download its assets in the same session, since links expire. Do not trust a frame that reads as empty; export it.
3. Write a spec sheet: layers in paint order, each with box, opacity, blend and whether its image has alpha; type settings for every text leaf.
4. Load the real font files at the real sizes, and confirm in the browser that the intended font loaded. A lookalike or a scaled measurement gives wrong widths.
5. Check vertical metrics. A font can carry typographic ascent and descent that differ from its platform values, and the design tool and browser may use different sets, moving large text by several pixels. Measure the baseline or the ink, then correct with line height or a metric override, not stray margins.
6. Rebuild the background first (gradients, washes, scrims, textures) so later differences sit on the right ground.
7. Use the project's token where it equals the design value. Express only the rest through a unit equal to one design pixel at the artboard width, so each number traces back to the design. Do not size text by viewport width alone: keep a rem part and check at 200 percent zoom.
8. Render at exactly the frame size, device scale 1 (or matched to the export), fonts loaded, animations stopped, scrollbars taking no width.
9. Compare every leaf element's x, y, width and height with the sheet. Then compare the ink: diff a screenshot against the design export. Boxes can match while glyphs and pixels do not.
10. Check text contrast against the composited background, not a declared colour. Capture it with the text made transparent, take the pixel behind each run that is closest to the text colour, and compare with the project's target, else WCAG AA (4.5:1, or 3:1 for large text). Record each run as a row in the table.
11. Look beyond the frame: other widths, overflow and what sits below the fold.
12. Fix, re-measure, and report a table: element, property, design value, rendered value, delta, pass or fail, how measured. Anything skipped is "not measured".

Antialiasing differs by platform, so judge boxes by number and ink by eye on the difference image. A script that dumps element boxes plus a screenshot diff is enough. A separate read-only reviewer may run steps 9 to 11.

## Stops

- An asset is missing or two frames disagree: ask which is the target.
- The same difference survives two rounds of edits: stop guessing and take a new measurement of the cause.
- The page cannot be rendered at the frame size: report it, not a pass.

## Done means

Every listed element has a row with a measured delta or "not measured", and no row outside tolerance is marked pass. When the user typed this run, hand the traps and font corrections you learned to wrap-up.

## Failure modes

- A few sampled elements reported as an exact match.
- A match claimed from reading the code.
- A difference image taken at another scale or with a fallback font, then "fixed" in the CSS.
