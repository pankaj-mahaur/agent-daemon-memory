---
name: variable-font-audit
description: "Use when adding or swapping a variable font, or headings look narrow, text thin or bold fake: read its axes, declare ranges, pin what is needed and verify in the browser."
---
# Variable font audit

Read when: you add or swap a variable font file, or its text renders thin, narrow or falsely bold with no error.

## Read the file first

The name does not tell you the axes, and the default instance may be an extreme such as very thin or very condensed.

```text
ttx -t fvar -t name -o - path/to/font.ttf
```

Or list the axes with fontTools (install `fonttools`, plus `brotli` for WOFF2). Read it, then run it yourself:

```python
import sys
from fontTools.ttLib import TTFont

font = TTFont(sys.argv[1])
if "fvar" not in font:
    sys.exit("static font: no fvar table")
for a in font["fvar"].axes:
    print(a.axisTag, a.minValue, a.defaultValue, a.maxValue)
```

Registered axes are lower case (`wght`, `wdth`, `slnt`, `ital`, `opsz`); custom ones are upper case. Flag each axis whose default sits at or near an end of its range.

## Checklist

1. In `@font-face`, declare `font-weight` as a range matching `wght`, and `font-stretch` as a percentage range matching `wdth`. Do not rely on what an omitted descriptor means.
2. State `font-weight` on the text. Set `font-stretch` if the wanted width is not normal.
3. Use `font-variation-settings` mainly for custom axes. It overrides the matching high-level property, so a `"wght"` there makes `font-weight` and bold do nothing.
4. It is one property: a later rule replaces the whole list. Repeat every axis you need.
5. Leave optical size automatic unless there is a reason to fix it.
6. Outside CSS (image renderers, canvas, design tools, PDF output), the file default may apply. Set axes explicitly and look.
7. A framework loader for local files needs the same ranges. In `next/font/local`, give `weight` as `'100 900'` style text and add width through `declarations`.
8. A hosted or subsetting service may drop axes or hinting and change text width. Compare rendered widths if text reflows.

## Verify in the browser

- The network panel shows the file loaded, not a fallback.
- Computed weight, stretch and variation settings match what you wrote.
- A specimen at several weights and widths changes each time.
- No faked bold or slant; check on Windows as well.

Remove the static weight files the variable file replaces only after these checks pass and a search finds no references to them.

## Symptom, cause, fix

| Symptom | Cause | Fix |
|---|---|---|
| Bold looks smeared | one weight declared, bold synthesized | declare the weight range |
| Width setting does nothing | declared range or `wdth` axis missing | check the axes, declare the range |
| Text very thin or narrow | extreme default instance in play | set weight and width explicitly |
| Bold has no effect | `wght` fixed in variation settings | remove it, use `font-weight` |
| Custom axis resets | a later list left it out | repeat all axes |
