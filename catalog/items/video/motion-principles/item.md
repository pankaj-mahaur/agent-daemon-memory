---
name: motion-principles
description: "Use when an animation feels robotic, weightless, busy or jumpy, or you are planning motion and want motion design fundamentals as concrete checks."
---
# Motion design principles

Read when: designing or critiquing movement in an interface or a video.

The twelve classic animation principles, cut to what you can check on screen.

## Direct the eye

- **One action at a time** (staging). Two things competing means neither is seen. Zoom or move the camera to what matters.
- **Pause after a change** so the viewer can take it in.
- **Hold text long enough.** Read it aloud and time it, then keep it on screen for up to three times as long.
- **Secondary action** supports the main one, such as a soft background pulse during a transition. If it draws the eye first, cut it.
- **Appeal** comes from clarity. Remove detail before adding movement.

## Make movement feel physical

- **Slow in, slow out.** Ease-in-out cubic is a good default. At an impact, do not soften the arrival; ease only the way out.
- **Anticipation.** A small wind-up before a large move tells the eye where to look.
- **Follow-through and overlap.** The main body leads and parts trail, each with its own easing. A slight skew can sell the drag.
- **Arcs.** Curve the path when gravity or a swinging joint is implied; straight lines read as mechanical.
- **Squash and stretch.** Stretch along fast travel, squash on contact, and keep the area constant: longer means thinner.
- **Exaggeration.** Push until the idea is convincing, not distorted. The quicker the move, the more it needs to register.

## Structure and drawing

- **Timing** carries weight: heavy things start and stop slower than light ones.
- **Straight ahead or pose to pose.** Set key poses first when the end state must be exact; animate frame by frame for loose effects.
- **Solid drawing.** Avoid perfectly parallel, mirrored shapes in characters and scenery. Charts and diagrams are the exception: keep their parallels.

## Between scenes

- **Smooth beats bouncy.** Default to motion that settles cleanly; add bounce only when the content is playful.
- **Do not empty a scene before leaving it.** Keep elements in view until the cut or transition takes them away; fading them first makes them leave twice and shows a bare frame. Nothing follows the closing shot, so it is free to fade out or to hold.
- **Exits are short.** Any exit you do write takes less time than the entrance.
- **Match velocity across a cut.** The incoming scene picks up the direction and speed the outgoing one had, so speed up into the cut and slow down after it.
- **Hold back motion blur.** Keep it for fast travel, and leave text and resting elements sharp.

## Swap at the fastest point

To change an icon or shape without it being noticed, move it with a quick ease-in-out and swap at the midpoint, where it travels fastest. At that speed no in-between drawings are needed.

```text
0% old icon, at rest -> 50% swap, fastest -> 100% new icon, settled
```

## Quick diagnosis

| Feels | Look at |
|---|---|
| Robotic | linear easing, straight paths, everything stopping on one frame |
| Floaty | easing too long at both ends, no contact or weight |
| Busy | more than one action at once, secondary motion too loud |
| Missed | no anticipation, move too small for its speed, no pause after |
