---
name: contrast-ground-sampler
description: "Use when text sits on a photo, gradient, tint, video frame or scrim and you need a real contrast number: hide the glyphs, sample the ground per line, and get PASS or FAIL."
---
# Contrast on the real ground

Read when: text sits on a photo, gradient, tint, pattern, video frame or scrim, or a background under text has just changed.

The declared colour says nothing there, and automated scanners often skip such text. Measure the painted pixels, per rendered line of text, at each width you care about.

## The trap

Do not take percentiles from a screenshot that still shows the text. The worst pixels are then the glyphs and their blurred edges, so the ratio comes out far too low. On a test page, white text on a near-black gradient read 1.00:1 with the text in the shot and 18.88:1 with it hidden.

## Procedure

1. Open the page in a real browser at a desktop and a phone width. Wait for fonts and images, freeze animation, choose the video frame.
2. Read text colour, size and weight from computed style, not from memory. Threshold: 4.5, or 3 for large text (from 24 px, or about 18.66 px bold). For SVG text read computed `fill` instead of `color`, and multiply its alpha by `fill-opacity` as well as by `opacity`. Computed colour leaves out CSS `opacity`: multiply the colour's alpha by the `opacity` of the element and of every ancestor, and use the result as the fourth number. Skipping this can pass faded text. The figure is approximate when a faded element also paints the background. Blend modes and filters are not covered.
3. Run the hiding function below with your selector. It returns one box per line in device pixels, then makes those glyphs transparent. Text shadow stays, because it is part of what is seen; say so in the report.
4. Scroll to 0,0 before step 3, then take a full-page screenshot: boxes are measured from the top left of the page, so a viewport shot of a scrolled page samples the wrong pixels. Sticky and fixed text is measured at this position too. Check that the image width equals the page width times the device pixel ratio. Look at the shot: no glyph of the measured text may remain. If one does, do not measure it; canvas text, text inside images and colour emoji are not covered.
5. Run the script: image, colour as r,g,b or r,g,b,a, threshold, flat or photo, then the boxes.
6. Report each text size with its numbers, the widths measured and the widths not measured. The smallest text usually decides.

## Hiding function

Call it through your browser tool's evaluate step. It changes only the loaded page; reload to undo.

```js
(sel) => {
  const boxes = [];
  const dpr = window.devicePixelRatio;
  for (const el of document.querySelectorAll(sel)) {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (!node.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects())
        boxes.push([r.x + scrollX, r.y + scrollY, r.width, r.height]
          .map((n) => Math.round(n * dpr)).join(','));
    }
  }
  const style = document.createElement('style');
  const hidden = '{color:transparent!important;-webkit-text-fill-color:transparent!important;transition:none!important}';
  const list = sel.split(',').map((s) => s.trim());
  style.textContent = list.map((s) => s + ',' + s + ' *').join(',') + hidden
    + list.map((s) => s + ':is(text,tspan),' + s + ' :is(text,tspan)').join(',')
    + '{fill:transparent!important;stroke:transparent!important}';
  document.head.append(style);
  return boxes;
}
```

## Measuring script

Read-only; needs Python with Pillow. Save both blocks, in order, as one file.

```python
import sys
from PIL import Image
def lum(c):
    v = [x / 255 for x in c]
    v = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v]
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
def ratio(text, ground, alpha):
    seen = [alpha * t + (1 - alpha) * g for t, g in zip(text, ground)]
    a, b = sorted((lum(seen), lum(ground)), reverse=True)
    return (a + 0.05) / (b + 0.05)
def flat(px, x, y):
    near = [px[x + i, y + j] for i in (-1, 0, 1) for j in (-1, 0, 1)]
    return all(max(c) - min(c) <= 6 for c in zip(*near))
```

```python
img_path, colour, need, mode, *boxes = sys.argv[1:]
img = Image.open(img_path).convert('RGB')
px, need = img.load(), float(need)
r, g, b, alpha = (float(n) for n in (colour + ',1').split(',')[:4])
for box in boxes:
    x0, y0, w, h = (int(n) for n in box.split(','))
    pts = [(x, y) for x in range(max(x0, 1), min(x0 + w, img.width - 1))
           for y in range(max(y0, 1), min(y0 + h, img.height - 1))]
    got = sorted(ratio((r, g, b), px[p], alpha) for p in pts if mode == 'photo' or flat(px, *p))
    if not got:
        print(box, 'NOT MEASURED: no usable pixels')
        continue
    under = sum(v < need for v in got) / len(got)
    ok = under <= 0.05 if mode == 'photo' else got[0] >= need
    nums = (got[0], got[len(got) // 100], got[len(got) // 2], under * 100, len(got), len(pts))
    print(box, 'PASS' if ok else 'FAIL', 'min %.2f p1 %.2f median %.2f under %.1f%% used %d of %d' % nums)
```

Run it like this:

```text
python3 ground.py bg.png 255,255,255 4.5 photo 40,40,245,36
```

## Reading the result

| Ground | Verdict rule |
|---|---|
| flat or gradient (`flat`) | edge pixels are dropped, then the worst remaining pixel must meet the threshold |
| photo or busy pattern (`photo`) | fail when more than 5% of the line's pixels are under the threshold |

- The 5% share and the 6-level flatness tolerance are working conventions, not WCAG. State them with the result.
- `p1` is the ratio against the hardest 1% of the ground. A very low `min` with a high `p1` is a speck.
- A few pixels used out of many means the ground is not flat: use `photo`.
- Non-text parts need 3:1. Measure an offset focus ring against what surrounds it, not against its control.

## When it fails

Price the choices before changing anything: a stronger scrim (find the lightest opacity that passes), a plate behind the text, moving the text, or a change of colour, weight or size. Give the number each would reach and let the user choose.

Then measure again. Any change to the background voids earlier passes, and a crop at another width puts a different part of the image behind the text.
