---
name: ui-build
description: "Use when you want a page, screen or component designed and built, redesigned or copied from a reference, or one looks ugly or cluttered. Checked by screenshots in a real browser; typed only."
argument-hint: "[page or component, and any reference]"
---
# UI build: judged by eye, checked in a browser

## Work mode (read first)

This recipe's default work mode: auto.

Call the `memory_mode` tool (get) once, before anything else. Act only on a mode the user set: its answer says "set by you". A mode it says is "from your prompt" was only noticed in a prompt: it is a suggestion, offer it in one line and do not act on it. A mode it says was "set by the agent" counts only if it holds you back more (plan-only, read-only, guided, part-by-part, step-through); anything else from the tool is a suggestion too. If the tool is missing, run on the default above and say so.

The stricter mode wins (strictest first: read-only > guided > plan-only > step-through > part-by-part, loop and parallel (equal) > nonstop; commit-each and ship hold nothing back). The default never loosens a mode the user set, and a mode the user set never loosens the default.

Your reply's first line states the active mode and where it came from, for example: `Mode: read-only (from the preset default)`.

One-word override: when the arguments start with `mode:<name>` and <name> is one of plan-only, read-only, guided, part-by-part, step-through, apply that mode to this run only, never looser than the above. Never commit-each, ship or nonstop: those say the user asked to commit, push or never wait, and an argument can't say that for them. It is not saved, so it ends with the run.

No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.

Input: $ARGUMENTS

## When to use

- The thing being delivered is something people look at: a new page, a component, a redesign or a copy of a reference.
- A screen looks cramped, flat or untrustworthy and needs a real design.

## Not for

- Matching design frames section by section: <<item:figma-page>>.
- Small fixes from screenshots: <<item:nudge-loop>>.
- A thin form on top of new backend work: build the feature, with the UI as one slice.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one page or component; 2 to 4 directions |
| scope | the named surface only |
| roles | none |
| gate | plan at the direction pick; part at each screenshot round |
| isolation | none |

1. **Survey** the tokens, components, layout primitives and breakpoints already there. Done when you know what to reuse.
2. **Direction.** Offer 2 to 4 directions and recommend one; for a copy, first compare the reference's wrapper, nesting, spacing and type scale layer by layer. Where the reference and the design system disagree, ask which wins. Check the drafts with <<item:anti-generic-ui-checklist>> and drop or rework a generic one. **You pick.**
3. **Build** section by section with real copy and every state (loading, empty, error, long text). Use system tokens before one-off values; a one-off stays only when no token looks the same. In themes edited by non-developers, keep colours and sizes editable. A visual change changes no logic.
4. **Look.** Open it at phone width (about 375 px) and desktop, in light and dark if both exist, and screenshot each. Run the same checklist on the screenshots. Fix overflow, clipped text and unstyled elements. Demo data added to fill a screen is removed afterwards.
5. **Accessibility.** Measure contrast on the rendered background, including photos and gradients; check focus order, labels and reduced motion. Aim at WCAG AA.
6. **Review** the diff for correctness and scope until nothing of medium weight or worse remains.
7. **Your eyes.** Retake both widths after the last change, then show them and apply corrections as said, one round at a time, until you say it is right. For a check on your own phone, a temporary tunnel link helps; restart the dev server first and close the link after.
8. **Close** with a short summary and a suggested commit message.

## Stops

- The direction pick and the final screenshots are always yours.
- Reference against design system: ask.
- A tunnel or public link exposes your machine: ask before opening one.

## Done means

You have seen both widths and accepted them, contrast passes on the real backgrounds, and nothing outside the asked surface changed. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Claiming a match from the code. Compare screenshots side by side.
- A style class that does nothing: the build passes, so read the computed style.
- A replaced image still cached because the stylesheet that names it did not bust it.
- Fixed pixel or viewport heights that break on a short phone screen.
- Flourishes nobody asked for. Offer them in one line instead.
