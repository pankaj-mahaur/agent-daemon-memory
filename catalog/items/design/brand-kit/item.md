---
name: brand-kit
description: "Use when a new product needs a brand identity from a brief: directions to pick from, a tested palette, type, voice, a guidelines document, tokens and an asset list, with stops for your choices."
argument-hint: "[brief or brief file]"
---
# Brand kit

Brief: $ARGUMENTS

From a brief to a kit you can hand to whoever builds the product: a direction you chose, colours that pass contrast, licensed fonts, a voice, logo rules, one guidelines document and tokens that agree with it.

## When to use

- A new product or line needs look and voice decided together.
- There are scattered colours and fonts and no written source for them.

## Not for

- Only a logo concept: <<item:logo-direction>>.
- Only token files or theme code from values already decided: generate them directly, without this kit.
- Only working out how someone already writes: <<item:voice-profile>>.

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

1. Search the project for existing guidelines, token files, logo files and a voice profile. Keep what is there unless the user wants it replaced.
2. Write the brief and get it agreed: what is offered, the audience, what they should feel, personality in three or four words, competitors, fixed constraints (name, colours, fonts) and where the brand appears. Unknown stays marked unknown.
3. Offer three directions that differ in idea, not in shade: a name, the idea, palette mood, type feel and why it suits this audience. Wait for the user's pick.
4. Build the palette. Give each colour a role and name the pairs that will really be used, foreground on ground, dark grounds included. Compute each ratio with the WCAG formula or a checker, never by eye: 4.5:1 for normal text, 3:1 for large text and interface parts. When a pair fails, change the colour, not the threshold.
5. Choose heading and body families with fallbacks and one modular scale. Record each font's licence and whether it covers web and app embedding.
6. Set voice and messaging from `references/voice-and-messaging.md`.
7. Write logo rules: variants, clear space, minimum size, grounds, do and don't. This draws no logo.
8. Write the guidelines from <<item:brand-guidelines>>, showing the diff first when a file exists.
9. Generate tokens from that document: one data file, plus CSS variables or a theme config, with one token for each quick reference and palette row. Then compare every value with the document.
10. List assets with export size and whether it exists: SVG logo, favicon 32 px, touch icon 180, app icon 1024, avatar 400, link preview 1200 by 630, square post 1080, story 1080 by 1920. Platform sizes change, so check current platform help. Audit any existing assets against the document.

| File | Read when: |
|---|---|
| references/voice-and-messaging.md | you reach step 6 |

## Stops

- The brief is not agreed, or no direction is picked: do not choose for the user.
- A font has no licence you can point to.
- An existing guideline or token file would be overwritten: show it and ask.
- A fact is missing, such as a proof point: mark the gap and do not invent audience facts, testimonials or numbers.

## Done means

- Three directions with reasons, and the user's pick recorded.
- Every colour has a role, and every used pair a computed ratio and pass or fail.
- Guidelines and tokens agree value for value.
- The missing things are listed, such as logo files and licences, and legal clearance of name and mark is named as a separate check.
- Lessons about this brand or its owner's taste were offered at wrap-up.

## Failure modes

- Three recolours of one idea presented as three directions.
- A direction that copies a named competitor's look.
- Contrast passed on a white swatch while the text sits on a tint or photo.
- Tokens edited by hand, so the document quietly becomes wrong.
