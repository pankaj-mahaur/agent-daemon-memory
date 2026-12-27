---
name: ffmpeg-cookbook
description: "Use when you want to cut, join, compress, convert or resize video or audio from the terminal: extract audio or frames, make a vertical copy or GIF, burn captions, even out volume, fix errors."
---
# FFmpeg cookbook

Commands for you to run. Work on copies, write to a new file name, and probe the result against the target. Input options go before their `-i`; output options go before the output name. Loops and quoting are bash.

## Probe first

```text
ffprobe -v error -show_entries format=duration:stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,sample_rate -of json in.mp4
```

Fails when: you read duration from a stream and some containers leave it empty. Use the `format` value.

## Trim and batch cut

```text
ffmpeg -ss 00:01:10 -i in.mp4 -t 20 -c:a aac -c:v libx264 -crf 18 cut.mp4
ffmpeg -ss 00:01:10 -i in.mp4 -t 20 -c copy rough.mp4
```

The first is accurate. The second is instant and lossless but can only start on a keyframe, so the start may be early, frozen or blank. With `-ss` before `-i`, an output `-to` counts from the new zero, so prefer `-t`.

A list file `segments.txt` with one `from upto clipname` row each, times on the source clock:

```text
mkdir -p parts
while read -r from upto clip || [ -n "$from" ]; do
  ffmpeg -hide_banner -nostdin -ss "$from" -to "$upto" -i source.mov -c:v libx264 -crf 19 -c:a aac -n "parts/$clip.mp4"
done < segments.txt
```

Fails when: `-nostdin` is missing and ffmpeg eats the rest of the list. Afterwards compare the number of clips with the number of rows.

## Join

Same codec, size, pixel format, frame rate, time base and audio layout: list `file 'a.mp4'` lines and copy.

```text
ffmpeg -f concat -safe 0 -i parts.txt -c copy joined.mp4
```

Parts differ: re-encode through the concat filter. Each input is fitted inside the frame and padded, not stretched; the same `scale` and `pad` pair fits any picture into any box.

```text
ffmpeg -i a.mp4 -i b.mp4 -filter_complex '[0:v]scale=w=1920:h=1080:force_original_aspect_ratio=decrease,pad=w=1920:h=1080:x=(ow-iw)/2:y=(oh-ih)/2,setsar=1,fps=30[v0];[1:v]scale=w=1920:h=1080:force_original_aspect_ratio=decrease,pad=w=1920:h=1080:x=(ow-iw)/2:y=(oh-ih)/2,setsar=1,fps=30[v1];[v0][0:a][v1][1:a]concat=n=2:v=1:a=1[v][a]' -map "[v]" -map "[a]" joined.mp4
```

Fails when: one input has no audio, or a listed path contains a quote.

## Reframe to vertical

Three ways to get 1080 by 1920 from a wide source: cut the sides, add bars, or lay the picture over a blurred copy of itself. Only the first loses picture.

```text
ffmpeg -i wide.mov -c:a copy -vf 'crop=w=2*floor(ih*9/32):h=ih,scale=w=1080:h=1920,setsar=1' tall-cut.mp4
ffmpeg -i wide.mov -c:a copy -vf 'scale=w=1080:h=-2,pad=h=1920:w=1080:y=(oh-ih)/2,setsar=1' tall-bars.mp4
ffmpeg -i wide.mov -c:a copy -filter_complex 'split[back][front];[back]scale=h=1920:w=-2,crop=1080:1920,gblur=sigma=25[b];[front]scale=1080:-2[f];[b][f]overlay=y=(H-h)/2,setsar=1' tall-blur.mp4
```

Fails when: the subject is off centre. Add `x=` to `crop`. When computing one side, use `-2` to keep it even.

## Web delivery, quality and proxy

```text
ffmpeg -i master.mov -c:v libx264 -preset slow -crf 21 -pix_fmt yuv420p -c:a aac -movflags +faststart web.mp4
ffmpeg -i master.mov -c:v libx264 -crf 30 -preset veryfast -vf scale=w=854:h=-2 -c:a aac draft-proxy.mp4
```

