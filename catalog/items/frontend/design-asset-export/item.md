---
name: design-asset-export
description: "Use when exporting icons, photos, illustrations or backgrounds from a design for a web page, choosing vector or raster and a format, or when an exported crop, colour or edge looks wrong."
---
# Design asset export decisions

Record one decision per asset, then judge the file that landed on disk, not the preview in the design tool.

## The asset table

List every visual asset per section, including backgrounds and image fills that a structure read can show as empty frames. One row each:

| Column | Note |
|---|---|
| name, what it is | |
| vector or raster | |
| transparency | yes or no |
| frame clips the fill | if yes, export the frame as drawn |
| format, scale, colour profile | |
| displayed width | in CSS pixels |
| alt text | or decorative (empty alt) |
| source node id or link | which node the file came from |
| file path | |
| check result | filled in after the export |

The stored bitmap behind an image fill lacks the crop, mirror and rotation of the node. Export it only when you want the original.

## Format

| Content | Format |
|---|---|
| flat shapes, logos, icons | SVG |
| vector with heavy filters, huge path counts or embedded bitmaps | raster |
| photographs | AVIF or WebP, fallback where needed; JPEG if opaque |
| photo content with transparency | WebP or AVIF with alpha, else PNG |
| screenshots and flat art with hard edges | PNG or lossless WebP |

Do not default everything to PNG.

## Scale and colour

- Raster: at least twice the displayed CSS width, when the source has the pixels. Upscaling adds bytes, not detail.
- A screenshot from a design connector can be capped at one times. Use a real export for higher scales.
- Export sRGB unless the whole pipeline keeps a wide-gamut profile. A wide-gamut file stripped of its profile looks wrong.
- Film grain and noise compress badly: lossy encoding smears or bands them. Compare at full zoom, or apply the grain in CSS.
- Get agreement before re-encoding original files someone supplied.

## Check the file on disk

1. Byte size above zero. Asset links expire, so download in the same session as the read. If the body is empty, retry with a browser-like user agent or use the design tool's own export.
2. Pixel dimensions and format match the row.
3. Corner pixels are transparent or opaque as the row says.
4. Read the node id from the design again, then compare the file with its place in a render of the whole section, by overlay or pixel diff, and write the result in the row. A mistyped node id can deliver a wrong crop that looks fine on its own, and matches a new render of that same id.
5. For sprites or a set of states, diff the files pairwise. Two identical files mean one cut is wrong; differences outside the expected area mean misalignment.

## On the page

- Look for hairline seams or one-pixel fringes against the page background: rounding, antialiased edges, or a background colour baked into the file.
- An export can include pixels from a neighbouring or underlying layer. Check edges and corners, hide what does not belong, and export again.
- Crop editor or capture chrome (scrollbars, app bars) out of screenshot-derived assets.

Done when every row has a decision and a recorded check. If an asset is missing or two frames disagree, ask which is right.
