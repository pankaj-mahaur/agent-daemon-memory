---
name: caption-fix-files
description: "Use when misheard or wrong words in drafted subtitles are fixed by hand and the fixes must be reused on every re-run or render. Gives the fix, insert and gap files with their checks."
---
# Caption fix files

Hand edits made in the generated subtitle are lost on the next run. Keep them in three tab-separated files beside the draft, and look for existing ones before creating any.

## Fill in

- {cue number}: the number exactly as the current draft gives it
- {new text}: the words as spoken; names and figures spelled as in the script
- {reason}: optional note, such as "name"
- {start}: seconds on the final audio
- {end}: seconds, later than the start
- {words}: speech the draft missed
- {outcome}: inserted, silence, covered (a nearby cue has it) or slip (audible fault, left in and reported)
- {suggestion}: what a second recognition run heard in the gap, or empty

## Skeleton

Name the files as suits the project. `<tab>` below is one real tab character.

Fix file, one corrected cue per line:

```text
{cue number}<tab>{new text}<tab>{reason}
```

Insert file, one missed line of speech per row:

```text
{start}<tab>{end}<tab>{words}
```

Gap file, one row per stretch with no caption:

```text
{start}<tab>{end}<tab>{outcome}<tab>{suggestion}
```

Checks before the captions are used:

- Every gap has a row, including before the first word and after the last, and a person listened to it.
- Every "inserted" row has its line in the insert file.
- Insert rows are in time order, none overlaps a cue, none ends after the audio.
- After a new draft, each fix line still points at the same words, because cue numbers can shift.
- After a cut in the audio, times after the cut move back by the removed length. Listen to the cues beside the cut.
