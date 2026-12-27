---
name: parallel-scene-build
description: "Use when a video or motion graphics piece made in code has many or heavy scenes: get several agents working on it together, each on a few scenes from a short brief, then merge and check them."
argument-hint: "[video brief or plan file]"
---
# Parallel scene build

Request: $ARGUMENTS

Helper agents (workers) each build a section of two or three scenes from a small packet; you own shared files, transitions and the final checks.

## When to use

- More than about six scenes built as code or separate files, or fewer but heavy ones.
- A serial build is too slow or crowds the context.

## Not for

- About six short scenes or fewer: writing packets and warming up workers costs more than it saves.
- A request for one title card. Build that, and offer additions before making them.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | large |
| scope | one video project |
| roles | none |
| gate | plan, per-action |
| isolation | each worker writes only its own scene files |

1. **Resume before starting.** First match wins: a specific edit (make it, keep earlier decisions, rerun the affected checks); a brief exists (read it, ask nothing again); only a plan exists (rebuild the brief from files, recording known facts only); otherwise start fresh.
2. **Plan.** Viewer arc, total length and what drives it (voice or music). One block per scene: id, status, output path, duration, on-screen content, narration line (timing only), a motion or template that really exists in the tool, asset paths. If the user wants review, show a table and revise only the scenes named.
3. **Settle shared things first:** a design file (palette, type, treatment), shared components and libraries installed once (parallel installs race), assets in place, voice audio generated so real lengths set durations.
4. **Decide** inline or fan out using the six-scene line. With no way to delegate, work one packet at a time from the packet alone.
5. **Write packets:** one file per scene holding its exact block and the full text of every recipe it cites, plus one worker rules file. A worker reads its packets and the design file, nothing else.
6. **Dispatch in one wave**, two or three scenes per worker. A second wave nearly doubles the wait. Worker rules:
   - write exactly the declared scene file, and beside it a motion note: id, duration, motions used, entry and exit direction and speed, measured from what was built
   - never edit the plan, fetch or invent assets, or add audio; the duration is fixed
   - no exit animation except in the last scene: you own transitions
   - prefix element ids and class names with the scene id
   - reveal items as the narration reaches them, keep text short and the caption area free
   - no clock, unseeded randomness or network fetch at render time
   - check the file yourself: a project-wide lint does not see a scene not yet mounted
7. **Collect** every declared file and note. Re-dispatch a missing or failing scene with the finding, at most two rounds.
8. **Assemble:** mount scenes, make transitions from the exit and entry notes, add captions and audio with music ducked under voice. Measured voice length beats estimates.
9. **Verify:** the tool's lint and checks pass; one still from each scene's midpoint on a contact sheet, looked at for design drift and contrast; each cut's exit and entry match.
10. **Preview,** ask render or revise, and render only after approval. Probe the file and report its real duration. Offer once to save design file, plan skeleton and settings as a recipe.

## Stops

- The design file does not exist: decide palette, type, focal point and background before any worker starts.
- A scene still fails after two rounds: report it and ask.
- The final render has not been approved.
- A needed asset is missing: ask, do not invent one.

## Done means

- The requested scope is built and nothing more.
- Checks pass and midpoint stills were looked at.
- The preview was approved, and a rendered file, if asked for, was probed.
- Anything that should change next time was offered at wrap-up.

## Failure modes

- Cuts jar although every note matches: notes were filled from intentions, not the built scene.
- Workers disagree on style: they got prose instead of the one design file.
- Slow and expensive run: one scene per worker, or workers reading the whole plan.
