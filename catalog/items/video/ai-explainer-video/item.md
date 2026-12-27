---
name: ai-explainer-video
description: "Use when an idea or brief has to become a short video introducing an app, service or product, made of generated voice, images, music or presenter clips and timed from the real audio."
argument-hint: "[brief or topic]"
---
# AI explainer video

Brief: $ARGUMENTS

About a minute of video, composed in a code-based video project from generated assets. Every scene takes its length from its measured voice file.

## When to use

- A brief must become an explainer or product walkthrough and most assets do not exist yet.
- Narration does not fit its scenes, or generated clips stop looking like one video.

## Not for

- A news or analysis piece that has to prove claims on screen.
- A video that code alone can animate.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | medium |
| scope | one video project |
| roles | none |
| gate | plan, per-action |
| isolation | one folder per video |

1. **Check the setup:** tools, dependencies, endpoints and keys. Ask for what is missing. Estimate the paid generations and get a yes.
2. **Scenes in one config file**, for example title, problem, solution, demo, numbers, call to action.
3. **Script per scene** in short lines. Give each scene a word budget from its planned length and the pace of the chosen voice, leaving room for a pause before and after the speech.
4. **Generate:** one voice file per scene (never one long file), images at output size, music longer than the video, and only then optional clips or a presenter. Run tools from the folder their paths resolve against.
5. **Retime from audio, every time:** measure each voice file and set the scene to that length plus a short lead-in and tail, rounded up to suit the frame rate.
6. **Compose:** each scene carries its own voice, starting shortly after the cut; keep music well under the speech and check the balance by ear; presenter muted if it repeats the voice; use the framework's frame-accurate video component, not the plain HTML video element. Composite names, prices and credits as real text.
7. **Stills before rendering:** check truncated text, animation timing, presenter position, contrast. Show the stills to the user and wait for a yes before the full render.
8. **Render,** probe the file, watch it with sound.

Generated clips:

- Keep each within the model's few-second limit and size rules. Re-run stray logos or lettering with another seed. Treat generated sound as ambience only.
- Chaining last frame to next first frame drifts within 5 to 10 scenes: write a specific prompt per scene, repeat strong style anchors in each, add a negative prompt (watermark, text, unwanted styles), and skip files already on disk so the chain can resume.
- Presenter: one portrait, one clip per scene of about 6 to 15 s. Check the default crop, since a square crop breaks the aspect. Keep head motion subtle.

For long jobs, keep polling in the same turn and report progress; do not promise to check later if you cannot.

## Stops

- Spend goes past what was approved.
- A cloned voice or a real face has no consent.
- The final render has not been approved.
- A remote job timed out on your side: look in its output storage before paying again.

## Done means

- Each scene length comes from measured audio.
- Stills were reviewed and the rendered file was probed; its path is given.
- Anything that should change next time was offered at wrap-up.

## Failure modes

- Cut-off speech or dead air: estimated lengths survived after the audio existed.
- First call to a sleeping remote model takes a minute or more, or fails: retry once before debugging.
- Style drift: one generic prompt reused for every clip.
