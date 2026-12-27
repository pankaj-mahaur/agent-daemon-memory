---
name: browser-probe-snippets
description: "Use when you need JavaScript to paste in the devtools console: page scrolls sideways, images broken, button does nothing, blank canvas, page weight or tab order. Each probe has a control."
---
# Browser probe snippets

Read when: you need one fact from a rendered page (overflow, images, motion, canvas, weight, focus, a dead click) without a full QA run.

Paste a probe into the console, or pass the same expression to your automation tool's evaluate call. A probe that reports nothing has proved nothing until you have seen it report a planted fault: run the control once, on your own copy of the page, then reload.

For text over images or gradients no probe of declared colours works: hide the text, capture the pixels behind it and judge the worst case with a rendered-contrast method.

## Sideways scroll

```js
(() => {
  const width = document.documentElement.clientWidth;
  const inScroller = node => {
    let box = node.parentElement;
    while (box && box.tagName !== 'BODY') {
      if (getComputedStyle(box).overflowX !== 'visible') return true;
      box = box.parentElement;
    }
    return false;
  };
  const out = [...document.querySelectorAll('body *')].flatMap(el => {
    const r = el.getBoundingClientRect();
    const excess = Math.max(r.right - width, -r.left);
    if (r.width === 0 || excess <= 1 || inScroller(el)) return [];
    return [[el.tagName, el.getAttribute('class'), Math.round(excess)].join(' | ')];
  });
  return [document.documentElement.scrollWidth - width, out.slice(0, 15)];
})()
```

- Read: pass is a first value of 0 or 1 and an empty list. The list names the culprits; ignore parts that are parked off screen on purpose.
- Control: append a `div` 2000px wide to the body; it must be listed.

## Broken images and missing alt

```js
(async () => {
  const imgs = [...document.images];
  imgs.forEach(i => { i.loading = 'eager'; });
  const end = Date.now() + 5000;
  while (imgs.some(i => !i.complete) && Date.now() < end) {
    await new Promise(done => setTimeout(done, 100));
  }
  const src = list => list.map(i => i.currentSrc || i.src);
  return [
    ['broken', src(imgs.filter(i => i.complete && i.naturalWidth === 0))],
    ['pending', src(imgs.filter(i => !i.complete))],
    ['no alt', src(imgs.filter(i => !i.hasAttribute('alt')))]
  ];
})()
```

- Read: all three lists empty is a pass. `alt=""` is valid for decoration. An SVG with no intrinsic size can show as broken; open it before reporting. Pending after 5 seconds is its own finding, not a pass.
- Control: add an image with a source that does not exist and no `alt`.

## Heading outline

```js
(() => {
  const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')];
  const levels = hs.map(h => Number(h.tagName[1]));
  const skips = hs.filter((h, i) => i > 0 && levels[i] - levels[i - 1] > 1);
  return [
    ['h1 count', levels.filter(n => n === 1).length],
    ['skips', skips.map(h => h.tagName + ' ' + h.textContent.trim().slice(0, 40))]
  ];
})()
```

- Read: zero or several `h1`, or any skip, is something to look at, not a proven defect.
- Control: add an `h5` after an `h2`.

## Layout shift

```js
(async () => {
  if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) return 'unsupported';
  const entries = [];
  const seen = new PerformanceObserver(list => entries.push(...list.getEntries()));
  seen.observe(Object.fromEntries([['type', 'layout-shift'], ['buffered', true]]));
  await new Promise(done => setTimeout(done, 1000));
  seen.disconnect();
  const own = entries.filter(e => !e.hadRecentInput);
  const top = own.sort((a, b) => b.value - a.value).slice(0, 5);
  return [
    ['total', own.reduce((sum, e) => sum + e.value, 0)],
    ['largest', top.map(e => [e.value, (e.sources || []).map(s => s.node)])]
  ];
})()
```

- Read: this is a plain sum, not the windowed CLS score, so treat above 0.1 as a reason to look. `unsupported` is not a pass.
- Control: insert a tall block above the content without clicking.

## Force reduced motion for scripts

```js
(() => {
  const real = window.matchMedia.bind(window);
  window.matchMedia = query => {
    if (!/prefers-reduced-motion/.test(query)) return real(query);
    return real(query.includes('no-preference') ? 'not all' : 'all');
  };
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
})()
```

- Read: returns `true`. It affects later script calls only, never CSS `@media` rules, and code that read the value at start needs this injected before the page's scripts. For CSS, use the emulation setting of your devtools or automation tool. Reload to undo.
- Control: run the motion feature before and after; if nothing differs, it either ignores the setting or read it earlier.

## Is the tab really running

```js
(async () => {
  let frames = 0, on = true;
  const tick = () => { frames++; if (on) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  await new Promise(done => setTimeout(done, 1000));
  on = false;
  return [document.visibilityState, frames];
})()
```

