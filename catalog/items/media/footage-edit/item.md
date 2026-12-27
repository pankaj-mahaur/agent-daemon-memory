---
name: footage-edit
description: "Use when recorded footage must be cut down or reshaped: trim a talk, remove dead air, pull highlight clips or make a vertical version. Cut list first, originals untouched."
argument-hint: "[recording] [target platform or length]"
---
# Footage edit

Editing recorded material is mostly a matter of choosing what stays and in which order. Settle that on paper, as a cut list, before any command runs.

## When to use

- A long talk, interview, screen capture or vlog must reach a target length.
- A landscape recording needs a vertical or square version.
- Pauses, repeats and tangents must go, or a few highlights must come out.

## Not for

- Cleaning only the sound of a voice recording.
- Making a video when there is no footage yet.
- Fixing faults found in an already exported edit: that is a review-and-fix pass.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | medium |
| scope | doc |
| roles | none |
| gate | review, per-action |
| isolation | none |

1. Fix the target: platform, aspect, resolution, frame rate, length, codecs and loudness. Take limits from the platform's current help page or the user, never from memory.
2. Probe every source and list it with a short id, duration, codec, size, frame rate and audio layout. Originals are read-only; all output goes to a new working folder.
3. If the files are slow to scrub, edit against smaller copies. Do not trim them or change their frame rate, so a time noted on a copy is the same time on the original, and make the final cut from the originals.
4. Get a timed transcript. Silence and scene-change detection can point at places to look. A person reviews every such mark before it becomes a cut, and the settings depend on the recording.

Probe with `ffprobe`. For hints, `silencedetect` prints timestamps itself: put the level (in dB, a little above the room noise) and the shortest pause you care about (in seconds) where the capitals are. The `select` filter on scene score prints nothing alone, so put `showinfo` after it, replace `SCORE` with a value between 0 and 1, and read `pts_time`. Transcription needs only mono 16 kHz audio.

```text
ffmpeg -hide_banner -i talk.mov -af silencedetect=d=PAUSE:noise=LEVEL -vn -f null -
ffmpeg -i talk.mov -an -vf "select='gt(scene,SCORE)',showinfo" -f null -
```

5. Write the cut list as in [the cut list](references/cut-list.md). Every second of output maps to a source and timecode. List what was dropped. Settle story order here, before any styling.
6. Show the cut list and wait for approval. Then show the commands before running them.
7. Cut, then join. A stream copy (`-c copy`) is fast but starts at the keyframe at or before your mark, so re-encode wherever the cut must be exact. If the aspect changes, reframe each segment in this same encode, with its own crop, following [reframes](references/reframes.md). Joining without re-encoding needs the same codecs, size, frame rate and audio layout in every part, so give every cut the same settings.

```text
ffmpeg -n -ss 00:01:12.400 -t 8.6 -i talk.mov -vf scale=w=1920:h=1080:force_original_aspect_ratio=decrease,pad=w=1920:h=1080:x=-1:y=-1,setsar=1,fps=30 -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac -ar 48000 -ac 2 work/seg01.mp4
ffmpeg -n -safe 0 -f concat -i work/order.txt -c copy work/cut.mp4
```

In PowerShell, put the filter value in quotes, because it splits on commas. A reframed segment swaps the `scale` and `pad` part for its crop and scale. `work/order.txt` has one line per segment, with paths relative to the list file, not the current folder:

```text
file 'seg01.mp4'
file 'seg02.mp4'
```

8. Normalise loudness once, on the joined file. For speech, -16 LUFS integrated and -1.5 dB true peak is a common start; the platform's figure wins.

In `ffmpeg` this is the `loudnorm` filter (`I`, `TP`, `LRA` settings). Copy the video stream and set the audio rate to 48 kHz, or the filter may leave it much higher.

9. Put repeating titles, lower thirds and captions in a code renderer, as a layer over the cut base. A one-off title can be done in an ordinary editor.
10. New material such as a spoken line, an effect or an insert is made only when the footage cannot supply it. For anything paid, price it first with <<item:media-spend-plan>>. Ask before sending footage to any hosted service, since that uploads it and may cost money. Keys stay in the user's own environment: do not read or print them.
11. Hand over for the human pass: pacing, caption cleanup, colour, mix, export.
12. Probe the result against the target. Extract frames at the start, each join and overlay, and the end. Say what you looked at and what you did not.

## Stops

- No approved cut list: do not cut.
- A source is missing, corrupt or shorter than a row in the list: fix the list first.
- A step would upload footage or cost money: ask.
- A command would overwrite a file: choose a new name.

## Done means

- The export matches the target in the probe output, and its path is given.
- Cut list, dropped material and commands are saved with it.
- The person has watched and listened, or the report says nobody has.
- Anything that should change next time was offered at wrap-up.

## Failure modes

- Audio and picture drift after a join: mixed frame rates or sample rates. Re-encode the parts to one setting.
- A clip starts on a frozen frame: stream copy away from a keyframe.
- A centre crop cuts off the speaker or on-screen text.
- Captions styled first, then lost when the story order changed.
