---
name: video-prompt-director
description: "Use when a scene, script line or still photo must become a prompt for an AI video model. One shot per prompt: framing, one camera move, the same face and clothes held, a named last frame."
---
# Video prompt director

Direct a shot, do not describe a mood. The model can only render what could be seen or heard.

## When to use

- A scene or script line must become a video model prompt.
- A clip came back with drift, muddled motion or a camera that wandered.
- A sequence needs several clips that match.

## Not for

- Still image prompts.
- Deciding what the video is for, or who consented to appear in it. Settle that first.

## Steps

1. Get the beat in one line: who wants what, what is in the way, what changes. A shot that changes no feeling, moves no action and adds no pressure is cut before it is paid for.
2. Check the chosen model's current documentation for clip length, ratios, reference inputs, dialogue or sound support and its own prompt syntax. Use only what it states.
3. Write one shot per prompt, in plain sentences, in this order, because what comes first tends to carry the most weight:

```text
Framing and lens: <shot size, angle, lens feel>
Subject: <identity block, then what they are doing>
Camera: <one move, or locked off>
Setting and light: <place, light source, direction>
Sound: <only if the model makes sound>
Dialogue: <speaker, exact words, delivery; or none>
Ends on: <the exact last frame>
```

4. Replace judgements with evidence. Not "a nervous mood" but "a thumb that keeps turning a ring". Add one pressure from the surroundings, one small physical action and one repeated visual or sound detail.
5. Remove contradictions: a locked camera that also pushes in, noon sun with long blue shadows, a slow moment with five actions in five seconds.
6. Starting from an image, describe what moves and what stays fixed. Do not describe the picture again in different words; the two will disagree.
7. For several clips, write one identity and continuity block (face, hair, clothing, product, place, light) and paste it unchanged into every prompt. The model remembers nothing between generations. If it accepts reference images, attach the same face and product images to every clip as well, and state what must stay exactly as shown. Label them clip 1 of N, and end each on a frame the next can cut from.
8. Prefer short clips joined in the edit to one long take. Time each spoken line aloud against the clip length, with one speaker per short clip. If it does not fit, split it or move it to voice-over.
9. Deliver what was asked: one prompt, a numbered set, or a table with time, action, camera, light and sound per shot. For an audit of an existing prompt, give what works, what breaks, what is missing and a stronger version; start from the returned clip if there is one.
10. Run one take first. Compare it with the prompt, change one thing, run again. Changing three things hides which one helped.

## Stops

- No agreed subject or purpose.
- A real person's face or voice without their consent.
- A paid run whose cost has not been accepted.

## Done means

- Each prompt holds one shot, one camera move and a named last frame.
- The identity block is identical across clips, with the same reference images where the model takes them.
- Each spoken line was timed against its clip.
- Model limits used were read from its documentation, or marked unchecked.

## Failure modes

- Stacking moves, such as orbit while zooming while the subject turns.
- A pile of style words that says nothing visible.
- Relying on on-screen text or a logo to render correctly; add those in the edit.
- Rewriting the whole prompt after one bad take.