Lower CRF means better and bigger: about 18 looks near lossless, 23 is the x264 default. A slower preset gives a smaller file for more time. CRF numbers do not carry across codecs. Edit with proxies, render from originals.

A hardware encoder can be listed by `ffmpeg -encoders` and still fail here. Test a short clip and fall back to `libx264`.

## Speed

```text
ffmpeg -i talk.mov -filter_complex '[0:a]atempo=1.5[a];[0:v]setpts=PTS/1.5,fps=30[v]' -map "[v]" -map "[a]" quicker.mp4
```

Change both or audio drifts. Outside 0.5 to 2.0, chain `atempo` steps: above 2 it skips samples.

## Audio and loudness

Speech for transcription, then a replaced soundtrack:

```text
ffmpeg -i master.mov -map 0:a:0 -ar 16000 -ac 1 speech.wav
ffmpeg -i master.mov -i bed.wav -c:v copy -map 0:v:0 -map 1:a:0 -shortest rescored.mp4
```

Loudness takes two passes. The first only measures:

```text
ffmpeg -nostats -i master.mov -map 0:a:0 -af loudnorm=print_format=json:TP=-2:I=-14 -f null -
```

Put its `input_i`, `input_tp`, `input_lra`, `input_thresh` and `target_offset` values into the second:

```text
ffmpeg -i master.mov -c:v copy -ar 48000 -af 'loudnorm=linear=true:I=-14:TP=-2:measured_thresh=M_THRESH:measured_I=M_I:measured_LRA=M_LRA:measured_TP=M_TP:offset=OFFSET' level.mp4
```

The -14 is an example: take the real target from the platform. `-ar` matters because loudnorm can upsample to 192 kHz. Fails when: one pass pumps; or linear mode is impossible (target range below the source's, or the gain would break the peak limit) and it silently goes dynamic. Add `print_format=json` to the second pass and read `normalization_type`.

## Subtitles

```text
ffmpeg -i in.mp4 -vf subtitles=subs.srt -c:a copy burned.mp4
ffmpeg -i in.mp4 -i subs.srt -map 0 -map 1 -c copy -c:s mov_text soft.mp4
```

Burning in needs a build with libass and re-encodes. Fails when: the path has colons, quotes or backslashes (run from its folder with a plain name), a font is missing, or you trimmed the video and not the subtitle times.

## GIF

```text
ffmpeg -ss 5 -t 4 -i in.mp4 -vf 'fps=12,scale=480:-2:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse' out.gif
```

Fails when: no palette (banding), or it is long (size grows fast).

## Find silence and scene changes

```text
ffmpeg -nostats -i talk.mov -af silencedetect=n=-35dB:d=1.5 -vn -f null - 2> quiet.log
ffmpeg -nostats -i talk.mov -vf 'select=gt(scene\,0.35),showinfo' -fps_mode vfr -an -f null - 2> shots.log
```

Read the times from the log. Both only suggest cuts. Older builds use `-vsync vfr`.

## Frames

```text
ffmpeg -ss 12 -i in.mp4 -frames:v 1 frame.png
ffmpeg -i in.mp4 -vf fps=1/10 every10s-%04d.png
ffmpeg -framerate 24 -i frames/%04d.png -c:v libx264 -pix_fmt yuv420p seq.mp4
```

Fails when: the images have an odd width or height.

## Error decoder

| Message | Usual cause |
|---|---|
| not divisible by 2 | odd width or height; scale with `-2` |
| moov atom not found | unfinished or truncated file |
| Non-monotonic DTS | copy concat of unlike parts; re-encode |
| Unknown encoder | this build lacks it |
| Invalid data found | damaged file or wrong format |
| matches no streams | stream absent; `-map 0:a?` makes it optional |
| no audio in output | filtered output was mapped, audio was not |
