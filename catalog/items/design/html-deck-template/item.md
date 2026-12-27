---
name: html-deck-template
description: "Use when slides must be one HTML file that opens from disk, or a deck overflows small screens. Gives a fill-in list and a working 16:9 skeleton."
---
# HTML deck template

A starting file for a talk that opens from disk in a browser: one HTML file, a fixed 16:9 stage that fits any window, keys, clicks and swipes, theme variables, a print sheet and one chart drawn from data. No packages and no build step.

| File | Read when: |
|---|---|
| references/deck-shell.md | you are creating the deck file or repairing its layout |

## Fill in

- {deck title}: shown on the first slide and in the browser tab
- {audience}: who is in the room
- {slide count}: the number you plan, to check the final count against
- {theme values}: background, text and accent colours, and at most two font stacks
- {chart data and source}: labels, values, unit and where they came from; with none, leave out the chart slide and its script, parts 6 and 8
- {output file name}: where the deck is saved; look first and never overwrite an existing file

Before writing, give each slide one point and only what a listener can take in while you talk. When the content stops fitting at a size readable from the back of the room, cut words or move part of it to a new slide instead of making the type smaller. Code, quotes and pictures usually read best with a slide to themselves. If the project has design tokens, paste their values into the variable block; the file must not depend on an import at show time.

## Skeleton

Join the parts in the reference into the file, read it, then plan the content in this shape before you edit the sections.

```text
Deck: {deck title}
For: {audience}
Slides: {slide count}
Theme: {theme values}
Chart: {chart data and source}
File: {output file name}
```

Check the fit where the deck will really be seen: the presenting screen, a small laptop window, and a phone held upright and sideways. Everything should be visible without scrolling, and you should be able to move through the deck with whatever that device offers. The stage hides what spills over, so measure each slide for overflow rather than trusting the eye. The bar with the controls must not cover content: its height is reserved in `--nav`, so keep the two in step. A wide stage gets small on an upright phone; if it is hard to read there, say so. Then export to PDF and count the pages against the slides.

Hand over the path, the slide count, where the theme variables are, what you checked and what you did not.

Traps:

- A browser drops a style declaration it cannot parse and shows no error on the page. After editing a size calculation, confirm in the developer tools that it still applies.
- Hiding the controls on short screens can remove the only way to move on a touch device.
- Print options differ between browsers, including whether backgrounds appear.
- A font that fails to load changes line breaks. Recheck with the fallback.
