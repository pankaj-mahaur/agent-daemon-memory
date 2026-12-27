# Mixing with ffmpeg

Read when: you mix or measure from the command line.

Check an option on the installed build before relying on it, for example with `ffmpeg -h filter=loudnorm`.

## Measure

```text
ffmpeg -i in.wav -af ebur128=peak=true -f null -
ffmpeg -i in.wav -af silencedetect=noise=-40dB:d=1 -f null -
ffmpeg -i in.wav -af volumedetect -f null -
```

The first prints integrated loudness, range and true peak.

## Carve and duck

Inputs: 0 is the voice, 1 is the music. The numbers are starting values. Replace 12 with the picture length in seconds.

Save the filter graph as `mix.txt`:

```text
[0:a]aformat=channel_layouts=stereo,apad=whole_dur=12,asplit=2[v][key];
[1:a]volume=-12dB,equalizer=f=2000:t=q:w=0.7:g=-3[bed];
[bed][key]sidechaincompress=threshold=0.03:ratio=4:attack=20:release=400[duck];
[v][duck]amix=inputs=2:duration=first:normalize=0[m]
```

Then run it. The `-/filter_complex` form reads the graph from a file and needs ffmpeg 7.0 or later:

```text
ffmpeg -i voice.wav -i music.wav -/filter_complex mix.txt -map "[m]" mix.wav
```

The voice is made stereo so a mono take does not fold the music to mono, and padded so the mix does not stop at the last word. Music shorter than the picture leaves a silent tail: use a longer track.

Without `normalize=0`, `amix` scales the inputs down and your levels shift.

## Loudness in two passes

Replace the targets with the platform's values. Pass one only measures:

```text
ffmpeg -hide_banner -i mix.wav -vn -af loudnorm=print_format=json:TP=-1.5:I=-16 -f null -
```

Pass two feeds those results back and keeps the picture:

```text
ffmpeg -i video.mp4 -i mix.wav -map 0:v -map 1:a -c:v copy -af loudnorm=linear=true:print_format=summary:TP=-1.5:I=-16:offset=E:measured_I=A:measured_thresh=D:measured_LRA=C:measured_TP=B -ar 48000 out.mp4
```

A to E are `input_i`, `input_tp`, `input_lra`, `input_thresh` and `target_offset` from pass one.

Read the summary of pass two. If the normalisation type says dynamic, the filter could not apply one fixed gain (usually the peak or range target was too tight) and may pump. Limit the stray peak or raise the range target, then run again. Keep `-ar`: the filter can otherwise leave a very high sample rate.
