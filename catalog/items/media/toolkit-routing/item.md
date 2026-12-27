---
name: toolkit-routing
description: "Use when you do not know which package, framework or engine to start with for an animation, intro, explainer or video made with code. Compares them by job, inputs, language and licence."
---
# Video and animation toolkit routing

Pick the tool before writing code. This gives no syntax.

## First look

1. Look for a stack already in use: file names (such as a Remotion or HyperFrames config, or a compositions folder) and the dependency names in the package manifest or Python requirements. Motion Canvas, Manim and MoviePy usually show only there. An existing stack wins unless it cannot make the deliverable.
2. State five things: the deliverable; the inputs (code and data, web markup, footage, subtitle or audio files, a live or large library); whether every frame must be reproducible; the team's language; licence, hosting and whether media may leave the machine.

## Pick by job

| Job | Pick | Language | Reproducible by frame | What changes the pick |
|---|---|---|---|---|
| Templated or data-driven videos, many variants, UI-like layouts, charts, captions | Remotion | TypeScript, React | yes | no React skills, or its licence does not fit: HyperFrames or Motion Canvas |
| Title cards, promos, captioned recuts written as web pages | HyperFrames | HTML, CSS, JavaScript | yes, if animations can be seeked | team already works in React: Remotion |
| Hand-timed vector explainer over a voice track | Motion Canvas | TypeScript | yes | many data variants needed: Remotion |
| Maths, graphs, algorithms, system diagrams | Manim | Python | yes | mostly UI, footage or brand layout: a web-based tool |
| Scripted batch edits of clips: cut, join, overlay, simple text | MoviePy | Python | follows source timing | only trim, convert or scale: FFmpeg alone |
| Trim, convert, scale, crop, mux, loudness, burned-in subtitles | FFmpeg | command line | not an animation tool | needs designed motion: a tool above |
| Search, clip or stream large or live media on a server | a hosted video database service | SDK | no | media may not leave, or it is one local file: FFmpeg |

Tools combine: render an explainer scene in one, then assemble and encode in FFmpeg. For a recut of recorded speech, cut with FFmpeg and add overlays with a web-based tool.

## Licence caution

Read the current official licence before committing. Terms change, so no thresholds are given here.

| Tool | Watch for |
|---|---|
| Remotion | source-available; some companies need a paid licence |
| FFmpeg | licence depends on how your build was made; check before redistributing it |
| HyperFrames, Motion Canvas, Manim, MoviePy | confirm the current terms, and for Manim which edition you installed |
| Hosted service | paid terms and data handling |

## After the pick

- Render the smallest working version before polishing. It exposes missing fonts, codecs and licence problems while changing tools is still cheap.
- Frame-based renderers flicker or output wrong frames when motion runs on wall-clock timers or CSS transitions. Drive it from the frame number.
