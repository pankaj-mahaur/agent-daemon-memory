# Composer snippet

Read when: you compose text over an image with Python.

Copy it, read it and run it yourself. It needs the Pillow library. Arguments: base image, font file, existing output folder, then one argument per line of text. It crops to 1280x720, shrinks each line to the width, stops if a panel would reach the bottom margin, puts a solid panel behind each line and saves the next free version. Change the colours, start position and width to match your theme and layout.

```python
import sys, pathlib
from PIL import Image, ImageDraw, ImageFont, ImageOps

base, font_file, out_dir, *lines = sys.argv[1:]
img = ImageOps.fit(Image.open(base).convert("RGB"), (1280, 720))
draw = ImageDraw.Draw(img)
x, y, max_w, n = 48, 48, 620, 1
for text in lines:
    size = 150
    while size >= 48:
        font = ImageFont.truetype(font_file, size)  # raises if the font is missing
        left, top, right, bottom = draw.textbbox((x, y), text, font=font)
        if right - left <= max_w:
            break
        size -= 4
    else:
        sys.exit("shorten the line: " + text)
    if bottom + 10 > 720 - 34: sys.exit("no room below, use fewer or smaller lines: " + text)
    draw.rectangle((left - 14, top - 10, right + 14, bottom + 10), fill="#101418")
    draw.text((x, y), text, font=font, fill="#ffffff")
    y = bottom + 34
while (out := pathlib.Path(out_dir) / f"v{n}.png").exists():
    n += 1
img.save(out)
print(out)
```

The solid panel makes contrast predictable. If you remove it, measure the real background again.
