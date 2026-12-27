---
name: slide-deck
description: "Use when a pitch, update or talk needs slides, an outline or .pptx must become a web deck, or an HTML deck needs work. Previews styles, builds, and checks five screen sizes."
argument-hint: "[topic, notes or deck file]"
---
# Slide deck

A deck for a stated audience and purpose: one self-contained HTML file, or a slide plan for an office slide tool.

## When to use

- A pitch, team update, talk or workshop is coming, or an outline must become slides.
- A .pptx must move to the web, or an HTML deck needs fixing.

## Not for

- A landing page or website.
- Picking a single chart for data you already have.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | task |
| roles | none |
| gate | plan, review, per-action |
| isolation | none |

1. Start from what the person already has. If it is a working web deck, this is a repair job: keep a copy of the original, run the step 11 check, list the faults, fix the ones agreed on without rewording or restyling unasked, and check again; steps 3 to 8 do not apply. If it is a slide file, step 3 reads it in first. Anything rougher, such as notes or a topic, is written from the outline up.
2. Ask only what you cannot tell from the material: web file or slide plan, why the deck exists, who will see it, what they should do afterwards, how much speaking time or how many slides there is room for, and which parts of the content are still missing or unsettled. Gather the content before any styling.
3. Convert mode: pull text, images and speaker notes in slide order with a .pptx reading library (ask before installing one). Keep notes and assets.
4. Outline one message per slide and put that message in the slide's notes. If you have a deck-strategy reference installed, use its structure patterns. Show the outline and wait.
5. For headlines and flow, take a formula from the routed file.

| Need | File |
|---|---|
| headlines and slide order | Read when: writing headlines or ordering the argument, `references/copy-formulas.md` |

6. Per slide, choose the layout from the slide's job, type size from the content type, colour from the intended feeling, and at most one animation. Break the visual pattern about one third and two thirds through.
7. Settle the look before building it all. A named style or brand guide settles it. Otherwise render one real content slide from the outline in a few clearly different treatments, say what each suits for this audience, and agree on a direction. Remove the trial files unless the person wants them.
Slide plan route: after step 7, give each slide's message, layout, text, visual and notes, hand the plan to the host's document tool, skip steps 8, 9 and the five-size check, and check the rendered pages instead: one per planned slide, nothing clipped or missing. Then do step 12.

8. Build: inline CSS and JS, one `section` per slide, theme values as CSS custom properties, keyboard, click or wheel and touch navigation, a progress indicator, reveal on enter, and a `prefers-reduced-motion` rule. Draw real charts, not boxes posing as bars. Put images in an assets folder only if there are any. Add a print style with one slide per page that forces all revealed content visible and turns animation off.
9. Make each slide hold up on any screen. A slide fills the visible window and never scrolls within itself, so everything on it has to be able to give way: sizes that respond to both window width and height within readable limits, pictures and charts bounded by the space left after the text, and columns that stack when they get cramped. Where a screen is still too tight, reclaim empty space and decoration before making words smaller.
10. Keep density low: the audience should take a slide in at a glance and get back to listening. Give it one main thing, such as a short list, a chart, a picture, a quotation with its source or a code excerpt cut to the lines you will talk about. When content does not fit, split the slide; never shrink below readable size.

11. Check at five screen shapes: the one it will be presented on, a small laptop, a tablet held upright, and a phone both upright and sideways. Use browser automation if you have it. For each slide at each size, compare `scrollHeight` with `clientHeight` and `scrollWidth` with `clientWidth`, check that no child box ends outside the slide, and look at a screenshot: hidden overflow cuts text off without a scrollbar. Check that keys move forward and back. Then print to PDF, check the page count matches the slide count and that every page shows its content.
12. Deliver the file path, style, slide count, where to change theme values and where the notes are.

## Stops

- Content for a slide is missing: ask, or leave a visible gap. Never invent a figure, quote or testimonial.
- The outline is not agreed: do not build.
- Any of the five sizes overflows, or a slide carries two messages: not done.

## Done means

- One message per slide, written in its notes.
- All five sizes and the print check pass (slide plan: the rendered pages pass).
- Contrast is readable, images have alt text, reading order follows the screen, nothing is shown by colour alone.
- What you learned about this audience or style was offered at wrap-up.

## Failure modes

- A style declaration with a syntax mistake is dropped without any message. When a size or offset seems to have no effect, inspect the computed style.
- A fixed-height box that looks right on your screen clips on a short one.
- The template look: purple gradient, a default sans as the whole voice, walls of bullets.
