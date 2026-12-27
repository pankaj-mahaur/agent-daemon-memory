---
name: section-parity
description: "Use when a rebuilt, migrated or redesigned web page does not look like the old site, design mockup or layout rules: compares section by section across screen widths and classes every difference."
argument-hint: "[page] [reference]"
---
# Section parity

Matching by reading code gives false passes. Capture both, compare, give every difference a class, and write down the ones you keep.

## When to use

- A rebuilt page must look like the original.
- A redesign must match its design file or written layout rules at several widths.
- A family of pages must follow one finished page.

## Not for

- A first build with no approved reference.
- Comparing features between two platforms.
- One single-pixel claim: just measure it.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | full |
| scope | project |
| stop | check: no open bug rows; caps; stagnation: the same difference twice with no new measurement |
| caps | rounds 4, perRun 0, wave 0 |
| cost-line | 0 agent calls |
| roles | none |
| gate | per-action |
| isolation | none |

A round (`rounds`) is one fix and recapture of a section. A section ends `converged` (no open bug rows) or `capped`; never call a capped one converged.

1. Name the reference and its kind (live original, design file, written rules), the widths (1440, 1024, 768, 390, the design's frame width and one between breakpoints), motion on and off, the capture tool and the ledger file. Resume an existing ledger.
2. Rank the truth. A rendered original beats its source code, because scripts rewrite styles; read that runtime logic too. Re-read a design frame before each section: contents can change behind the same id, and a child-layer list can miss an image-filled frame.
3. List the sections. Read each backlog note, including items already refuted, and do not redo them. Settle open product decisions first. Work one section at a time.
4. Before editing a shared file, style or asset, search for its users and measure a shared fix on all of them. A new component option defaults to the old output, proved by comparing rendered HTML or a pixel diff.
5. Capture reference, local and difference images per width and motion setting. Before each capture confirm that the page's inner width equals the requested width, using viewport emulation if needed; discard a capture that does not match. Compare heights first (they explain later offsets), then wrappers and nesting, gaps, type, fonts actually loaded (a different font file renders the same CSS differently) and states. Look at the images yourself.
6. Give every difference one ledger row: bug (fix), deliberate (why), normalised (snapped to a system token), design bug (reference wrong, report), needs input (ask), noise (jitter or animation timing; state the threshold used).
7. Fix the cause of a whole class, sweep sibling sections for it, and recapture.
8. The same difference twice means stop guessing: measure the computed style and box size.
9. Record deliberate differences in a known-differences list beside the design rules. Commit point per section.
10. Report per section: widths by motion, rows by class, what changed, and a part headed not verified.

For a family of pages, write which parts are shared and which vary, fix shared parts once, then check every page.

## Stops

- A cap or the stagnation rule is reached: hand over the ledger.
- The reference looks wrong or changed after sign-off: ask which holds.
- A fix would move another page that is already accepted: ask.

## Done means

- Every difference has a class and the deliberate ones are recorded.
- Routes, links, motion, keyboard and build checks were run or listed as not run.
- A trap that will recur was offered at wrap-up.

## Failure modes

- A deliberate difference is "fixed" back later because nothing recorded it.
- Hugging text in a design is a single line: derive a breakpoint from its length.
- Bottom-anchored art drifts when heights differ.
- Removing a wrapper changes how its child lays out.
- A capture taken during an intro animation.
