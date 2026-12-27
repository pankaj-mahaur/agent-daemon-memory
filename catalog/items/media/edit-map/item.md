---
name: edit-map
description: "Use when ums, retakes and asides need cutting from a talk, podcast, interview or voiceover and you approve the cut list before rendering. A sheet of timestamps with reason and risk."
---
# Edit map for a recording

The plan a person approves before anything is rendered. It installs as a new file at `docs/templates/edit-map.md`; copy the block for each recording. Keep the source audio untouched and save every revision under a new number.

## Fill in

- {source file}, {duration} in seconds, {sample rate}, {channels}, {language}
- {revision}: 1, then 2, and so on
- {crossfade ms}: 12 unless you hear a reason to change it

## Skeleton

```json
{
  "source": "{source file}", "duration": {duration}, "sample_rate": {sample rate},
  "channels": {channels}, "language": "{language}", "revision": {revision},
  "crossfade_ms": {crossfade ms},
  "cuts": [
    {
      "start": 14.20, "end": 17.85, "type": "repeat", "join": "quiet", "risk": "low", "approved": false,
      "reason": "earlier try of this line; later kept"
    }
  ],
  "ambiguous": [
    {
      "start": 40.10, "end": 42.00, "question": "editor note, or part of the script?"
    }
  ],
  "needs_rerecord": [
    {
      "start": 71.30, "end": 73.00, "why": "wrong figure inside the only take"
    }
  ]
}
```

## Rules for an entry

- Find entries by comparing a transcript with word timestamps against the planned script, chunk by chunk. Without a script, read the transcript for restarts and asides.
- `type`: repeat, filler, aside or failed-take. `join`: quiet or crossfade.
- Times are seconds on the original, uncut timeline, two decimals. Sort cuts, no overlaps, never renumber after earlier cuts.
- Of several clean tries keep the latest. If an earlier one is better, say why in the reason.
- Start the cut from the end of the last kept word and put both edges in measured quiet. The next word's start time clips breaths and first sounds.
- Inside running speech with no quiet, cut at the quietest instant, set `join` to crossfade with an equal-power fade and mark the risk high.
- Risk high: join inside running speech, a sound may clip, a needed word goes with the cut, or note versus content is unclear. Medium: only a short pause, or takes that differ in wording. Low: both edges in clear quiet.
- The reason quotes a few words at the join, so a person can find it. "Stumble" alone cannot be checked.
- An unclear aside goes under `ambiguous`, not into `cuts`.

## Before and after

Stop for approval. Show the count per type, the three or four joins most likely to sound wrong and every ambiguous note. Render only entries with `approved: true`, then listen to each high-risk join and compare raw and final duration.

The costly trap: times taken from a denoised or trimmed copy whose timeline differs from the original. Every later cut drifts.
