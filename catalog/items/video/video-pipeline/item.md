---
name: video-pipeline
description: "Use when a topic, idea, episode or long fact-heavy draft has to become an upload-ready video: claim table, voiceover, proof on screen, render and upload pack, with approvals and a spend gate."
argument-hint: "[topic, series or draft] [length]"
---
# Video pipeline

Topic: $ARGUMENTS

Each phase leaves a file the next one reads. The user approves the plan, the script with its costs and the draft cut, and does the publishing.

## When to use

- A bare topic or idea that has to end as a video ready to upload, with cover and metadata.
- A recurring episode, including one borrowing a reference series' structure.
- A long fact-heavy video that needs proof on screen, a talking-head draft that drags, or screenshot notes on an edit.

## Not for

- Only a thumbnail or only captions.
- A short video introducing an app or product, made of generated assets. Use <<item:ai-explainer-video>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | follows the length asked, about 1 minute if unsaid |
| scope | one video |
| roles | none |
| gate | plan (plan, script), review (draft cut); per-action for anything paid |
| isolation | a folder per video |

| File | Read when: |
|---|---|
| references/stages.md | you start the run, or a change is asked for after a stage is done |
| references/long-form.md | the video runs 8 to 20 minutes, or review notes on an edit come back |

Run the steps below in order, each only when what it builds on exists. A change goes back to the earliest step it touches, and what follows is redone: changed audio means new timing and captions. Two linked items go deeper, <<item:proof-script>> on sourcing and writing, <<item:proof-led-edit-rules>> on the edit. If one is not installed, the steps here are enough.

1. Settle only the gaps, in one message: subject, audience, length and shape, destination, presenter or voice only, whose voice and face, language, reviewer, money ceiling. Voice and likeness come first: the user's own, someone's with recorded permission, or a stock one disclosed as synthetic. Having a voice id is not permission. Give the video its own folder and save the answers there, assumptions marked.
2. If the subject is open, choose it: fix a date window, skip what an earlier episode covered unless it changed (then call it an update), and score each candidate on how much changed, novelty, usefulness to this audience, proof and whether it can be shown. A round-up takes three or four items tied by one idea.
3. Research into a claim table, one row per claim: statement, first-hand source and link, date, whether people can use it yet, limits. Cut what you cannot prove. Finding and confirming sources is covered in <<item:proof-script>>.
4. Plan on one page: the promise in one sentence, audience, length, proof types and expected paid steps; for a long video, the chapter plan too. Plan approval: wait for a yes.
5. Write the script, noting beside each factual line the picture that proves it. A short makes one point and ends on one clear action; a long video opens on the consequence and shows evidence before comment. Read a paragraph aloud against a clock to see how many words fit. Openings, chapters and speaking pace are in <<item:proof-script>>.
6. Do a separate critic pass, or ask a second agent, with the lines to cut listed in <<item:proof-script>>. At the least, reject a line that drops the doubt or implies hands-on use that never happened. Read it aloud.
7. Script gate. Show the script with a free placeholder still per beat, timings marked as guesses, and each paid call with its cost or count. Spend nothing before a yes. Use <<item:spend-guard>> for billed jobs. If it will not fit the ceiling, ask before shrinking.
8. Voice one paragraph, time it, tune pace, then generate the whole script once and later only changed lines. Presenter footage comes from the final audio, so a changed line means a new take.
9. Gather pictures: official page, documentation or paper, official demo, original post, newsroom, else a citation card you build. Log origin, licence and credit for every file. No clips of unknown licence; do not get around a site that refuses automated access. A rebuilt post says it is rebuilt.
10. Assemble. Give header, proof, presenter, captions and source tag their own areas. If text does not fit, change the layout before shrinking type. The picture matches the sentence being said. The pace of major picture changes depends on the format: every 0.8 to 1.8 seconds in a short vertical video, every 3 to 7 in a long horizontal one. These are starting points; the other numbers per format are in <<item:proof-led-edit-rules>>. Add captions before review.
11. Cut gate. Run the tool's checks and view frames from the start, first graphic, first source, a diagram, a caption-heavy part, the end and every reported fault. Look for leftover labels, a covered face, clipped text, an old layer still on. Show a preview, list stand-ins, wait. After changes, recheck those moments before a full re-render.
12. Render one heavy job at a time, detached so a closed terminal does not kill it. Probe length, size, codecs, resolution and frame rate, view the same frames in the final file, and read the log to confirm which encoder ran.
13. Pack: thumbnail (1280 x 720 for long video, lettering set locally so spelling is exact, face clear), title, description, sources, credits. The user publishes.

## Stops

- No yes at an approval: stop with the files so far.
- A paid job fails: check whether it was charged. Not charged: retry once, then ask. Charged, or you cannot tell: ask before any retry.
- Permission for a voice or face is missing: use a disclosed stock one or stop.

## Done means

- The report gives the file path, length, stand-ins, failed or skipped checks, licences, and spoken figures matched to the claim table.
- The upload pack exists; nothing was published.
- Offer template gaps and lessons at wrap-up.

## Failure modes

- Paying for voice or presenter before the script is approved.
- A wrong voice or face judged by file name. Check the actual request record, then regenerate and say so.
- A render killed as stuck only because it prints no progress.
- A borrowed series copies the host's face, voice, footage, mark or title. Rhythm and layout are the limit.
