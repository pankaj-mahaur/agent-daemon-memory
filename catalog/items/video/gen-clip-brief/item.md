---
name: gen-clip-brief
description: "Use when someone wants an AI video, clip or talking presenter and the request is still vague. Sorts the kind, settles consent and cost, and returns a short brief to approve."
argument-hint: "[what the clip is for]"
---
# Brief a generated video before making it

Settle what is being made before any generator runs. A retake costs money; a changed brief costs a sentence.

## When to use

- A generated clip is asked for and the details are loose.
- A spoken presenter video needs script, voice and face agreed.
- It is unclear which kind of generation the job needs.

## Not for

- Writing the detailed shot or image prompt. This hands over to that.
- Producing and editing a whole video. For a narrated explainer built from generated assets, hand the approved brief to ai-explainer-video.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | light |
| scope | brief |
| roles | none |
| gate | review, per-action |
| isolation | none |

1. Read the project's brand, character and media notes if there are any. Do not write from memory what a file already states.
2. Sort the job:
   - still image: the prompt goes to <<item:image-prompt-director>>;
   - moving shot with no lip sync: the prompt goes to <<item:video-prompt-director>>;
   - person speaking to camera: brief it here as script, voice and face, the prompt going to a presenter or ad-video director if you have one.
3. Ask only for what is missing: what the clip is for, where it plays, length and frame shape, subject, product, setting, framing, and the reference images or recordings that may be used.
4. For any real face, voice or likeness, record who consented and for what use. Note the disclosure the destination requires for synthetic media. A real person who has not agreed is a stop, not a note.
5. For a speaking clip, size the script first. About 2.5 words per second is a starting estimate (30 seconds, about 75 words). Read it aloud with a timer; the reading wins. Open on the point, not a greeting.
6. Check the model's current limits (length, ratios, reference inputs, licence for commercial use) and price in its own documentation; they change often. The figures in the brief come from there.
7. For more than one shot, write a numbered storyboard, one line per shot with what is seen and said. Get it approved before any paid video.
8. Show the brief and wait for the person to approve it. For a small change to a clip the person has seen and accepted, restate the one change and go on.

```text
For: <purpose and where it plays>
Kind: <still | moving shot | speaking presenter>
Length and frame: <seconds, ratio>
Subject and product: <what must stay identical, with the reference file>
Setting and framing: <place, shot size, light>
Script and voice: <words and voice, or none>
Consent and disclosure: <who agreed, what label, or not needed>
Must not appear: <list>
Model and estimated cost: <name, price per take, takes allowed, total>
Run rules: <one take first, checked against this brief; log each run>
```

9. Hand over the approved brief, any storyboard and the reference files. The chosen director writes the prompt.
10. Before the first paid run, show the expected total and wait. Run one take, say which lines of the brief it missed, and only then make more. Give each run one log line: model, seed if offered, cost, keep or reject, and why.

## Stops

- The person has not yet said yes to the brief, or to the storyboard for more than one shot.
- A likeness or voice without consent.
- Cost not shown or not accepted.
- A licence that does not allow the intended use.

## Done means

- The brief is approved and names its kind.
- The prompt writer received the brief, any storyboard and the reference files.
- Each run made has its log line.
- Offer any prompt or model lesson at wrap-up.

## Failure modes

- A long prompt written for the wrong kind of job.
- Identity held only by words when the model accepts a reference image, or only by the image with nothing saying what must not change.
- Several takes queued before the first one was looked at.
- Praise words such as "stunning" where a visible detail, a light direction or an action was needed.
