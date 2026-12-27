---
name: thumbnail-pack
description: "Use when a video, reel or post needs a thumbnail or cover options to test, or one must be clear at a glance on a phone. Renders exact text locally and measures contrast on real pixels."
argument-hint: "[video, title or existing image]"
---
# Thumbnail pack

Three clearly different covers that stay readable at the size of a phone grid tile. Text is drawn locally, never by an image model.

## When to use

- A finished video, reel or post needs a cover.
- You want cover variants to test against each other, differing in hook or layout.
- An existing cover needs a legibility check.

## Not for

- Writing a prompt for a banner or other generated image.
- Writing the title or description.
- Designing the channel's palette and fonts.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | brief |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Collect the title, the video or main footage, any exact wording the user wants, and a theme file if the project has one (see <<item:thumbnail-theme>>). Look for earlier thumbnails so you continue their version numbers.
2. Check the platform's current canvas, file weight and account rules. A common video cover is 1280x720.
3. Write three hooks of 2 to 5 words. Say what changed or what the viewer gets, not that it is great. Extra context goes in one small chip, never in the hook. The variants differ in hook or layout, not only colour. Show the plan and wait.
4. Make the base image. This workflow never generates a person: a face comes from the user's own photo or a frame they may use. A generator may make only background or concept art, with no text in it. For that prompt use <<item:image-prompt-director>>.
5. Compose text locally with an image library, HTML or canvas. Shrink the font until the measured width fits. A missing font must stop the run, not fall back silently.
6. Lay out: expressive face on one side, short hook on the other, proof graphics only in the background. On a 1280 px canvas keep text at least 34 to 56 px inside the edges, and scale that for other sizes. Nothing (text, arrow, ring, card, line) covers the face or body unless the user asks for it. Stay clear of corners where the player draws badges.
7. Use the accent colour as a highlight (bar, underline, chip), never a flood.
8. Measure contrast on the composed pixels behind each text box, taking the worst spot: the lightest area under light text, the darkest under dark text. Aim for 4.5 to 1, and never below 3 to 1 for very large text. If it fails, add a panel or local shade, move the text or change the ink, then measure again.
9. Save as new versions (v1, v2, v3). Never overwrite one.
10. Open each file and view it shrunk to phone-tile size. Check spelling, edges, the face, cramped chips. If proportions are off, shrink and pull in chips first. If the face is busy, take everything off the person.
11. Hand over the files, the hook in each and the measured ratios. The user uploads.

| File | Read when: |
|---|---|
| references/composer-snippet.md | you compose text over an image with Python |

## Stops

- No usable face source and the layout needs one: offer a layout without a person.
- The user has not said they may use a photo: ask before using it.
- An upload is refused with a permission error (403): say so and give the file path for manual upload on the platform's studio page. The account may need verification.

## Done means

- Three distinct variants are saved under new version numbers.
- Every text box has a measured worst-case ratio that passes.
- All are readable when shrunk.
- Lessons about wording or layout are offered at wrap-up.

## Failure modes

- An image model draws the headline and misspells it.
- Legibility judged only at full size.
- Contrast computed from the theme colour instead of the pixels behind the text.
- Several chips, tiny proof screenshots, or a screenshot crowding the face.
- The version the user liked gets overwritten.
