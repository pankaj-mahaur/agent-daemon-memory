# Deck shell

Read when: you are creating the deck file or repairing its layout.

Make the output file from the ten parts below: paste the code of each, in order, straight after the one before, with nothing added between them. A part is not a file on its own. Then replace the sample text and data. Each slide is one `section` with one heading. Sizes inside the stage are in `em` from a root that follows the stage width, so keep new content in `em` or percent, not pixels.

With no chart, leave out parts 6 and 8 together. Part 8 without the slide of part 6 stops the script, and no slide shows.

## 1. Head and theme

Opens the file and the style block, sets the theme variables and keeps the page from scrolling. It stays open: parts 2 to 4 continue the style block.

```html
<!doctype html>
<!-- Sample slides: replace the text and the chart data. -->
<html lang="en">
<head>
<meta charset="utf-8">
<title>Deck title</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root {
    --bg: #101418; --fg: #f2f4f5; --accent: #5ec8a0; --edge: #000;
    --font-head: system-ui, sans-serif; --font-body: system-ui, sans-serif;
    --pad: 3em; --gap: 1.2em; --nav: 40px;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { height: 100%; overflow: hidden; background: var(--edge); }
  body { display: grid; place-items: center; font-family: var(--font-body);
    padding-bottom: var(--nav); }
```

## 2. Stage and slides

Sizes the 16:9 stage from the window, stacks the slides in it and shows only the one marked `on`.

```css
  main {
    position: relative; overflow: hidden; container-type: size;
    width: min(100vw, calc((100vh - var(--nav)) * 16 / 9));
    width: min(100vw, calc((100dvh - var(--nav)) * 16 / 9));
    aspect-ratio: 16 / 9; background: var(--bg); color: var(--fg);
  }
  section {
    position: absolute; inset: 0; overflow: hidden; visibility: hidden;
    display: flex; flex-flow: column; justify-content: center;
    gap: var(--gap); padding: var(--pad);
    font-size: clamp(8px, 2.2cqw, 64px); line-height: 1.4;
  }
  section.on { visibility: visible; }
  section.on > * { animation: rise .35s ease-out both; }
  @keyframes rise { from { opacity: 0; transform: translateY(.6em); } }
```

## 3. Content and controls

Styles headings, lists, pictures, cards, the chart and the control bar. It reads the variables from part 1.

```css
  h1, h2 { font-family: var(--font-head); line-height: 1.15; }
  h1 { font-size: 2.8em; } h2 { font-size: 1.8em; }
  ul { padding-left: 1.2em; }
  img { max-width: 100%; max-height: 60cqh; object-fit: contain; }
  .grid { --col: minmax(min(100%, 10em), 1fr); display: grid; gap: var(--gap);
    grid-template-columns: repeat(auto-fit, var(--col)); }
  .card { border: 1px solid var(--accent); border-radius: .5em; padding: .6em .8em; line-height: 1.3; }
  .card h3 { font-size: 1em; }
  figure svg { width: 100%; max-height: 55cqh; }
  svg rect { fill: var(--accent); } svg text { fill: var(--fg); font-size: 16px; }
  figcaption { font-size: .7em; }
  nav {
    position: fixed; left: 0; right: 0; bottom: 0; height: var(--nav);
    display: flex; gap: 6px;
    align-items: center; padding: 6px; font-size: 14px; color: #fff;
    background: rgba(0, 0, 0, .55);
  }
  nav button { min-width: 32px; min-height: 28px; cursor: pointer; }
  #bar { flex: 1; display: flex; gap: 2px; }
  #bar button { flex: 1; min-width: 0; min-height: 10px; border: 0; background: #666; }
  #bar button.done { background: var(--accent); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
```

## 4. Motion and print

Turns the entry animation off on request, prints one slide to a page, then closes the style block and the head.

```html
  @media (prefers-reduced-motion: reduce) {
    section.on > * { animation: none; }
  }
  @page { size: 13.333in 7.5in; margin: 0; }
  @media print {
    html, body { height: auto; overflow: visible; display: block; padding: 0; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    main { width: 13.333in; aspect-ratio: auto; overflow: visible; container-type: inline-size; }
    section {
      position: relative; visibility: visible; height: 7.5in; break-after: page;
    }
    section:last-child { break-after: auto; }
    section > * { animation: none !important; }
    figure svg, img { max-height: 4in; }
    nav { display: none; }
  }
</style>
</head>
```

## 5. Text slides

Opens the body and the stage with three sample slides. Add, remove or reorder slides here, one `section` each. The stage stays open for the next parts.