- Read: run this first. 0 or very few frames means the pane is hidden or throttled, so animations and lazy sections look frozen whatever `visibilityState` says. That is the environment, not a site bug. Use a visible or headless window.
- Control: run it in a background tab and compare.

## Are draw calls happening

```js
(async () => {
  let count = 0;
  const undo = [];
  const wrap = (type, names) => names.forEach(name => {
    const proto = window[type] && window[type].prototype;
    if (!proto) return;
    const real = proto[name];
    proto[name] = function (...args) { count++; return real.apply(this, args); };
    undo.push(() => { proto[name] = real; });
  });
  const gl = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'];
  wrap('WebGLRenderingContext', gl);
  wrap('WebGL2RenderingContext', gl);
  wrap('CanvasRenderingContext2D', ['drawImage', 'fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'putImageData']);
  await new Promise(done => setTimeout(done, 1000));
  undo.forEach(restore => restore());
  return count;
})()
```

- Read: 0 while something should be animating is a fail, once the tab check passed. Worker, `OffscreenCanvas` and WebGPU drawing is not counted, so for those 0 proves nothing.
- Control: in an idle page, draw one `fillRect` during the second.

## Canvas has pixels

```js
(() => [...document.querySelectorAll('canvas')].map(c => {
  const copy = document.createElement('canvas');
  copy.width = c.width;
  copy.height = c.height;
  if (!c.width || !c.height) return 'zero size';
  const ctx = copy.getContext('2d');
  ctx.drawImage(c, 0, 0);
  try {
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let painted = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) painted++;
    return painted / (c.width * c.height);
  } catch (e) { return e.name; }
}))()
```

- Read: one value per canvas, the share of non-transparent pixels. A WebGL canvas without `preserveDrawingBuffer` can read 0 after the frame, so confirm with draw calls or a screenshot. `SecurityError` means cross-origin content.
- Control: add an untouched canvas; it must read 0.

## Page weight

```js
(() => {
  const all = performance.getEntriesByType('resource');
  const byType = new Map();
  all.forEach(e => byType.set(e.initiatorType, (byType.get(e.initiatorType) || 0) + e.transferSize));
  const top = [...all].sort((a, b) => b.transferSize - a.transferSize).slice(0, 5);
  return [
    ['entries', all.length],
    ['bytes by type', [...byType]],
    ['largest', top.map(e => [e.transferSize, e.name])]
  ];
})()
```

- Read: reload with the cache off first. 0 bytes can mean cached, or cross-origin without `Timing-Allow-Origin`. The entry buffer is limited (often 250); at that count the totals are incomplete. The HTML itself is not in this list.
- Control: a known large file must appear in the top five.

## Focus order

```js
(() => {
  const sel = 'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable]';
  const els = [...document.querySelectorAll(sel)].filter(el =>
    (el.tabIndex >= 0 || (el.isContentEditable && !el.hasAttribute('tabindex') &&
      !el.parentElement.isContentEditable)) && !el.disabled && !el.closest('[inert]') &&
    el.checkVisibility(Object.fromEntries([['visibilityProperty', true]])));
  const rank = el => (el.tabIndex > 0 ? el.tabIndex : Infinity);
  els.sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)));
  return els.map(el => {
    const name = el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].textContent) ||
      el.textContent.trim() || el.getAttribute('title') || el.getAttribute('alt') || '';
    return el.tagName + ' ' + (name.trim().slice(0, 40) || 'NO NAME?');
  });
})()
```

- Read: the expected order, computed. The label is a rough guess, so confirm `NO NAME?` in the accessibility tree. Script-made Tab events do not move focus: walk the page with real key presses, including Shift+Tab, Enter, Space and Escape.
- Control: add an unlabelled `button`.

## What covers a control

```js
(() => {
  const target = document.querySelector('button');
  target.scrollIntoView(Object.fromEntries([['block', 'center'], ['behavior', 'instant']]));
  const r = target.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return hit && target.contains(hit) ? 'clear' : ['covered by', hit && hit.outerHTML.slice(0, 120)];
})()
```

- Read: change the selector to your control. Anything but `clear` names what takes the click. It tests the centre only.
- Control: lay a transparent fixed layer over the page.

## When you script several checks

- Wait for a condition (element, text, URL path, state) with a limit, 5 seconds by default, and name the condition in the failure. No fixed sleeps.
- Pause running animations before comparing or asserting, for example with `document.getAnimations()`; script-driven libraries need their own pause.
- Keep an interaction smoke as rows of: how a visitor reaches the section (scroll as they would), action, expected state. Assert that the state changed: a Next button must change which item is shown.
- Print every result and exit non-zero if any check fails.
- Wrapped or overridden built-ins stay until you restore them or reload.
