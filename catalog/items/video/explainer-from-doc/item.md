---
name: explainer-from-doc
description: "Use when a written document such as a report, proposal, whitepaper, PDF or README should become a short narrated video: sourced claims, animated graphics, captions and a render check."
argument-hint: "[document] [length]"
---
# Explainer video from a document

One document in, one checked video out. This preset sets the order and the stop lines; each stage follows its own item.

## When to use

- A written piece should be watchable, mostly carried by motion and narration or on-screen text.
- Readers will not get through a long write-up, spec, article or set of notes, and a few minutes of animation with a voiceover would get it across to the team.

## Not for

- A finished script that only needs animating: <<item:explainer-animation>>.
- Subtitling an existing video: <<item:caption-pass>>.
- A presenter-style advert: <<item:ugc-ad-from-brief>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | 60 to 120 seconds |
| scope | one document |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Take the document, audience, platform, aspect ratio, length and voice choice (recorded, synthetic or none).
2. Pick one question the video answers. A document with five points is five videos or one that is too long; cut here, because cutting after animation is the expensive order.
3. Write the script with <<item:proof-script>>. At about 130 to 150 spoken words a minute, 90 seconds is roughly 200 to 220 words. Each claim points to a place in the document or another dated source.
4. Show the script and a scene list (scene, what moves, seconds). Wait for a yes.
5. With a voice, make or record the narration first and take scene timings from its real length. With no voice, set each scene's length from the reading time of its on-screen text and check it with a timed preview.
6. Animate with <<item:explainer-animation>>. Render a still of each scene and check it before the full render.
7. Caption with <<item:caption-pass>>. With no voice, skip captions, or make the caption file from the script if the platform needs one.
8. Check the file for black frames, clipped text and audio faults, and watch it once with sound and once muted.
9. Deliver video, caption file, script and claim list. Uploading stays with the person.

## Stops

- A claim has no source: cut it or ask.
- A synthetic or cloned voice follows <<item:synthetic-media-disclosure-and-consent>>: consent for a real voice, and a label where required.
- The document is confidential and the chosen voice service or host is outside what the person allows.
- The script or scene list is not approved.
- Spend for a voice or render service has not been agreed.
- A check fails twice on the same fault: report it with the file.

## Done means

- The video matches the approved script and length, has captions where it has a voice or the platform needs them, and passes the render check.
- Every claim is traceable.
- Lessons were offered at wrap-up.

## Failure modes

- Scenes are timed to a guessed narration length and all of them shift once audio exists.
- The screen shows paragraphs from the document while the voice reads different words.
- A diagram in the source is redrawn from memory and gets an arrow or number wrong.
