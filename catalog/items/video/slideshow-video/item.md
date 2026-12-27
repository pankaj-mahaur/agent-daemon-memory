---
name: slideshow-video
description: "Use when slides, photos or bullet points should become a slideshow video with narration or music. Routes each step to the script, voice, deck, caption and render items."
---
# Slideshow video

A route card: one idea per slide, timed to the sound, with captions. Each step's method lives in its own item or your usual tool.

## Lock the sound first

The costly mistake is timing slides by guess and then adding narration: every slide gets retimed. Record the voice or pick the track first, then cut the slides to it.

- Narrated: a slide lasts as long as its sentences. Split a slide that stays much past 10 seconds with nothing new appearing.
- Music only: change on phrase boundaries, and give a viewer time to read the slide twice.
- Check the track's licence covers where the video will be posted.

## Route

The rows are in working order.

| Step | Go to |
|---|---|
| Script: lines tied to what each slide shows | Write one or two spoken lines per slide; use <<item:proof-script>> when they state facts that need sources. Music only: no script |
| Voice or track | Record it, use <<item:tts-voiceover-craft>> for a generated voice, or choose the track |
| Building the slides | <<item:slide-deck>> or your deck tool, exported at the video's frame size |
| Putting slides and audio together | The method below |
| Voice and music levels | <<item:audio-mix-for-video>> |
| Captions from the final audio | <<item:caption-pass>> |
| Checking the render | <<item:contact-sheet>> for the picture, <<item:loudness-check>> for the level, then watch it once with sound |

## Put slides and audio together

1. List each slide image with its start and length, read from the audio.
2. Build that list on your editor's timeline, or render each image as a clip of its length and join the clips in order. <<item:ffmpeg-cookbook>> has commands for joining and encoding.
3. Lay the audio under the joined picture, play it through and fix any slide that changes early or late.

For a video that needs research, a presenter and approvals at each stage, use <<item:video-pipeline>> instead.

## Traps

- A deck made for a talk has too much text. Cut each slide to what can be read while the voice talks, or show the text the voice is saying and nothing else.
- Choose the frame shape before building slides. A wide slide cropped to vertical loses its edges.
- Keep the bottom of the frame clear for captions, and check the posting app's buttons do not cover them.
- Exporting from a deck tool can drop animations, fonts or embedded clips. Look at every exported frame before the edit.
- Fine lines and small type shimmer or blur after compression. Watch the exported file at phone size.
