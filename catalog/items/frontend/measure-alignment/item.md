---
name: measure-alignment
description: "Use when something on a web page looks crooked or not lined up: uneven edges of headings, text, buttons or cards, or a few pixels off. A read-only console snippet measures it."
---
# Alignment probe

The eye accepts a 6 px offset in a screenshot and notices it on the real screen. This probe measures where text starts and ends.

## Run it

Read `references/probe.md` and paste its snippet into the browser console on the page under test.

## Read the result

- Edges within 2 px are one axis. A `nearMiss` value (over 2, up to 12 px) is the first thing to check. Both limits are starting points; change them to fit your spacing scale.
- Every left axis should be the container edge, a deliberate indent, or an exception you can name.
- Right edges are ragged in running text. Judge them only for things meant to end on one line, such as buttons, figures and prices.
- Centred text produces many axes by design. Do not report them.

## Before you trust a number

- Run at each width you support, for example 390, 768, 1280 and 1920. One width proves one width.
- Scroll the section into view and let reveal animations finish. A half-finished slide reads as an offset.
- A headless browser may draw no scrollbar, so its content width differs from the one users get. Compare `innerWidth` with `clientWidth`.
- Measure the longest content too: the longest label, a success message, a translated string.
- Images, icons, canvas drawings and borders are not text and are not listed. Check their edges separately.
- A box edge and the visible letter differ by a little at large sizes. For display headings, confirm on a zoomed screenshot.

## Report

For each finding give the width, the two x values, the gap in pixels and the two elements. After the fix, run the probe again and quote the new numbers. Without a run, write "not measured".
