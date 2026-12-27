---
name: responsive-images
description: "Use when images make a page jump, the largest paint is slow, opening a view stutters, or you need the right sizes and srcset for a card or grid. Each rule has a check."
---
# Responsive image rules

## Count pixels, not only bytes

A decoded image takes about width x height x 4 bytes, however small the file is. A photo of twelve million pixels shown in a small card still costs close to fifty megabytes decoded, and its first show can stall. Make display copies about twice the shown width, keep the originals, and get agreement before re-encoding supplied files.

Check: list the image folder with pixel dimensions and flag anything far above twice its largest shown width. For an image on the page, take the pixel width of the file it loaded: `naturalWidth` is density-corrected when `w` descriptors are used, so it does not give that number.

## srcset and sizes

Offer several widths in `srcset` with `w` descriptors, and set `sizes` to the real width of the box at each breakpoint. The browser applies screen density itself, so do not double `sizes` when `srcset` uses `w` descriptors. Without `sizes` it assumes the full viewport width.

Example with invented numbers: a card is full width below 600 px, half width below 1024 px, then 320 px.

```text
sizes: (max-width: 599px) 100vw, (max-width: 1023px) 50vw, 320px
srcset widths: 320w, 640w, 960w, 1280w
```

The first matching entry wins, so order them narrow to wide. If an image component emits a single file from one width value, with no density variants, give it twice the box width there and write down why.

Check: at several widths, read `currentSrc`, get that file's real pixel width (open the URL alone, or read its `w` descriptor) and compare with box width x `devicePixelRatio`. After a resize, hard reload with the cache disabled, or a larger cached file stays selected. A `sizes` copied from another layout is the usual fault.

## Format and art direction

- Photos: AVIF, then WebP, with a fallback through `picture` or server negotiation. Flat art: vector.
- Different crops per width: `picture` with `media` sources.
- A CSS background image takes no `srcset` and the preload scanner does not see it. `image-set()` covers density, not box width.

Check: in the network panel, read the response type of each photo and, for background images, which file was requested at 1x and 2x. At narrow and wide widths, `currentSrc` of a `picture` image shows the intended crop.

## Loading order

- Below the fold: `loading="lazy"`. Never on the largest-paint image.
- The largest-paint image: `fetchpriority="high"` or the framework's equivalent, on one or two images at most. Priority on many cancels itself.
- Put it in the initial HTML, not added by script or only referenced from CSS.
- Do not load images that are fully covered or never shown.

Check: the performance panel names the largest-paint element and shows when its request starts. That image has no `loading="lazy"`, its URL is in the page source, and no more than two images carry high priority. Load the page without scrolling: the network panel should list no request for images far below the fold, or for covered and never-shown ones.

## Layout shift

Give every image and placeholder `width` and `height` attributes or a CSS `aspect-ratio`. When CSS sets a fluid width, also set `height: auto`, so the attributes give the ratio and not a fixed height. A framework image component in fill mode also needs a parent with a size. Its option names change between versions, so check the installed one.

Check: the performance panel marks layout shifts; none should come from an image.

## Done

On a 2x screen the chosen file's real pixel width (not `naturalWidth`) is near twice the box width, images cause no shift, and the largest-paint image is prioritised.
