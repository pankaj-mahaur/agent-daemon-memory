---
name: caption-pass
description: "Use when a video or voiceover needs subtitles, or the caption text is off: wrong spellings, lines that go by too quickly, lag or missing speech. Keeps it readable with the sound off."
argument-hint: "[audio or video file] [srt|vtt] [burn]"
---
# Caption pass

A recogniser can skip a whole sentence and still hand back a tidy file. The work is finding those gaps, not only fixing spelling.

## When to use

- A finished narration or video needs subtitles.
- A caption file needs checking against the audio.
- The audio was cut after the captions were made.
- Speech you can hear is missing from the transcript.

## Not for

- Repairing the sound. Report the fault with its time.
- Checking the whole render: <<item:contact-sheet>> shows the picture as sampled frames and <<item:loudness-check>> measures the level; then watch it once with sound.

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

1. Fix the input: the final audio revision. Write down its name and duration. All times come from this file. A script or name list helps with spelling; it is not proof of what was said. Say which files you will write, and ask before replacing an existing subtitle or video, or using a paid service.
2. Transcribe with word-level timestamps, using any local or hosted recogniser that gives them.
3. Break the words into cues at pauses first, then by length. Take line length and reading speed from the destination's rule; ask if there is none.
4. List the holes: every stretch with no recognised word, including before the first word and after the last. Start at 1 second or more, and go lower if short answers go missing.
5. Run recognition again on each hole alone with voice activity detection off, since that filter often dropped the speech. Treat the result as a suggestion: on real silence a recogniser can invent words.
6. Keep your hand work in three files beside the draft, never in the generated subtitle, which the next run overwrites:

```text
fix.txt     cue number, then the corrected text, one cue per line
ins.txt     start, end, text for speech the draft missed
holes.tsv   start, end, outcome: inserted, silence, or covered
```

Times stay valid across runs, cue numbers may not. If you transcribe or re-cut the cues again, check that each line of fix.txt still points at the same words.

7. Proofread every cue against the sound: names, numbers, spellings. Keep what the speaker said, even where the script differs. Keep words from another language as that word, in the writing system you chose.
8. Listen to every hole and record its outcome. A slip you can still hear is an audio fault: note its time, do not caption around it.
9. Build the final file in this order: apply fix.txt by the draft's own cue numbers, then add ins.txt by start time, then renumber. Confirm that one corrected cue after an insert still has the right words. Then check the file. For SRT or VTT:

```python
import re, sys
def sec(t):
    s = 0.0
    for part in t.replace(",", ".").split(":"):
        s = s * 60 + float(part)
    return s
pat = r"([\d:]+[.,]\d+) --> ([\d:]+[.,]\d+)"
cues = re.findall(pat, open(sys.argv[1], encoding="utf-8-sig").read())
end, bad = 0.0, 0 if cues else 1
for n, (a, b) in enumerate(cues, 1):
    a, b = sec(a), sec(b)
    if b <= a or a < end or b > float(sys.argv[2]):
        print("cue", n, "start", a, "end", b)
        bad += 1
    end = max(end, b)
print(len(cues), "cues,", bad, "problems")
sys.exit(1 if bad else 0)
```

Run it with the subtitle file and the audio duration in seconds. It catches empty or reversed cues, overlaps and cues past the end. It does not judge words or sync.

10. Play the start, middle, end and every repaired hole, and listen for sync.
11. If the audio is trimmed later, measure the cut on the newest audio, shift every later cue by that amount, review the cues that touch a join, and run the check again. Audio and captions carry the same revision name.
12. Burn in only if asked. Keep captions clear of lower-third graphics and player controls, and look at frames to confirm. If styled captions inside the composition make rendering unstable, burn an ASS file in as a separate pass.

## Stops

- The audio is not final. Say so and wait; a draft made now will drift.
- The recogniser or its model files cannot be read. Check access before blaming the tool.
- Speech cannot be made out. Mark it with its time; do not guess.

## Done means

- Every hole has an outcome and every cue was proofread.
- The check reports no problems and the sync spots were heard.
- Captions and audio share one revision.
- Audible faults still open are listed with times.
- Offer any spelling or setup lesson at wrap-up.

## Failure modes

- Correcting to the script puts words on screen that were never said.
- Reusing times from an older cut shifts everything after the first edit.
- Saying "proofread" after reading the text without playing the audio.
