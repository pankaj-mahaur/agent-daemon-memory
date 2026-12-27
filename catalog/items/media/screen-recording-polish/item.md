---
name: screen-recording-polish
description: "Use when a raw screen recording needs to be watchable: cuts waiting time, zooms on the point of action, calms the cursor and adds readable captions."
---
# Screen recording polish

A raw take is mostly waiting, tiny text and a wandering pointer. Cut first, zoom second, caption last: each later step is timed against the one before. You need the recording and a shell with FFmpeg 7 or later (the commands read filters from files).

## When to use

- A screencast is long, small on a phone or hard to follow.
- A recorded walkthrough must be shared with people who were not there.

## Not for

- Producing the take from a browser script: <<item:demo-recording>>.
- Subtitling a talk where the picture needs no work: <<item:caption-pass>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | brief |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Ask where it will be watched and how long it may be. Keep the original untouched and write every output to a new file; ask before replacing one.
2. Watch the whole take once. Write an edit list: `start, end, keep or cut, what happens, zoom point`. Show it and agree it before rendering.
3. Scan for things that must not ship: tokens, mail addresses, notifications, other tabs. Cut or cover them; if they stay on screen for long, record again.

To cover a box W by H at X,Y from second A to second B of the input, then pull a frame near both ends and check that nothing shows:

Save this filter line as `cover.txt`:

```text
drawbox=x=X:y=Y:w=W:h=H:color=black:t=fill:enable='between(t,A,B)'
```

Then run:

```text
ffmpeg -i IN -/filter:v cover.txt -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a copy OUT
```

4. Cut dead time: loading, typing corrections, searching for a menu. Keep about 1 second after each result so the viewer sees it land. Join the kept parts and note the new timestamps.

This removes the stretch from second A to second B. Picture and sound are trimmed at the same points and joined as pairs, which keeps them in step:

Save this filter line as `cut.txt`:

```text
[0:v]fps=30,trim=end=A,setpts=PTS-STARTPTS[v0];[0:a]atrim=end=A,asetpts=PTS-STARTPTS[a0];[0:v]fps=30,trim=start=B,setpts=PTS-STARTPTS[v1];[0:a]atrim=start=B,asetpts=PTS-STARTPTS[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]
```

Then run:

```text
ffmpeg -i IN -/filter_complex cut.txt -map "[v]" -map "[a]" -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac OUT
```

For more cuts, add one pair of chains for each kept part and raise `n`. With no sound, drop the `atrim` chains and the audio labels, and set `a=0`.

5. Set a constant frame rate before any effect (for example the `fps=30` filter). Many screen recorders write variable rates, and audio then drifts from the picture.
6. Zoom only where the action is too small to read: 1.3x to 2x, eased in over about 0.5 s, held while it happens, eased out. At most about one zoom every 10 seconds; do not chase the pointer.

Zoom toward one point of a 1920x1080, 30 fps file, from second START to second END, centred on pixel X,Y:

Save this filter line as `zoom.txt`:

```text
fps=30,zoompan=z='1+0.6*clip((in_time-START)/0.5,0,1)*clip((END-in_time)/0.5,0,1)':x='clip(X-iw/zoom/2,0,iw-iw/zoom)':y='clip(Y-ih/zoom/2,0,ih-ih/zoom)':d=1:s=1920x1080:fps=30
```

Then run:

```text
ffmpeg -i IN -/filter:v zoom.txt -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a copy OUT
```

Set `s` and `fps` to match your file: the filter defaults to 1280x720 at 25 fps, and `d` defaults to 90, which repeats every input frame. For several zooms, add one product term per zoom to `z` and switch `X,Y` with `if(between(in_time,A,B),...)`. If a zoomed picture shakes, put `scale=iw*2:ih*2` before `zoompan` and write `2*X` and `2*Y` in place of `X` and `Y`; `s` stays at the output size.

7. Calm the cursor. A finished video cannot be smoothed cheaply: cut the wandering, and if the pointer is essential and erratic, record that part again moving in straight lines and pausing on each target.
8. Add captions: one idea each, at most 2 lines, on screen at least 1.5 s, placed where they cover no control in use. Time them on the cut file, following <<item:caption-pass>>.
9. Watch the result at the size it will be seen, on a phone if that is where it goes. Pull a frame at each zoom and check the target is in view and readable.

## Stops

- Private data or a secret is visible and cannot be cut or covered: stop and ask for a new take.
- The recording shows other people who have not agreed to be shared: ask first.

## Done means

- Every line of the edit list is applied or marked dropped, with the reason.
- Sound and picture stay in step at the end of the file.
- Text at each zoom is readable and captions cover nothing in use.
- You gave the path of the new file, and the original is unchanged.
- Lessons worth keeping (zoom values, cut habits) are offered at wrap-up.

## Failure modes

- Zooming before cutting: every timestamp moves and the zooms land on the wrong moment.
- Upscaling a low-resolution capture makes zoomed text blurry. Record at the highest screen resolution available.
- A zoom that follows each click makes viewers seasick; hold one framing for related actions.
