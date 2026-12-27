---
name: gen-model-notes
description: "Use when choosing an image, video, speech or sound model, or setting its parameters. Job-based picks, iteration order and a card to fill and date."
---
# Generation model notes

How to pick a media generation model and what to check before trusting a setting. Model names and limits go stale fast: read them on the provider's own page and date what you record.

## Pick by job

| Job | Look for | The trap |
|---|---|---|
| Draft stills | low price per image, fast | judging final quality from a draft model |
| Final stills | text rendering, reference consistency | assuming a draft prompt gives the same picture |
| Image editing | keeps untouched areas | re-generating when an edit would do |
| Text to video | duration and aspect you need | little control over the first frame |
| Image to video | start frame, optional end frame | prompting the scene again instead of the motion |
| Video with sound | native audio | unwanted music or speech in the clip |
| Talking head | true lip sync to your audio file | a "face reference" feature that only puts a person in a scene |
| Speech | your language, character limit | tags or markup the model reads aloud or ignores |
| Sound for silent video | takes video as input | a text-only sound model cannot follow the picture |

## Before you call a model

- Read the live parameter schema. Do not carry a setting name from another model.
- Common knobs: size or aspect ratio, number of outputs, duration, seed, guidance strength.
- Check the duration and size pairs; a higher resolution can force one clip length.
- Price the run first, and smoke test one output (<<item:media-spend-plan>>).
- Check the licence for your use. Open weights or a paid plan does not prove commercial rights.

Before you submit, check each of these against the model's rule:

- Size and aspect ratio are among the allowed values.
- Width and height divide by the number the model requires.
- Frame count matches duration times frame rate and follows the model's frame rule (some want a multiple plus one).
- Duration is within the cap.
- Input files are an accepted type and size, and are already uploaded.

## Iterate in this order

1. Draft the prompt on a cheap, fast model.
2. For video, make the still first and animate it: a start frame controls more than words.
3. Move to the better model for the keeper, and expect to adjust the prompt again.
4. Keep video prompts short and about movement and camera.
5. A bad result from a good prompt: change the seed once before rewriting.
6. Add readable text afterwards as an overlay.

Record model id, settings and seed with each keeper. A seed helps only where the model supports it, and not across versions.

## Jobs run later

Video is often asynchronous: submit, poll the status, fetch the result, cancel if the input was wrong. Save the job id at submit time, so a lost session does not mean paying twice. Download at once; hosts delete results.

## Official pages

Open these in a browser for current model ids, limits and shutdown dates. Licence and price are not covered here; read them on the provider's pages before use.

```print
https://aistudio.google.com/docs/deprecations
https://aistudio.google.com/docs/omni
https://elevenlabs.io/docs/overview/models
```

Google image output carries a SynthID watermark. The Veo 3.1 preview ids were shut down on 2026-10-22; old code and old guides still name them.

## Your own card

Copy one per model you use. Leave a field blank rather than filling it from memory, and recheck a card older than 90 days.

```text
Model id:
Job class:
Good at:
Bad at:
Inputs accepted:
Max duration / size:
Price unit:
Licence for commercial use:
Official page:
Checked on:
```