```html
<body>
<main>
  <section>
    <h1>Deck title</h1>
    <p>One line that says what the audience gets.</p>
  </section>
  <section>
    <h2>A headline that states the point</h2>
    <ul>
      <li>First support</li>
      <li>Second support</li>
      <li>Third support</li>
      <li>What follows from them</li>
    </ul>
  </section>
  <section>
    <h2>Three options, side by side</h2>
    <div class="grid">
      <div class="card">Option one</div>
      <div class="card">Option two</div>
      <div class="card">Option three</div>
    </div>
  </section>
```

## 6. Chart slide

The frame the chart is drawn into. Part 8 fills it and needs the ids `chart` and `cd`.

```html
  <section>
    <h2>Say what the chart shows</h2>
    <figure>
      <svg id="chart" viewBox="0 0 640 260" role="img" aria-labelledby="ct cd">
        <title id="ct">Sample values by quarter</title>
        <desc id="cd"></desc>
      </svg>
      <figcaption>SAMPLE DATA, replace. Unit: tasks. Source: name it here.</figcaption>
    </figure>
  </section>
```

## 7. Controls

Closes the stage, adds the bar that the script fills and wires, and opens the script.

```html
</main>
<nav aria-label="Slides">
  <button type="button" id="prev" aria-label="Previous slide">&larr;</button>
  <div id="bar"></div>
  <span id="pos" aria-live="polite"></span>
  <button type="button" id="next" aria-label="Next slide">&rarr;</button>
</nav>
<script>
```

## 8. Chart data

Draws the bars from `data` into the chart slide and writes the same values into its description.

```js
  const data = [['Q1', 12], ['Q2', 19], ['Q3', 27], ['Q4', 31]];
  const chart = document.getElementById('chart');
  const top_ = Math.max(...data.map(d => d[1]), 1);
  const add = (tag, attrs, text) => {
    const el = document.createElementNS(chart.namespaceURI, tag);
    for (const key in attrs) el.setAttribute(key, attrs[key]);
    if (text !== undefined) el.textContent = text;
    chart.append(el);
  };
  data.forEach(([label, value], i) => {
    const w = 640 / data.length, h = 200 * value / top_, x = i * w + w / 2;
    add('rect', { x: x - w * .3, y: 230 - h, width: w * .6, height: h });
    add('text', { x, y: 222 - h, 'text-anchor': 'middle' }, value);
    add('text', { x, y: 252, 'text-anchor': 'middle' }, label);
  });
  document.getElementById('cd').textContent =
    data.map(d => d[0] + ': ' + d[1]).join(', ');

```

## 9. Show a slide

Collects the slides, moves between them and builds one progress button per slide. It defines `slides`, `show` and `now` for part 10.

```js
  const slides = [...document.querySelectorAll('main > section')];
  const bar = document.getElementById('bar');
  let now = 0;
  const show = n => {
    now = Math.min(Math.max(n, 0), slides.length - 1);
    slides.forEach((s, i) => s.classList.toggle('on', i === now));
    [...bar.children].forEach((b, i) => b.classList.toggle('done', i <= now));
    document.getElementById('pos').textContent = (now + 1) + ' of ' + slides.length;
    history.replaceState(null, '', '#' + (now + 1));
  };
  slides.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', 'Go to slide ' + (i + 1));
    b.onclick = () => show(i);
    bar.append(b);
  });
  document.getElementById('prev').onclick = () => show(now - 1);
  document.getElementById('next').onclick = () => show(now + 1);
```

## 10. Keys, swipes and address

Connects keys, swipes and the address fragment to `show`, opens the first slide and closes the file.

```js
  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key === ' ' && e.target.closest('a, button')) return;
    const step = { ArrowRight: 1, PageDown: 1, ' ': 1, ArrowLeft: -1, PageUp: -1 }[e.key];
    if (step) show(now + step);
    else if (e.key === 'Home') show(0);
    else if (e.key === 'End') show(slides.length - 1);
    else return;
    e.preventDefault();
  });
  let startX = null;
  addEventListener('touchstart', e => { startX = e.touches[0].clientX; }, { passive: true });
  addEventListener('touchend', e => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 50) show(now + (dx < 0 ? 1 : -1));
    startX = null;
  });
  addEventListener('hashchange', () => show((parseInt(location.hash.slice(1), 10) || 1) - 1));
  show((parseInt(location.hash.slice(1), 10) || 1) - 1);
</script>
</body>
</html>
```
