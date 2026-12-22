---
name: ui-build
description: "Build a page or component to a chosen design direction, check it in a real browser at phone and desktop width, run an accessibility pass, then iterate on your corrections. Typed only."
argument-hint: "[page or component, and any reference]"
disable-model-invocation: true
---
# UI build: look at it, then ask you

## Work mode (read first)

This recipe's default work mode: auto.

Call the `memory_mode` tool (get) once, before anything else. Act only on a mode the user set: its answer says "set by you". A mode it says is "from your prompt" was only noticed in a prompt: it is a suggestion, offer it in one line and do not act on it. A mode it says was "set by the agent" counts only if it holds you back more (plan-only, read-only, guided, part-by-part, step-through); anything else from the tool is a suggestion too. If the tool is missing, run on the default above and say so.

The stricter mode wins (strictest first: read-only > guided > plan-only > step-through > part-by-part, loop and parallel (equal) > nonstop; commit-each and ship hold nothing back). The default never loosens a mode the user set, and a mode the user set never loosens the default.

Your reply's first line states the active mode and where it came from, for example: `Mode: read-only (from the preset default)`.

One-word override: when the arguments start with `mode:<name>` and <name> is one of plan-only, read-only, guided, part-by-part, step-through, apply that mode to this run only, never looser than the above. Never commit-each, ship or nonstop: those say the user asked to commit, push or never wait, and an argument can't say that for them. It is not saved, so it ends with the run.

No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.

Target: $ARGUMENTS

**Use when** the main deliverable is something people look at: a page, a component, a redesign, or a clone of a reference.
**Not when** the UI is a thin form on top of new backend work. Build that as a feature, with the UI as one slice of it.

## Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Understand | Survey the existing tokens, components, layout primitives and breakpoints | You know what to reuse |
| 2 | Direction | Offer 2 to 4 directions with one recommended. For a clone, diff the reference first: wrapper, nesting, spacing, type scale. Check the options against the project's design system | **You pick** |
| 3 | Build | Section by section, using system tokens before arbitrary values; keep purely visual work purely visual (no logic changes) | Renders with real content, all states present |
| 4 | Look at it | Open it in a browser check: phone width and desktop, light and dark if the project has both. Screenshot each | No overflow, no clipped text, no unstyled element |
| 5 | Accessibility | Contrast measured on the real rendered background (photo, gradient, tint), focus order, labels, reduced motion | No AA failure on text or controls |
| 6 | Review | Read the diff once for correctness and scope, fix, read again | No finding at medium severity or above |
| 7 | Your eyes | Show the screenshots. Apply your corrections literally, one round at a time | **You say it is right** |
| 8 | Close | A short summary and a suggested commit message; no commit unless you ask | Summary handed over |

## Rules

- Never claim parity with a reference from the code. Compare screenshots.
- A class that does nothing is a silent failure. Check the computed style, not the build output.
- A swapped image that is referenced from a stylesheet needs its own cache-bust: the stylesheet's version does not cover the files it names.
- Fixed pixel heights and viewport units break on small screens: test them at phone width.
- Unrequested flourishes get reverted. Offer them in one line instead.
- Every arbitrary value has a reason. If a system class is visually equal, use it.
- Commit only when asked, staging files by name. When it ships, print the push command for you to run; never run it.

## Stop and ask

- Phases 2 and 7 are always stops.
- The reference and the design system disagree: ask which wins.

## Done means

You have seen screenshots at both widths and accepted them, AA contrast holds on the real backgrounds, and nothing outside the asked-for surface changed. Hand any lesson worth keeping to wrap-up.
