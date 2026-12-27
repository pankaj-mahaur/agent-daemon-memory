---
name: voice-settings-by-style
description: "Use when a synthetic voice sounds flat, erratic or off-style and you need starting values for stability, similarity, style and speed. A dated table for ElevenLabs models."
---
# Voice settings by style

Read when: you are choosing text-to-speech slider values for a particular kind of read.

Last checked: 2026-12-24, ElevenLabs. A row older than 90 days is opened at its source first. Other providers use other scales: do not carry numbers across.

Use a generated or cloned voice only with the speaker's consent, and disclose it where listeners or a platform expect that: see the synthetic media disclosure and consent rule. Never present a generated testimonial as a real person's experience.

## Vendor facts

| Setting (API name) | Default | What moving it does |
|---|---|---|
| `stability` | 0.5 | lower: wider emotion, can turn odd; very high: monotone |
| `similarity_boost` | 0.75 | higher: closer to the source voice; with poor source audio it also copies noise |
| `style` | 0 | amplifies the speaker's style; adds latency, slightly less stable; vendor advises 0 |
| `speed` | 1.0 | range 0.7 to 1.2; the extremes can cost quality |
| `use_speaker_boost` | true | subtle gain in likeness, more latency |

Which models take what:

| Model | Sliders that apply, and how to use the rows below |
|---|---|
| `eleven_multilingual_v2` | the starting points below are written for this one |
| Eleven v4 | stability and similarity; clone strength for professional clones; no style or speed. Try only those two settings, as untested starting points; handle pace and style in the script |
| Eleven v3 | stability; no similarity, speed or speaker boost. Try only the stability value, untested; handle pace in the script |

## Starting points by read

These are reasoned from what each setting does, not vendor values and not measured results. Leave a slider at its default unless the row moves it. Change one at a time and keep the same sentence for comparison.

| Kind of read | Move from the defaults | Leave alone or watch |
|---|---|---|
| Casual testimonial or social read | stability 0.40 to 0.50; similarity 0.70 to 0.80 | style 0, up to 0.30 only if flat |
| Explainer or tutorial narration | stability 0.50 to 0.65; speed 0.95 to 1.0 | style 0 |
| Long-form reading | stability 0.60 to 0.75 | speed 1.0, style 0 |
| Energetic promo | stability 0.30 to 0.45; speed 1.0 to 1.1 | style 0 |
| Calm or serious notice | stability 0.65 to 0.75; speed 0.90 to 0.95 | style 0 |

## Tuning order

| Symptom | Try |
|---|---|
| flat, reads like a list | stability down by 0.1; then punctuate the script for the pauses you want |
| swings between takes, odd emphasis | stability up by 0.1; style back to 0 |
| hiss or room sound in the output | similarity down, or clone again from cleaner audio |
| does not sound like the source | similarity up; a better source sample matters more than the slider |
| wrong length for the slot | cut or add words before touching speed |

The costly trap is tuning sliders against a bad source sample. If two settings changes do not help, listen to the sample.
