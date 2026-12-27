---
name: graphics-set
description: "Use when one message needs matching banners, social posts or ad images in several sizes. Builds each size as HTML, exports exact pixels and checks legibility on the smallest."
---
# Graphics set

One concept, one copy deck, a layout per size, checked by looking at the exported files.

## When to use

- One announcement needs a header, a feed post, a story or a wide hero that look related.
- An ad set needs the same offer in several sizes.
- A cover or event graphic needs sharp text over a picture or gradient.

## Not for

- Video thumbnails and video covers: <<item:thumbnail-pack>>.
- Inventing a logo: <<item:logo-direction>>.
- Choosing an interface style in general: <<item:visual-style-catalog>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | full |
| scope | one campaign |
| roles | none |
| gate | concept |
| isolation | none |

1. Ask in one message for what is missing: purpose, platforms or custom sizes, headline, supporting line, call to action, logo file, brand colours and fonts, style wishes, number of directions (default 3).
2. Make a format table with one row per export: name, width, height, safe zone, where it is shown, display size, file-size limit (or "none stated"). Take each size from the platform's current help page and note the date. <<item:platform-specs>> covers video and audio delivery, so use it only for those rows. Where the platform publishes no safe zone, hold words and logo well inside every edge, further in wherever a profile picture, button or device crop covers one.
3. Write the copy once: headline, one supporting line, one call to action that starts with a verb, and a legal or date line if needed. Small formats lose the supporting line first, never the call to action.
4. Propose directions that differ in idea, not in shade: large type as the subject, much empty space with one accent, full-bleed photo, grid of shapes, editorial layout. <<item:visual-style-catalog>> has more looks. Give one reason each. Before any layout work, the user confirms which one or more to build.
5. Build every confirmed direction in every size, each as its own HTML and CSS page at the exact pixel dimensions. Reflow per ratio: a 4:1 strip and a 9:16 story are different layouts, not one image scaled. Parallel agents can take one page each from the same copy and colour values.
6. A generated image is optional and supplies the background only. Ask the prompt for no text, letters or logos, pick the nearest aspect ratio and crop, and put all words and the real logo file on top in HTML. Before a billed call, state the number of images and the cost and wait for a yes. A real person's likeness needs their consent.
7. Serve the folder from a local web server and screenshot each page at its size. Wait for every font face and image to finish loading, not only a fixed delay. A device scale factor of 2 doubles the pixel size, so set 1 unless the double size is wanted.
8. Open every export and look. Confirm pixel dimensions and file size against the table. Over the limit, compress and look at the file again. View the smallest at its real display size. On photos and gradients, measure text contrast at the worst spot behind the letters: at least 4.5:1.
9. Name files as campaign folder, then style and width by height, such as `launch/minimal-1080x1080.png`. Write alt text for each.
10. Show the built directions side by side, or the sizes if only one was confirmed, with name, reason, path and size. Revise until one set is approved.

Before export, shrink each layout to the width it will really be shown at. Enlarge any words that need zooming, make anything clickable easy to hit with a thumb, cut extra type styles and keep a single next step. For print, ask the printer for resolution, colour space and bleed before building.

## Stops

- The directions are not confirmed: build nothing yet.
- Paid generation has no agreed cost.
- A likeness has no consent, or a font or photo has no licence for this use.
- A platform size cannot be confirmed: mark the row unconfirmed and ask.

## Done means

- Every row of the format table has an export at exact size that you have looked at.
- The smallest export is readable, and nothing important sits outside its safe zone.
- Each graphic has one call to action and alt text.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- The screenshot is taken before web fonts load and shows the fallback face, which looks almost right and ships.
- Contrast is checked against the brand colour while the text sits on a photo.
- Words generated inside the image come out misspelled.
