---
name: voice-cleanup
description: "Use when a voice recording, narration or voiceover has mistakes, retakes, fillers, hum or noise. Cuts only what you approve, denoises gently and delivers a measured audio master."
---
# Voice cleanup

Turn a raw spoken recording (narration, voiceover) into a measured master, with every cut approved before anything is rendered.

## When to use

- Narration with retakes, repeats, fumbles, filler words or remarks meant for the editor.
- Steady background noise or loud breaths on a spoken track.

## Not for

- Cutting video footage: <<item:footage-edit>>.
- Mixing voice with music or effects: <<item:audio-mix-for-video>>.
- Generating speech from text: <<item:tts-voiceover-craft>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | one recording |
| scope | the named audio file |
| roles | none |
| gate | plan; the edit map waits for approval |
| isolation | none; work on a copy |

1. Copy the recording and keep the original untouched. Note sample rate, channels, sample format and duration. If only an editor project file survives, close the editor, copy the project with any side files, and export the raw track from the copy with effects off. A project with edits or several tracks needs a normal export.
2. Denoise the whole original before cutting, keeping the sample count and duration identical. Cap attenuation at about 30 dB; lift the cap only if listening supports it.

| File | Read when: |
|---|---|
| references/denoiser-choice.md | picking or swapping a denoiser |
| references/joins.md | a cut lands inside continuous speech |

3. Compare the raw and denoised tracks. Take the floor from the quietest twentieth of short (10 ms) RMS windows, and speech level from matching sentences. Then play a silent part and a talking part of each. If the voice turns unnatural, the quieter floor is not a win.
4. Transcribe with per-word timestamps.
5. Compare with what was meant to be said, section by section. Cut candidates: the first copy of a doubled phrase, fillers, clear remarks to the editor, broken attempts. Of several attempts, keep the last clean one. If a remark might be part of the script, keep it and ask. A stumble that no cut can fix goes on a flag list.
6. For each boundary, transcribe that short stretch again to check the neighbouring words. Cut in the real silence on the cleaned track: recogniser timing alone clips syllables.
7. Write the plan as an edit map (<<item:edit-map>>): each removed range in original-recording time, with a reason, under a revision number.
8. Stop for approval. Show counts by type of removal, the 3 or 4 joins most likely to sound wrong with their source times, and every open question.
9. Render from the approved map only. Remove content first, shorten pauses after. Starting points: cut a long pause between phrases to about 0.6 s; at the start of the file keep 0.25 s of lead-in, and at the end 0.8 s of tail.
10. Breath pass: in every pause of 120 ms or more, lower the level by 12 dB with gentle ramps, leaving 30 ms at both ends. Quieten breaths; do not delete them.
11. Master in order: tone, de-essing, gentle compression, two-pass loudness normalisation, then a true-peak limiter with 4x oversampling. Take loudness and peak from the destination (<<item:platform-specs>>); one common case is -14 LUFS plus or minus 0.5, at most -1 dBTP, 48 kHz WAV at 24 bits.
12. Play every doubtful join, and measure floor, loudness and peak on the delivered file.
13. Report length before and after, loudness, peak, floor, and the times in the finished file to spot-check.

## Stops

- Until the edit map is approved, render nothing.
- Unclear whether a phrase is script or aside: keep it and ask.
- The only copy of a recording or project: copy it before opening it with any tool.
- A released version exists: write a new revision; never overwrite it.

## Done means

- The original is unchanged and the edit map matches the render.
- No editor remark, repeated attempt or clipped word is audible.
- Floor, loudness and peak are measured on the delivered file, not assumed.
- Captions, if any, were matched to every later trim (<<item:caption-pass>>).
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- Keeping the first take instead of the last clean one.
- Heavy suppression leaves an underwater voice that the noise figure scores as a win.
- Tightening pauses before content cuts, which moves every timestamp in the map.
- Swapping the denoiser and redoing the cuts by hand: reuse the approved map so the same samples go, then master again as a new revision.
