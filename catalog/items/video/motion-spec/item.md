---
name: motion-spec
description: "Use when a video or screen needs a motion plan: a table per element with trigger, movement, timing, easing and what reduced motion shows, checked on playback."
argument-hint: "[the sequence or screen to spec]"
---
# Motion spec

Write down what moves, when and how before anyone builds it. The result is one table that a builder can follow without guessing.

## When to use

- A video, screen or component needs motion and more than one element is involved.
- Feedback says the motion is busy, abrupt or hard to read.

## Not for

- Explaining animation principles.
- Choosing the shared values for duration and easing tokens. Use the ones you have.
- Building or rendering the animation.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | one sequence, screen or component |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Read the storyboard, layout or screen. Note the output (rendered video or live interface), frame rate, length and existing motion tokens. Ask only for what you cannot find.
2. For each scene, write the one thing the viewer should look at, then list every element that moves. Cut any movement that serves neither that focus nor feedback.
3. Order them. One main action at a time; a secondary movement may support it but not compete. Leave a pause after anything that must be understood.
4. Fill one row per element with these columns: element, purpose, trigger or start time, from and to, duration, delay, easing, reduced motion. Take times from the existing tokens. If there are none, propose a few values, mark them as proposals to test on playback, and give larger or farther moves more time. Write every time in milliseconds, or in frames at the stated frame rate.
5. Apply these rules while filling:
   - Ease in and out by default (cubic in-out is a safe start). At a collision, ease the way out, not the impact.
   - Give a short wind-up before a large action, and let trailing parts follow the lead later with a different curve.
   - Curve the path where gravity or a swing is implied; keep charts and data straight.
   - Swap an icon or shape at the midpoint of an ease, where it moves fastest.
   - A quick move needs more exaggeration to be seen. If you squash or stretch, keep the area constant.
6. Set reading holds: read each text aloud and time it. Hold the text still for at least that long and up to three times it, using more for dense or unfamiliar text. Count from when it stops moving.
7. Fill the reduced-motion column on every row, never "same" without a reason. Replace travel, zoom, parallax and spin with a short fade or an instant change; keep the information. For a live interface this follows the `prefers-reduced-motion` setting; for video, plan a calmer cut if the audience needs one.
8. Check the flashes and loops: nothing flashes more than three times a second, and anything that starts by itself and moves for over 5 seconds beside other content can be paused or stopped.
9. Show the table and get agreement on it before building. After a build exists, play it once at normal speed and once with reduced motion on, and correct rows that differ.

The table header:

```text
| Element | Purpose | Trigger or start | From to | Duration | Delay | Easing | Reduced motion |
```

## Stops

- There is no storyboard, layout or description of what appears: ask for one.
- Text cannot get its reading hold inside the fixed length: the minimum is the read-aloud time. Report it and offer to cut words or extend; do not shorten the hold silently.
- Overwriting an existing motion spec needs the person's yes; find it first.

## Done means

- Every moving element has a row with all columns filled, reduced motion included.
- No two main actions overlap, and every text holds for at least its read-aloud time.
- Total timing fits the length, checked by adding start, delay and duration.
- The person has seen the table, and any lesson worth keeping was offered at wrap-up.

## Failure modes

- Everything animates at once, so nothing is noticed.
- Times written as "quick" or "smooth": the builder guesses.
- Text moving while it should be read.
- Reduced motion added after the build, when it costs a rework.
