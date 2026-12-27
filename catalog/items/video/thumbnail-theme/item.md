---
name: thumbnail-theme
description: "Use when video covers of one channel should share a look and a composer script or design step needs colours, fonts, margin and hook limits in one JSON file."
---
# Thumbnail theme

One JSON file that any local renderer can read. Look for an existing theme file first. JSON takes no comments, so explanations stay here.

## Fill in

- {width}: canvas width in pixels; 1280 is a common 16:9 start, check the platform's current limits
- {height}: canvas height; 720 with that width
- {background}: dark hex colour
- {panel}: hex colour for boxes behind text
- {text colour}: light hex colour
- {accent}: one hex colour, for a single highlight
- {hook font}: first choice for the hook, a family name or font file
- {backup font}: one present on your other systems
- {label font}: font for small labels
- {margin}: safe margin as a fraction of width, 0.025 to 0.045
- {max words}: hook length, from 2 to 5
- {min size}: smallest hook size in pixels before the words get cut
- {face side}: left or right; the hook takes the other
- {output folder}: where versioned covers go

Two keys are fixed in the skeleton:

- `maxChips`: a chip is a small boxed label on the cover, such as a part number or a topic tag; 1 is the most a cover carries
- `coverFace`: false means no text, box or chip may cover the face

## Skeleton

```json
{
  "canvas": [{width}, {height}],
  "palette": {
    "background": "{background}",
    "panel": "{panel}",
    "text": "{text colour}",
    "accent": "{accent}"
  },
  "fonts": {
    "hook": ["{hook font}", "{backup font}", "sans-serif"],
    "label": ["{label font}", "{backup font}", "sans-serif"]
  },
  "safeMargin": {margin},
  "hook": {"maxWords": {max words}, "minSize": {min size}},
  "maxChips": 1,
  "faceSide": "{face side}",
  "coverFace": false,
  "output": "{output folder}"
}
```

Fill test, before the theme is kept: compose one cover on a real base image. The composer starts the hook large and shrinks it to fit inside the margin; at the minimum size, shorten the words. Then view it at phone grid size: hook readable, spelling right, face clear, nothing touching an edge or sitting where the player draws its own labels. Check that the font really used is the one you named, not a silent fallback. Save each new cover under a new version name.
