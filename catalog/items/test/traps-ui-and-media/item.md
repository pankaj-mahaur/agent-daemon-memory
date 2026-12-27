---
name: "traps-ui-and-media"
description: "Use when a screen, page or video passed a look, a screenshot or an upload and you are about to report it works. Six ways that check lies, each with a measurement that does not."
---

# UI and media verification traps

A screenshot proves what one window drew once. Each trap below has a number or a value you can read instead.

## Screen

### 1. The focus ring is gone and nothing looks wrong

An older stylesheet with a more specific selector, often a blanket `outline: none !important`, beats the new focus style. A resting screenshot cannot show it.

- Press Tab with real key events. Calling focus from a script may not trigger keyboard-only styles.
- Wait for transitions to end, then read the computed outline and box shadow of the focused element. Assert the values.
- If they are wrong, open the style inspector and find the rule that won.

### 2. The phone screenshot is a cropped desktop

Some headless or desktop windows will not go as narrow as you ask. You get the wide layout, cut off, and report a mobile bug that does not exist, or miss a real one.

- Use the tool's device emulation, or load the page in an iframe of that width.
- Test the tool first: load a known-good page that has a viewport meta tag and read `window.innerWidth`. If it is not the width you asked for, the tool is clamping and the run is invalid.
- On the real page read `window.innerWidth`, and the document element's `clientWidth` and `scrollWidth`. A scroll width above the client width is overflow.
- Under mobile emulation, `innerWidth` can grow past the requested width when content overflows, and a client width near 980 means the viewport meta tag is missing. Both are page bugs: keep the run and report them.

### 3. The first errors happen before you listen

Errors thrown during load are lost when console and page-error handlers are attached after navigation.

- Attach them, then navigate. Include failed network requests.
- Prove it once on a test page that throws on load. Zero errors from a deaf listener reads the same as a clean page.

## Look and speed

### 4. Contrast judged by eye, or against the wrong colour

The declared background colour is not what sits behind the text when there is an image, gradient or overlay.

- Hide the text, capture the area behind it, and compute the ratio against the worst pixel there, not the average.
- WCAG 2.2 AA asks 4.5:1, or 3:1 for large text (24px and up, or about 18.7px and up when bold).

### 5. Moving the hero image into CSS slows the page

The browser's early scan reads the HTML and does not find an image named only in a stylesheet, so the download starts late. The page looks identical.

- Ask the browser which element was the largest contentful paint; do not assume it is the hero.
- If it is that image, keep it as an `img` in the HTML with `fetchpriority="high"`, or preload it. Do not lazy-load it.
- Compare the timing before and after, with the cache off and the same throttling.

## Video

### 6. It uploaded, so it plays

An upload accepts a file whose picture stops before the sound does, or whose timestamps jump.

```text
ffprobe -v error -show_entries stream=codec_type,duration -of compact out.mp4
ffprobe -v error -select_streams v:0 -show_entries packet=dts_time -of csv=p=0 out.mp4
ffmpeg -v error -i out.mp4 -f null -
```

- Video and audio durations should agree to within a few frames. Some containers report no stream duration; then decode each stream and compare the last times.
- The decode timestamps in the second output must only go up.
- The third command should print nothing.
- Then play it on the target player beside a file known to play there.

## Before you report

Name the width, the browser and the values you read. A check you only looked at is "seen once", not "verified".
