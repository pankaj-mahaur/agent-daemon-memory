---
name: audio-mix-for-video
description: "Use when a video's sound needs fixing: music too loud while someone talks, effects drowning speech, words hard to hear on a phone, or volume too low or uneven before you upload it."
---
# Audio mix for video

Fix the mix in this order: clean, levels, carve, bus, loudness. A later stage cannot repair an earlier one. Change nothing before you have measured it.

## When to use

- The music or effects bury the narration.
- The finished file is quieter or louder than its neighbours, or jumps between scenes.
- Viewers on a phone cannot follow the words.

## Not for

- Rescuing a badly recorded voice on its own. Clean that first as a separate job.
- Picking or generating music.
- Writing the narration.

## Steps

1. Work on copies. List every track as voice, bed (music), effects or camera sound, and group voice with voice and music with music.
2. Measure before touching anything: integrated loudness (LUFS), true peak and loudness range of each group and of the current mix. Find silences and clipped spots. Write the numbers down.
3. Clean only what needs it, on the voice: high-pass below the speaking range for rumble, remove hum and steady noise.
4. Even out the voice with clip gain or gentle compression, so quiet and loud lines sit close. The voice is the reference for everything else.
5. Set the bed against the voice, not against full scale. Start about 15 to 20 dB under the voice while someone speaks (an unverified starting point: confirm by meter and ear). It may rise in pauses. Keep effects below the voice peaks.
6. Make room, always by changing the bed and never the voice. First a wide, gentle cut of a few dB in the bed between about 1 and 4 kHz. If that is not enough, sidechain ducking keyed by the voice group: moderate ratio, quick attack, release of a few hundred milliseconds.
7. Limit the summed mix only if needed, with a true-peak ceiling below full scale.
8. Loudness last. Take the target and ceiling from the current rules of the delivery platform, not from memory. Normalise the whole mix once, and set the output sample rate explicitly. Copy the video stream unchanged.
9. Re-measure the delivered file, not the project. Check the loudest and quietest passages, then listen once on a phone speaker and once in mono.
10. Report before and after numbers, what changed, and what still needs ears. A missing sound effect never blocks the render: say it is missing and continue.

| File | Read when: |
|---|---|
| references/stack-ffmpeg.md | you mix or measure from the command line |
| references/symptom-fixes.md | the mix sounds wrong and you need the cause |

With speed-changed clips, apply the same rate change to their sound and check the pitch.

## Stops

- No source tracks, only a finished file with voice and music baked together: say that level changes will move both, and ask for the stems.
- The voice itself is clipped or unintelligible when soloed: stop and get a better recording.
- The delivery platform is unknown: ask before setting a loudness target.

## Done means

- The delivered file measures at the target loudness and under the true-peak ceiling.
- Every line is understandable on a phone speaker.
- Before and after numbers are reported.
- The original files are untouched.

## Failure modes

- Judging ducking only on headphones: a bed that sounds polite there covers words on a phone.
- Turning the voice down to fit the music.
- Normalising each clip to the target, then summing: the mix lands somewhere else.
- Normalising, then adding one more track.
- A level change made on the project but never re-measured on the exported file.
