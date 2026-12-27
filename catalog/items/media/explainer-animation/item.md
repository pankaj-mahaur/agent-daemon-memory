---
name: explainer-animation
description: "Use when people cannot follow how something works over time: a short code-drawn animation that shows a request, message, algorithm or metric change step by step. Plans scenes, proves the render, then polishes."
argument-hint: "[idea to explain] [length]"
---
# Explainer animation

Explain one technical idea with a short animation drawn by code, where the motion carries the meaning.

## When to use

- You need to show how something flows, grows, connects or changes over time.
- A graph, architecture, algorithm or metric needs exact, step-by-step reveal.
- A short launch explanation has to be precise more than photographic.

## Not for

- A presenter, talking head or video built from generated footage: use an AI explainer or UGC video pipeline.
- Recording a product demo from the screen: record it instead.
- One still diagram that needs no motion: draw the diagram.
- Only choosing the animation library: use <<item:toolkit-routing>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | brief |
| roles | none |
| gate | plan |
| isolation | none |

Ask only for what is missing: the idea, the audience, target length, aspect ratio (default 16:9), narration audio or none, output folder.

1. Write the thesis: one sentence saying what the viewer will understand. If it needs two, make two videos.
2. Pick one everyday comparison that maps onto the mechanism and note where it breaks. Skip it if the audience already knows the mechanism.
3. Split into 3 to 6 scenes, each proving exactly one claim.
4. Fill a scene table before any code, then show it and wait for agreement.

| # | Claim | On screen at start | What changes | Words on screen | Seconds | Narration |
|---|---|---|---|---|---|---|

5. If there is narration, produce the audio now and measure each line. Its length sets the scene length. Never stretch speech to fit a picture.

```text
ffprobe -v error -show_entries format=duration -of csv=p=0 scene-01.wav
```

6. Choose the toolkit with <<item:toolkit-routing>>, and say which fact would change the choice.
7. Smoke render: about 5 seconds, lowest quality, with the real font and output format. Pass means a playable file and no errors.
8. Build every scene at low quality. Fix story and timing before any polish.
9. Polish type, spacing, colour and pacing, then render at full quality.
10. Export one poster frame from a settled moment. Shrink it to feed size and check it still reads.
11. Return the thesis, the scene table, the render command, the file paths and any follow-up.

| File | Read when: |
|---|---|
| references/manim-render.md | the toolkit is Manim |

### Motion rules

- Reveal each element when it is explained, never the whole diagram at once.
- Every movement shows a state change (added, moved, rerouted, grew). Cut decorative motion.
- One focal action at a time.
- Ease in and out for most moves. Do not ease into an impact. Keep parallel data lines straight.
- Move physical objects along arcs.
- Hold text up to three times as long as it takes to say aloud, and pause after the key reveal.
- Zoom to the part under discussion; do not shrink everything to fit.
- For before and after, show the current state first and highlight only what differs.

## Stops

- The scene table is not agreed: write no animation code.
- The smoke render fails: fix the toolchain before adding scenes.
- A scene needs two claims: split it, or cut one.
- A figure or label has no source: ask, do not invent it.

## Done means

- The video plays end to end, and every scene matches a row of the table.
- You watched it once at the size it will be seen and could read every word.
- With narration, each scene ends with its line, with nothing cut off.
- The poster frame and the scene table sit beside the video.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- The whole animation is written in one pass, and then a missing font or a wrong story forces a rewrite.
- Full-quality renders while layout is still moving, which makes every fix slow.
- Text that reads in the editor and vanishes on a phone.
