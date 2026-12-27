---
name: moviepy-recipes
description: "Use when a Python script makes or edits a video with MoviePy: titles, captions, data animations, short spots, voice and music mixing, cut-off letters, or old 1.x code that now fails."
---
# MoviePy recipes

Exact text, lower thirds, tints and sound over generated or recorded clips, in one Python build script.

## When to use

- Titles, captions, lower thirds or credits on an existing clip.
- A short spot (about 30 seconds or less) or a data animation from one script.
- Code from an old tutorial fails, or a render has cut text, a wrong size or a missing voice.

## Not for

- Long, design-heavy work with many templates or live preview: a code-based video framework fits better.
- Bulk time-coded subtitles, or a plain trim, convert or resize: use a media command-line tool.

## Steps

1. Read the installed version from the package metadata. What follows is for 2.x.
2. Translate 1.x names before debugging anything else:

| 1.x | 2.x |
|---|---|
| `from moviepy.editor import ...` | `from moviepy import ...` |
| `set_duration`, `set_start`, `set_position`, `set_opacity` | `with_duration`, `with_start`, `with_position`, `with_opacity` |
| `subclip`, `resize`, `crop`, `rotate` | `subclipped`, `resized`, `cropped`, `rotated` |
| `fx` and effect methods | `with_effects([...])` with effect classes |

   A custom font is given to a text clip as a path to a font file, not a font name; early 2.x releases require it, later ones fall back to a default font. Audio effects are classes in `moviepy.audio.fx`: `MultiplyVolume`, `AudioFadeIn`, `AudioFadeOut`.
3. Text: render a test string with tall capitals and `g p y`. If `TextClip` clips it, try its `margin` argument, or draw the text to a transparent PNG with Pillow and load it as an image clip (code in `references/build-script.md`). Name cached images by a hash of text, size, colour and font, so a changed font is never served stale.
4. Fonts: read the path from a setting or ship a licensed font file with the project. Stop with a clear message if it is missing; a path that exists on one system only breaks the next build.
5. Timing: make one voice file per scene, measure each, and derive every start and duration from that table. Guessed durations drift.
6. Compose with an explicit `size`, layered background, tint, text. Starting values at 1080p:

| Element | Value |
|---|---|
| Tint between video and text | black, opacity 0.55 |
| Lower third | colour bar about 140 px high, opacity 0.75, large name, smaller role |
| Side by side | each half the width, at x 0 and half, on a colour clip as long as the longer one |
| Music under voice | volume 0.2, fade in 0.5 s, fade out 1.5 s; voice 1.15 |

7. Charts: render the animation with a plotting library, then overlay title and source credit as images.
8. Render with the frame rate and H.264 codec stated. Look at stills, then play the file with sound.

## Stops

- A required font, asset or package is missing: name it and stop, without substituting.
- The installed version is 1.x and the project depends on it: ask before upgrading.
- A voice or face of a real person has no consent: do not build it.

## Done means

- The script renders from a clean checkout with declared dependencies.
- A probe of the output shows the intended size, frame rate, duration and an audio stream.
- Stills were looked at, and someone listened or the report says nobody did.

## Failure modes

- Doubled or muddy voice: video clips load their own audio. Call `without_audio()` on each background.
- Wrong output size: a composite without `size` takes it from the first clip.
- Colour rejected: colour clips take an RGB tuple, not a hex string.
- Error about a missing `ANTIALIAS` constant: old MoviePy code on a newer Pillow. Upgrade MoviePy.
