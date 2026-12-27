---
name: ai-music-for-video
description: "Use when a video needs a music bed, jingle, title sting or outro from an AI generator, or the generated tracks all sound alike. Fits length, tempo and mood to each scene."
---
# AI music for video

Any text-to-music generator. Flag names differ: map caption, lyrics, duration, tempo, key, seed and takes to the tool in use.

## When to use

A video needs a bed, jingle, title sting or outro, or the takes you have sound the same.

## Not for

Levels and ducking against the voice (<<item:audio-mix-for-video>>), sound effects, speech or voice cloning.

## Steps

1. Fix scene durations first, from the voiceover script. Check the generator's supported length range and generate to those lengths. If a scene is shorter than the minimum, generate the shortest allowed take, ask for a clear ending or short hit, then trim at a phrase end with a short fade. For one bed across several scenes, make one long track.
2. Under narration use instrumental, undistracting music. Keep vocals and bolder character for the title and the call to action.
3. Write the caption in layers: genre, mood, instruments, timbre, era, production quality, and vocal type or "instrumental". Describe sound and feeling, not a melody. No contradictions; a repeated element weighs more. Set tempo and key in their own parameters where they exist. A short caption leaves the model freer.
4. Give each scene its own direction from its job, then adjust by ear. These are loose starting points, not rules.

| Scene | Pace and mood |
|---|---|
| Company or product bed | moderate, warm, unobtrusive |
| Title | bolder, short |
| Problem, tension | slower, darker, often a minor key |
| Hopeful solution | brighter, more movement |
| Launch or tech demo | driving, confident |
| Screen recording | relaxed, steady, low detail |
| Figures, overview | sparse, calm |
| Dramatic reveal | building, weighty |
| Call to action | energetic, upbeat |
| Credits | gentle, fading |

Take each length from the scene it sits under.

5. For vocals, the lyrics carry the timing: tag sections (intro, verse, chorus, bridge, outro, instrumental, build, drop, breakdown) and keep lines near 6 to 10 syllables. Many tools read capitals as more intensity and parentheses as backing vocals; check yours.
6. Vocal gender in the caption alone is often ignored. State it there and tag it before every lyric section. For a duet, say so in the caption and tag who sings each section.
7. Repair a weak part instead of redoing the track, by regenerating that time range or continuing it, if the tool can. A restyle from reference audio has a strength setting: low is loose inspiration, high stays close.
8. If takes sound alike, try in order: a stronger model; the tool's prompt enrichment; four takes and pick one; different tempo and key per scene; a sparser caption; no fixed seed (and stochastic sampling if offered).
9. For a consistent brand sound, keep the seed and change only length and caption, or restyle one theme track.
10. Listen to the whole take before placing it. Check its length and that nothing fights the voice.

## Stops

- Paid generation: before many takes, say how many and what they cost, and wait for a yes.
- Do not name a real artist to imitate, and use only reference audio you have the right to use.
- Check the generator's licence terms before commercial use. If they do not cover it, stop and say so.

## Done means

Each scene that needs music has a take of the right length, heard from start to end against the voiceover, with its caption, tempo, key and seed noted and the licence terms checked.

## Failure modes

- One preset for every scene.
- Tempo or key written into the caption when the tool has parameters for them.
- A fixed seed while you want variety.
- Music made before durations were known, then cut mid-phrase.
