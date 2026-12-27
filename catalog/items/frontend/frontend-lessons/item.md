---
name: frontend-lessons
description: "Use when about to build a web or landing page, to recall what usually goes wrong: empty-looking design frames, wrong image exports, jank, noisy speed tests, unreadable text on photos."
---
# Frontend lessons

Past corrections from web UI work. Bring them in as proposed entries: show the rows, keep those that fit this stack, and leave accepting them to the user. A row for another stack stays out.

## Lessons

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| Design tool: a frame was listed through metadata only | It read as empty and was built empty | The listing showed child layers, not an image fill | Looked at a screenshot of the frame too | The frame truly has no fill |
| Design tool: the raw image was downloaded | Wrong crop, or mirrored | The source file is not what the layer draws | Exported the layer, then compared it | The layer has no crop or transform |
| Design tool: a handed-over layer id was trusted | Wrong or outdated section built | Content was replaced behind the id, or it belonged to another screen | Re-read name, parent and screenshot before each section | The file is version pinned |
| A shared image or component was edited | Other pages changed | Nobody searched for its users | Listed every user first and checked each | One user only |
| Layout matched at the artboard width | It broke between breakpoints | No frame was drawn for those widths | Looked at a width between each pair | The layout has one fixed width |
| One timing run showed a slowdown | Time was spent chasing noise | Run-to-run spread exceeded the difference | Ran before and after in one sitting, several times; compared slow-frame totals | The gap is far beyond the spread |
| Hundreds of vector nodes moved separately (web) | Frames dropped across the page | Each node cost its own style and paint work | Drew them on one canvas | A handful of nodes |
| A canvas was as tall as its section (web) | Idle page still dropped frames | Huge surface redrawn every frame | Sized it to about one screen; drew nothing while nothing changed | The section is under one screen |
| Positions were read inside the frame loop (web) | Jank while scrolling | Reads after writes forced layout | Read on resize, on load and when a size observer reported a change; used cached values per frame | A one-off measurement |
| Small files held very large pictures (web) | Page stalled on open | Decode cost follows pixels, not bytes | Served copies about twice the shown size; kept originals | Zoomable originals are the feature |
| First use of a WebGL effect stuttered | A visible hitch mid-scroll | Shaders compiled on demand | Compiled ahead of time and kept one context | No shader work |
| A layer stayed hidden behind another | Cost without anything to see | Its loop never stopped | Paused covered and off-screen layers | It must keep time, such as audio |
| GSAP autoAlpha hid an intro element | Keyboard could not reach its controls | At zero it also sets visibility hidden | Animated opacity alone where focus matters | It should be unreachable while hidden |
| A browser check ran after a failed build | It passed against old output | The build exit code was not read | Read the exit code before opening the browser | No build step |
| Text over a photo passed the scanner | It was hard to read | The scanner skipped text over images | Measured each text run against the pixels behind it, again after every background change | Flat, declared background |
| A print layout was judged on screen | Missing text on paper | Print rules differ | Saved a PDF and searched its text | Nothing is printed |
