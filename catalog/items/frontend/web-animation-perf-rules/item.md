---
name: web-animation-perf-rules
description: "Use when a canvas, WebGL, three.js, SVG or scroll animation is heavy: fan spinning, frames lost, work running off screen. Thirteen coding rules for particles, layers, textures and frame loops."
---
# Web animation cost rules

Where animation frame time usually goes, and the cheaper shape for each case. Apply a rule after a measurement points at it. Measure a production build on a real GPU, and check that the look did not change.

Read when: `references/three-and-webgl.md` - the page uses three.js, react-three-fiber or raw WebGL.

## Per-frame work

**1. Many moving parts go on one canvas.** A hundred SVG or DOM nodes moved every frame cost style, layout and paint each time. Draw pre-rendered sprites with `drawImage` on a single 2D canvas.
Check: a Performance recording shows Recalculate Style, Layout and Paint inside each pointer or scroll frame.

**2. No layout reads in frame code.** `getBoundingClientRect`, `offsetTop`, `clientHeight`, `scrollY`, `innerHeight` and similar can force layout at once if something wrote styles earlier. Read on load, resize and `ResizeObserver`; per frame use the cached numbers. Take the scroll position once, at the start of the frame before any write, from the scroll handler or the smooth-scroll library's own value. Read before you write, move with `transform`, and skip the write when nothing changed.
Check: the recording flags forced reflow; the bottom-up view names the caller.

**3. Animate cheap properties.** `transform` and `opacity` can usually be composited without new layout or paint. `width`, `height`, `top`, `left`, `margin` and `padding` force layout on each frame; colours, backgrounds and shadows force a repaint.
Check: the recording shows Layout or Paint on frames where only the animation runs.

**4. No framework re-render per frame.** Keep frame values out of component state. Memoise heavy children and pass callbacks that keep their identity, or one counter redraws the whole stage.
Check: the framework profiler shows which components render while you only scroll.

## Canvas and GPU

**5. Size a canvas to the screen, not the section.** A canvas as tall as a long section is cleared and composited in full every frame. Make it one viewport plus a margin, move it, and draw only the visible slice.
Check: log `canvas.width * canvas.height` for every canvas.

**6. Few WebGL contexts, kept alive.** Creating one blocks the main thread, and browsers drop the oldest when there are too many. Probe support once, hide a built canvas rather than destroying it.
Check: count `getContext` calls during a scroll from top to bottom.

**7. Warm shaders and textures before they show.** A program's first compile can stall a frame for a long time. Compile and upload while nothing is moving.
Check: the long frame appears only the first time a thing is drawn.

**8. Draw into the canvas that already redraws.** A second full-screen canvas for one small object doubles the clearing and compositing. Render the object as part of the existing layer, and redraw its offscreen buffer only when its pose changes.
Check: hide the second canvas and compare slow-frame counts.

## Work nobody sees

**9. Stop layers that are covered or off screen.** Opaque content on top does not stop your loop. Pause it and release textures that will not return.
Check: hide the canvas with CSS; if the picture looks the same, it should not be drawing.

**10. Draw nothing when nothing changes.** A still scene keeps its last frame. Redraw on input, on live effects, and after any resize: resizing a canvas clears it.
Check: the frame rate and GPU use of an untouched page.

**11. Clip the layer instead of covering it.** Painting opaque bands over a canvas to hide parts breaks once something else must show behind. Set `clip-path: inset()` from the scroll handler, using a box measured on resize, only when the value changes.
Check: paint flashing and frame times before and after; clipping is not free everywhere.

## Loading and rasterising

**12. Size images by pixels, not bytes.** A small JPEG file of 12 megapixels still decodes to about 48 MB. Serve copies near twice the displayed size and keep originals.
Check: compare `naturalWidth` with `clientWidth * devicePixelRatio`.

**13. Avoid costly first paints and mid-scroll startups.** SVG `feTurbulence` or displacement filters can stall a frame with no script in it; use a static image. Starting a media player or preloading video on approach can do the same: do it in idle time after load (`requestIdleCallback`, with a `setTimeout` fallback where missing).
Check: on a long frame with no script, hide suspects one at a time with injected CSS until it goes.

## Traps

- Fixing speed by lowering quality or removing motion changes the design. That needs approval.
- Headless browsers may render WebGL in software, so their frame times mislead.
