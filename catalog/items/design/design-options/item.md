---
name: design-options
description: "Use when you want alternative designs for a page, screen or section and will pick one. Typed only: up to five directions on the same copy and tokens, with one compare page."
argument-hint: "<screen or section, audience, how many options>"
---
# Design options

Brief: $ARGUMENTS

Same copy, same tokens, different layout and art direction. You pick; nothing reaches the product here.

## When to use

- You want new looks or concepts for one page, screen or section.
- A redesign has no agreed direction, or the last proposal was rejected.
- Words cannot settle it and you need to see the options.

## Not for

- A small change inside a direction you have settled on: make it directly.
- Building the chosen direction into the product: plan that as its own task.
- Comparing prompts, models, voices or settings.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | fanout |
| size | 2 to 5 options, one round |
| scope | one page, screen or section |
| roles | none |
| caps | rounds 1, perRun 5, wave 3 |
| cost-line | 5 agent calls |
| gate | plan before fan-out; per-action before paid tool use and before removal |
| isolation | one worktree or one standalone file per builder |

1. **Read first:** design tokens, components, written design rules, earlier approved and rejected choices. Recorded tokens beat generic palette advice.
2. **Freeze what does not change:** one copy deck (approved text, invented text marked sample), one token set, the same data states, widths and themes.
3. **Write the directions before building.** For each: the idea in one sentence, the focal device, the layout system, how each section is treated, what to avoid. A palette swap is not a direction. If two read alike, replace one. Five is the ceiling; more cannot be judged carefully.
4. **Optional sketches** in a design generator: one separate project per direction, or the first style leaks into the rest. Treat output as layout sketches only; it invents labels and numbers and drifts from colour roles.
5. **Gate.** Show the directions, the number of builders, what each owns, what is shared and any cost. Stop for your go.
6. **Build.** First make the small shared base yourself (tokens, theme switch, header and footer) and check it. Each builder's worktree or folder contains it, read-only. Then launch at most three builders at a time, each making its option by hand as a standalone file or temporary route. Every builder gets the same brief: design rules, copy deck, quality bar below, the one file it owns, how to take screenshots, its sketch notes. Keep temporary routes out of production and search indexing. Without subagents, build them one at a time.
7. **Builder self-check:** each looks at its own screenshots, fixes, then reports deviations and weak spots. Never guess a result before the report arrives.
8. **Review every option yourself** in a real browser: 320 px, 375 px and desktop; light and dark where both exist; click the interactions.
9. **Compare page:** thumbnail, idea, what to try, link, what was and was not checked, your recommendation and reason.
10. **You pick.** A mix is built as a new file; originals stay. Record pick, rejects with reasons, and date.

### Quality bar for every option

- One focal point and one primary action in the first view.
- Per section: one heading, about 45 words per text block, one visual idea. Lines of at most about 68 characters.
- Spacing on a grid (multiples of 8 work); nothing almost aligned.
- Both themes designed, not inverted: check fills, blend modes and tinted surfaces.
- A diagram unreadable at 375 px becomes a simpler one plus a list.
- WCAG 2.2 AA: contrast 4.5:1 small text, 3:1 large text and meaningful shapes; visible focus; targets at least 24 by 24 px (aim near 44 for primary); works at 320 px and 200 percent zoom; reduced motion honoured.
- Samples labelled. No invented statistics, testimonials or features. If copy is missing, report the gap instead of writing marketing text.

## Stops

- Before fan-out, and before any paid tool.
- After the compare page: the pick is yours.
- Before removing temporary routes. Round files stay as a frozen record.
- The pick reverses a recorded rule (default theme, art rule): say so and ask.

## Done means

- You picked a direction or rejected all of them, and the reason is written down.
- Each option was opened at the listed widths and themes, or marked not checked.
- Nothing was merged or shipped.
- Lessons go to wrap-up.

## Failure modes

- Full-page captures of the gallery lose fixed overlays and lazy images. Turn lazy loading off on the gallery and look at the capture.
- A preview opened from disk that drops linked CSS. Serve the folder over a local server.
- Porting study text into the product: a later build restyles the real sections.
