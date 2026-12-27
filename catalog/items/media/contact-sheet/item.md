---
name: contact-sheet
description: "Use when a rendered video or a visual treatment must be checked by eye: builds one grid image of early, middle and late frames with FFmpeg, ready to copy."
---
# Contact sheet with FFmpeg

Read when: you need to see many moments of a video in one picture.

Filters: `select` picks frames, `tile` lays them out left to right, top to bottom, described in the FFmpeg filters documentation. Outputs below are new files; `-n` refuses to overwrite.

## Evenly spaced grid

1. Count the frames:

```text
ffprobe -v error -count_packets -select_streams v:0 -of default=nw=1:nk=1 -show_entries stream=nb_read_packets in.mp4
```

2. Step = frame count divided by 12, rounded up. For 300 frames the step is 25.
3. Build the sheet:

```text
ffmpeg -v error -n -i in.mp4 -vf 'select=not(mod(n\,25)),scale=320:-2,tile=4x3:padding=4:margin=4' -frames:v 1 -update 1 sheet.png
```

The single quotes suit bash and PowerShell; the Windows command prompt needs double quotes.

`-frames:v 1` keeps the first full grid only. A step that is too small therefore drops the end of the video without any warning. Recompute the step for every file.

## One frame per second with timestamps

For clips up to about 12 seconds. Needs an FFmpeg build with `drawtext` and a usable default font.

```text
ffmpeg -v error -n -i in.mp4 -vf 'select=isnan(prev_selected_t)+gte(t-prev_selected_t\,1),scale=320:-2,drawtext=text=%{pts\\:hms}:x=8:y=8:fontcolor=white:box=1:boxcolor=black,tile=4x3' -frames:v 1 -update 1 timed.png
```

## Scene changes

```text
ffmpeg -v error -n -i in.mp4 -vf 'select=eq(n\,0)+gt(scene\,0.3),scale=320:-2,tile=4x3' -frames:v 1 -update 1 scenes.png
```

Lower 0.3 if cuts are missed, raise it if motion fills the grid. Fades often do not trigger it.

## Single moments, including the last frame

```text
ffmpeg -v error -n -ss 5 -i in.mp4 -frames:v 1 -update 1 mid.png
ffmpeg -v error -n -sseof -0.1 -i in.mp4 -update 1 last.png
```

## Reading the sheet

- Compare the first, middle and last cells: black or blank opening, drifting colour, a title that never leaves, a frozen ending.
- A grid can miss a one-frame flash, and it says nothing about audio or sync.
- Judge text legibility and edges from a full-size frame, not from a 320 pixel cell.
- For two versions, build both with the same step and size, then view them side by side.
- Quoting differs on Windows shells: keep the filter in double quotes and test on a short file first.
