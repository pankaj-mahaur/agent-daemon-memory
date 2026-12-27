---
name: video-design-spec
description: "Use when a video is about to be built, or its scenes look unrelated or generic. Writes down the palette, typefaces, pixel size, movement and order of shots before any scene, then checks frames."
---
# Video design spec

Fill it before any scene is built: an undecided detail gets the renderer's default. It installs as a new file at `docs/templates/video-design-spec.md` and never replaces an existing one.

Take the look from the strongest evidence you have: the project's design file (copy values exactly), then brand material, then a reference clip (borrow how it is built, not what it shows, and mark guesses), then the subject's own world. A field still holding an adjective such as "premium" or "clean" is unfilled. Turn it into things you can see and count: "clean" becomes a column grid, wide margins and the highlight on one word at a time; "lively" becomes cuts on the beat and a new layout each bar.

## Fill in

- {goal}: the one thing the viewer does or feels at the end, and the one idea as they would repeat it
- {format}: pixel size, frame rate and total frames (seconds times rate); with music, tempo and frames per beat
- {palette}: background (with any texture strength), text, one highlight and the only places it appears
- {type}: headline and body faces with weight, pixel size and tracking, licensed for embedding, weights that really exist
- {material}: what the image is made of (paper, photo, product screens, glass, 3D studio) with shadow, blur, grain and vignette numbers
- {motion}: one named easing curve each for arrive, travel, leave and camera; lengths and offsets in frames
- {narration}: spoken or silent, with the word budget: about 2.2 words a second, so about 19 for 9 seconds
- {story}: one person doing one real task, with one concrete item on screen from start to end; time share per beat
- {shots}: per shot the frame span, one main movement, on-screen words and their hold, sound, and what leads to the next
- {claims}: each claim shown, with its source; invented example figures marked as examples
- {contrast}: per text, the ratio measured on rendered frames against the worst pixels behind it, with pass or fail
- {banned}: looks this video must not have
- {checks}: for each number, the frame and method that prove it

## Skeleton

```markdown
# Design spec: {goal}
## Format
{format}
## Palette and type
{palette}
{type}
## Material and motion
{material}
{motion}
## Narration and story
{narration}
{story}
## Shots
{shots}
## Claims
{claims}
## Contrast result
{contrast}
## Banned
{banned}
## Check
{checks}
```

## Starting numbers

These are defaults to adjust, not standards.

- Main subject spans at least two fifths of the frame in one direction.
- Reading text at least 2.6 percent of the shorter side; headlines about six words.
- On-screen time per line: half a second, and 0.3 s more for every word; give the last line 2 s or longer.
- One main movement per shot; supporting ones travel half to two thirds as far, 0.1 to 0.2 s later.
- Something visible changes every 2 to 4 seconds. The first frame works as a thumbnail.
- Highlight tints at 15 to 25 percent: near 5 percent they vanish after compression, as do hairlines. Large dark gradients band.
- Text contrast floor: 4.5:1, or 3:1 for large text (web accessibility figures).
- A short launch film: a quick hook, the old way failing, the product named, then the demo with the largest share, the result, a summary and an end card held long enough to read.

For {banned}, start with these unless the brand really uses them: tiny objects lost on near-black, decorative glows and particles, violet-blue blends with frosted panels, cream paper with serif headlines and tiny monospace labels, everything centred and fading in together, text moving while it is read, three equal boxes, a small logo in a corner. Add each habit you spot in the first render.

For vertical video, keep text clear of the platform's interface areas. Check at about 360 px wide, measuring first and then watching. When speech runs long, cut words; do not slow the picture. After review changes the film, change the spec too.
