---
name: podcast-episode
description: "Use when preparing, editing or releasing a podcast or other spoken-audio episode: outline, guest brief, safe cuts, mastering check, show notes, chapters and clip picks. You publish."
argument-hint: "[episode topic or recording] [stage]"
---
# Podcast episode

Take one audio episode from outline to a release checklist. The planning conventions here are design choices, not measured results.

## When to use

- A solo or guest episode is being planned, edited or released.
- A raw recording needs a clean cut, notes, chapters and clips.

## Not for

- A video explainer or a short vertical video.
- Only cleaning one voice track, or only captions.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | full |
| scope | one episode |
| roles | none |
| gate | plan on the edit map; per-action for publishing |
| isolation | workspace |

Start at the stage you have. Without a recording, do steps 1 and 2.

1. Outline: one topic, the listener, the one takeaway, timed segments, open and close. Check every factual claim against a source before recording.
2. Guest brief: why them, topics and sample questions, off-limits subjects, recording setup, consent to record and publish, and whether they review it.
3. Keep the raw file untouched. Work on copies and keep each released revision.
4. Transcribe with word timestamps and read it against the outline in sections.
5. Draft the cuts and save them as an edit map, then get the user's decision before rendering.

| File | Read when: |
|---|---|
| references/edit.md | cutting, rendering or checking the master |

6. Render only the approved map and check the master as the reference says.
7. Proofread the transcript against the final audio, with names and numbers checked against the outline. Listen to any stretch the transcriber left empty.
8. Show notes: short summary, what the listener gets, only links actually mentioned, guest details as they approved them.
9. Chapters: first at zero, ascending, titled by what is discussed, times taken from the final file.
10. Clip picks: a few self-contained moments of about 30 to 90 seconds, each with start, end, one claim and why. Do not lift a line out of its context.
11. Release checklist: final file and format, title, description, episode number, cover art, transcript, chapters, guest consent and music rights, links tested. The user uploads and publishes. {issue tracker} can hold the checklist if you use one.
12. Offer drafts for other formats: an article from the transcript, then a post per platform built on one claim each, then a newsletter issue. Hand these to <<item:article-pipeline>> and <<item:crosspost-adapt>>.

## Stops

- No consent from a guest to publish: do not prepare a release file.
- The user has not decided on the edit map: do not render.
- A cut would change what a guest meant: keep it and flag it.
- A claim in the notes was never said or checked: remove it.

## Done means

- The master is checked, with raw length, final length, loudness, peak and spot-check times reported.
- Transcript, notes, chapters and clips all use times from the final audio.
- The raw recording is unchanged.
- A recurring fault (a noisy room, a habit that needs cutting) is offered at wrap-up.

## Failure modes

- Editing from the transcript alone leaves clipped syllables at joins that only listening finds.
- A late trim shifts every chapter and caption after it: move them too.
- Pauses cut so hard that speech sounds rushed.
