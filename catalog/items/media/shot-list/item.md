---
name: shot-list
description: "Use when planning a short video, ad or clip before filming or generating it: a scene-by-scene sheet of camera angle and movement, sound and shot length."
---
# Shot list

Decide every column before filming or generating anything. An empty cell is a decision you will make badly on set or leave to the generator.

## Fill in

- `{duration}`, `{subject}`, `{platform and ratio}`: the frame of the piece.
- `{feeling}`: the one dominant feeling.
- `{final image}`: what the viewer is left with, described as a frame.
- `{time}`: the range for this shot, for example 0-1 s.
- `{framing}`: wide, medium, close-up or macro.
- `{angle}`: eye level, low, high or overhead.
- `{function}`: establish (where we are), reveal (new information), detail (important object or texture), reaction (consequence on a face), shift (inner turn, shown in the body), impact (the decisive event) or exit (the final image).
- `{action}`: what happens, including three concrete details.
- `{camera}`: one dominant move with a reason, at most one subtle second one, plus lens or framing.
- `{light}`, `{sound}`: what is seen and heard.
- `{emotion}`: something visible, such as a pause or a hand that stops, not the name of a feeling.
- `{open question}`: what is still undecided for this shot.
- `{asset}`: the proof asset for a factual shot, or the prompt for a generated one.

## Skeleton

```text
Length: {duration}  Subject: {subject}  Platform: {platform and ratio}
Feeling: {feeling}
Final frame: {final image}

| Time | Framing | Angle | Function | Action | Camera | Light | Sound | Emotion | Open | Asset or prompt |
|---|---|---|---|---|---|---|---|---|---|---|
| {time} | {framing} | {angle} | {function} | {action} | {camera} | {light} | {sound} | {emotion} | {open question} | {asset} |
```

Check each row:

- It changes the emotion, advances the action or raises the pressure. A row that does none is deleted. A row that does all three is your strongest beat.
- The viewer can still tell where things are relative to the previous shot.

A usual order is establish, detail, reaction, shift, impact, exit. A very short piece compresses it: establish 0-1 s, detail 1-3 s, reaction and exit together 3-5 s.

When you cut or reorder, judge emotion first, then whether the story moves, then rhythm, and composition last. For generated video, give each clip only as much action as its length can hold and stitch in the edit; check the tool's current clip limit rather than relying on memory.
