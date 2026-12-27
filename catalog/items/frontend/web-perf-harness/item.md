---
name: web-perf-harness
description: "Use when a web page stutters or drops frames on scroll and you need measurements. Snippets for scroll runs, frame stats, slow-frame blame, CPU profiles, slow WebGL calls and a visual check."
---
# Web performance harness

Measure the way a visitor uses the page: wheel input, not a jump to an offset. A jump is only for reaching the section under test. Code is in `references/probes.md`, for Chromium driven by Playwright.

## Set up a fair run

1. Serve a frozen local copy of a production build, with third-party responses saved and replayed too. Live content and ad scripts change between runs and swamp a small gain.
2. Fix viewport, device scale factor and CPU throttling. Write them into the report.
3. Check the renderer first. A headless browser may draw with a software GPU, so GPU-heavy sections look far worse, or a real GPU cost looks like CPU. If the renderer probe names a software rasteriser, run headed on real hardware.
4. Run A and B alternately, at least 5 times each, and compare medians (see the paired run snippet). If the spread within A is larger than the gain, you have no result.

## Find the cause, in this order

| Probe | Answers |
|---|---|
| Section frame stats | which section drops frames |
| Long animation frames | which script and entry function, and forced layout time |
| CPU profile with source maps | which function burns the time |
| Slow WebGL calls | which call blocks, such as a shader link or texture upload |
| Screenshot diff | whether the page still looks the same |

Read p95 and the share of frames over 1.5 times the frame budget, not the average. At 60 Hz the budget is 16.7 ms. A good average hides one 200 ms freeze.

## Before you claim a gain

- Change one thing per run.
- Cover each section by turning it off alone (a flag or injected CSS) on the frozen copy; the drop in slow frames is its cost.
- Run the screenshot diff. Speed bought by a missing image or a skipped animation is not a gain.
- Report the machine, the settings, the run count, both medians and what was not measured.
