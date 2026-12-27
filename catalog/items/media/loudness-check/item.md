---
name: loudness-check
description: "Use when you need to know how loud a finished audio or video file is: measure loudness (LUFS) and true peak and pass or fail it before upload. Gives the measuring command and a pass table."
---
# Loudness check

Measure the file you are about to deliver, not the project timeline: encoding can raise peaks. Measuring reads the file and changes nothing.

## Measure

Replace `INPUT` with the delivered file.

```text
ffmpeg -hide_banner -nostats -i INPUT -map 0:a:0 -af ebur128=peak=true:framelog=verbose -f null -
```

Read three lines in the `Summary` block at the end:

- `I:` integrated loudness in LUFS over the whole programme.
- `Peak:` under `True peak`. It is missing without `peak=true`, and sample peak is not a substitute.
- `LRA:` loudness range in LU. Report it; the table below sets no limit for it.

`-map 0:a:0` picks the first audio stream. For a file with several (languages, separate music), run once per stream with `0:a:1` and so on.

## Pass table

| Delivery class | Integrated loudness | True peak ceiling | Basis |
|---|---|---|---|
| Broadcast, EBU | -23.0 LUFS, within 0.2 LU for measuring error | -1 dBTP | EBU R 128 (2023) |
| Broadcast, live, where the target is not achievable | -23.0 LUFS, within 1.0 LU | -1 dBTP | EBU R 128 (2023) |
| Apple Podcasts | -16, within 1 | -1 | platform-specs, checked 2026-12-24 |
| Spotify music | about -14 | -1; -2 if louder than -14 | platform-specs, checked 2026-12-24 |

Take the current row from <<item:platform-specs>> for any platform, and check the date. "About -14" states no window: if you apply one (1 LU is a sensible choice), say it is yours. A platform with no published target gets measured and reported, not passed or failed.

Verdict per file: pass only if both loudness and true peak pass. Write down the two numbers, the target used and its date.

## When it fails

- Loudness off, peak fine with room to spare: change the gain by the difference. Check that new peak = old peak + gain stays under the ceiling. In this command `N` is the gain in dB, negative to lower:

```text
ffmpeg -hide_banner -i INPUT -map "0:v?" -map 0:a:0 -c:v copy -af volume=NdB -ar 48000 OUTPUT
```

- Loudness low and no headroom: gain alone cannot work. Limit or remix, see <<item:audio-mix-for-video>>.
- Peak over the ceiling only: lower the level or limit true peaks, then measure both numbers again.

## The loudnorm trap

`loudnorm` in one pass runs in dynamic mode, which changes the balance over time. For a plain level change use two passes: first measure with this, then feed the printed values back.

```text
ffmpeg -hide_banner -i INPUT -map 0:a:0 -af loudnorm=I=-16:TP=-1:LRA=11:print_format=summary -f null -
```

In the second pass, put the four input values from that output in place of the `MEASURED` words, and write to a new file:

```text
ffmpeg -hide_banner -i INPUT -map "0:v?" -map 0:a:0 -c:v copy -af loudnorm=I=-16:TP=-1:LRA=11:measured_I=MEASURED_I:measured_LRA=MEASURED_LRA:measured_TP=MEASURED_TP:measured_thresh=MEASURED_THRESH:print_format=summary -ar 48000 OUTPUT
```

In both passes, replace `I` and `TP` with the values of your row in the pass table. The picture is copied, not re-encoded, and only the first audio stream is kept. Set the audio codec and bit rate if the delivery asks for them. The second pass stays linear only if all four are given, the target `LRA` is not below the source's, and the new level does not push the true peak over `TP`. Otherwise it silently falls back to dynamic, so set `print_format=summary` again and read the normalisation type it reports. The `-ar 48000` is there because dynamic mode upsamples to 192 kHz.

The defaults are I -24 and TP -2, so leaving them out targets neither your platform nor broadcast.

## After any change

Measure the final encoded file again. A lossy encode can lift true peaks above what the master showed.
