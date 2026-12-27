---
name: responsive-fit
description: "Use when a finished desktop page, header, columns or dashboard is squished, clipped or unusable on small screens and needs a phone layout while tablet and desktop stay identical, proved by screenshots."
argument-hint: "[page or section]"
---
# Responsive fit

The contract: the phone style becomes the base, today's values move behind the tablet-and-up breakpoint, and tablet and desktop look exactly as before.

## When to use

- A desktop-first section or page must work at phone width.
- A phone shows sideways scroll or clipped content.
- The desktop design is signed off and must not move.

## Not for

- A new mobile-first design from nothing.
- One class that has no effect: that is a cascade problem, not a layout job.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | full |
| scope | project |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Read the project's breakpoints. Set the widths: 320, 390, the tablet breakpoint, desktop, and one width between two breakpoints. List the bands (sections) to do. Check that the page has a viewport meta tag with `width=device-width` and `initial-scale=1`, and add it if missing: without it a phone lays the page out at a wide default width. Show this plan (widths, bands, files to edit) and wait for a yes before the first edit.
2. Before any edit, screenshot each band at tablet and desktop widths with motion off or finished. Save them outside the source tree, in a short path: long paths can make the write fail.
3. Take one band. Move its current values behind the tablet prefix, then write phone values as the base: stack columns, fluid widths, wrapping rows, content height in place of fixed height. Body and input text at least 16px (smaller inputs zoom on focus in iOS Safari). Touch targets at least 24 by 24 CSS pixels (WCAG 2.2 AA), 44 where you can. Nothing essential only on hover.
4. A new component option defaults to the old output. Look for an existing asset before exporting a new one.
5. Check phone width honestly. A headless window has a minimum width, so a narrow screenshot can be a cropped wider layout. Use the browser library's viewport emulation, or load the page in a same-origin iframe of that width. First assert that the inner window width equals the requested one; if not, conclude nothing. An iframe or emulated check does not prove that tag works on a phone, so read it in the page source.
6. At 320 and 390, compare the document's scroll width with its client width: equal means no sideways scroll, not that nothing is clipped. Even then, list visible elements whose right edge passes the width or whose own scroll width exceeds their client width, and check each (an intended scroller is fine). Hiding overflow on a wrapper is not a fix. Numbers are the evidence, the picture supports them.
7. A probe page placed in the web root is deleted in the same turn; confirm version control status does not show it.
8. Pixel-diff tablet and desktop against the baseline. Any change there is a bug unless the user accepts it.
9. Commit point: offer one commit for this band alone, then take the next.
10. Report a table of bands by width. Emulation is not a real phone: offer a live check and print the tunnel or local-network command for the user to run, with what to look at.

## Stops

- The inner width cannot be made to match: say the phone check was not done.
- Fitting the phone needs content removed or the desktop changed: ask.
- A live preview would expose the app publicly: the user starts it, not you.

## Done means

- No sideways scroll or clipped content at 320 and 390, tablet and desktop unchanged in the diff, the in-between width looked at.
- An earlier report that turns out wrong is corrected in plain words.
- A lesson that will recur was offered at wrap-up.

## Failure modes

- A base value is edited without re-adding the old one behind the prefix, and desktop shifts.
- Only exact breakpoint widths are tried.
- Late fonts or images move the screenshot and the diff reports noise: wait for both.
- A full-screen-height section clips on short phones.
