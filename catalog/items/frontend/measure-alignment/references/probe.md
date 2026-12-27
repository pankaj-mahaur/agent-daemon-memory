# Edge probe snippet

Read when: you are about to run the probe.

It only reads the page. One row is one block of text; links and bold inside a line count with their block. Change `'main'` to one section's selector to cut noise.

```js
(() => {
  const same = 2, near = 12;
  const root = document.querySelector('main') || document.body, groups = new Map();
  for (const el of root.querySelectorAll('*')) {
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    for (const node of el.childNodes) {
      const text = node.nodeType === 3 ? node.textContent.trim() : '';
      if (!text) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      const box = range.getBoundingClientRect(); if (box.width <= 1 || box.height <= 1) continue;
      let owner = el; while (owner !== root && getComputedStyle(owner).display === 'inline') owner = owner.parentElement;
      const r = groups.get(owner) || { left: box.left, right: box.right, text: text.slice(0, 30) };
      r.left = Math.min(r.left, box.left); r.right = Math.max(r.right, box.right); groups.set(owner, r);
    }
  }
  for (const side of ['left', 'right']) {
    const axes = [], gap = i => i ? axes[i].x - axes[i - 1].x : Infinity;
    for (const r of [...groups.values()].sort((a, b) => a[side] - b[side])) {
      const last = axes[axes.length - 1];
      if (last && r[side] - last.x <= same) last.count++; else axes.push({ x: r[side], count: 1, example: r.text });
    }
    axes.forEach((a, i) => a.nearMiss = gap(i) <= near ? Math.round(gap(i) * 10) / 10 : '');
    console.log(side + ' edges, viewport ' + document.documentElement.clientWidth); console.table(axes);
  }
})();
```
