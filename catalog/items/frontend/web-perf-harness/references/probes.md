# Probes

Read when: you are writing the harness.

Save the harness as one ES module, such as `harness.mjs`, so that `import` and top-level `await` both work.

## Renderer and frame stats

```js
const renderer = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl');
  const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
});

async function scrollSection(page, pixels, step = 100) {
  await page.evaluate(() => {
    window.__frames = []; let last = performance.now();
    const tick = t => { window.__frames.push(t - last); last = t; window.__raf = requestAnimationFrame(tick); };
    window.__raf = requestAnimationFrame(tick);
  });
  for (let y = 0; y < pixels; y += step) {
    await page.mouse.wheel(0, step);
    await page.waitForTimeout(16);
  }
  return page.evaluate(() => {
    cancelAnimationFrame(window.__raf);
    const f = window.__frames.slice(1).sort((a, b) => a - b);
    return { frames: f.length, p95: f[Math.floor(f.length * 0.95)], slow: f.filter(x => x > 25).length / f.length };
  });
}
```

Move the mouse over the scrolling area first. A wheel event goes to whatever is under the pointer.

## Paired run

A and B are two local builds; set `URL_A` and `URL_B` to the addresses they are served at. Record third-party responses once, by adding `update: true` to the replay options and closing the context. The file may hold cookies, so keep it local.

```js
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const config = {
  urls: { A: process.env.URL_A, B: process.env.URL_B },
  sections: ['#hero', '#gallery'],
  viewport: { width: 1440, height: 900 }, scale: 1, cpu: 4, rounds: 5, pixels: 2000,
};

async function open(browser, url, selector) {
  const context = await browser.newContext({ viewport: config.viewport, deviceScaleFactor: config.scale });
  await context.routeFromHAR('third-party.har', { url: /^(?!http:\/\/localhost)/, notFound: 'abort' });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: config.cpu });
  await page.goto(url);
  await page.locator(selector).evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
  await page.waitForTimeout(500);
  return { context, page };
}
```

Then alternate the two sides and take medians:

```js
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const browser = await chromium.launch({ headless: false });
for (const selector of config.sections) {
  const runs = { A: [], B: [] };
  for (let i = 0; i < config.rounds; i++) {
    for (const side of i % 2 ? ['B', 'A'] : ['A', 'B']) {
      const { context, page } = await open(browser, config.urls[side], selector);
      const box = await page.locator(selector).boundingBox();
      await page.mouse.move(box.x + box.width / 2, Math.min(box.y + box.height / 2, config.viewport.height - 10));
      runs[side].push(await scrollSection(page, config.pixels));
      await context.close();
    }
  }
  for (const [side, list] of Object.entries(runs)) {
    const p95 = list.map(r => r.p95);
    console.log(selector, side, { p95: median(p95), min: Math.min(...p95), max: Math.max(...p95),
      slow: median(list.map(r => r.slow)) });
  }
}
await browser.close();
```

## Long animation frames

A long animation frame is one delayed past 50 ms. Feature-detect, and add this before the page loads.

```js
await page.addInitScript(() => {
  if (!PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) return;
  window.__loaf = [];
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) window.__loaf.push({
      duration: e.duration, blocking: e.blockingDuration,
      scripts: e.scripts.map(s => ({ url: s.sourceURL, fn: s.sourceFunctionName, invoker: s.invoker,
        at: s.sourceCharPosition, forcedLayout: s.forcedStyleAndLayoutDuration }))
    });
  }).observe({ type: 'long-animation-frame', buffered: true });
});
```

The function name is the entry point, not the slow function below it. Cross-origin frames and workers are not attributed.

## CPU profile

```js
const cdp = await page.context().newCDPSession(page);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.start');
await scrollSection(page, 2000);
const { profile } = await cdp.send('Profiler.stop');
writeFileSync('scroll.cpuprofile', JSON.stringify(profile));
```

Open the file in the browser's performance tools. Build with source maps, kept on the local copy, or the names are minified.

## Slow WebGL calls

Time only the calls that usually stall, so the probe stays cheap.

```js
await page.addInitScript(() => {
  const suspects = ['linkProgram', 'getProgramParameter', 'texImage2D', 'bufferData', 'readPixels', 'getError'];
  window.__stalls = [];
  const time = (proto, key) => {
    const original = proto[key];
    proto[key] = new Proxy(original, {
      apply(fn, context, list) {
        const before = performance.now();
        try {
          return Reflect.apply(fn, context, list);
        } finally {
          const spent = performance.now() - before;
          if (spent >= 15) window.__stalls.push({ key, spent, at: before });
        }
      }
    });
  };
  [window.WebGLRenderingContext, window.WebGL2RenderingContext]
    .filter(Boolean)
    .forEach(type => suspects.forEach(key => time(type.prototype, key)));
});
```

Read `window.__stalls` after the scroll run. Do not time frames with the probe on. A cheap call can stall because it waits for earlier GPU work.

## Visual check

Needs `pngjs` and `pixelmatch`. It reuses `config`, `open` and `writeFileSync`; put the imports at the top of the file and the loop before `browser.close()`. Each image is A, B and the difference, side by side.

```js
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

for (const [index, selector] of config.sections.entries()) {
  const images = [];
  for (const side of ['A', 'B']) {
    const { context, page } = await open(browser, config.urls[side], selector);
    images.push(PNG.sync.read(await page.screenshot({ animations: 'disabled' })));
    await context.close();
  }
  const { width, height } = images[0];
  const diff = new PNG({ width, height });
  const changed = pixelmatch(images[0].data, images[1].data, diff.data, width, height, { threshold: 0.1 });
  if (!changed) continue;
  const wide = new PNG({ width: width * 3, height });
  [...images, diff].forEach((image, i) => PNG.bitblt(image, wide, 0, 0, width, height, width * i, 0));
  writeFileSync('diff-' + index + '.png', PNG.sync.write(wide));
  console.log(selector, changed, 'pixels differ');
}
```

`animations: 'disabled'` covers CSS and Web Animations only. Pause script-driven motion on both copies, or it shows as a difference.
