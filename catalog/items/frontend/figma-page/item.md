---
name: figma-page
description: "Use for turning Figma frames into a web page matching the design, section by section, checked at desktop, tablet and mobile before you look, with a stop for your approval after each. Typed only."
argument-hint: "[Figma links or frames]"
---

# Figma page: match the frames, section by section

## Work mode (read first)

This recipe's default work mode: part-by-part. One section per part.

Call the `memory_mode` tool (get) once, before anything else. Act only on a mode the user set: its answer says "set by you". A mode it says is "from your prompt" was only noticed in a prompt: it is a suggestion, offer it in one line and do not act on it. A mode it says was "set by the agent" counts only if it holds you back more (plan-only, read-only, guided, part-by-part, step-through); anything else from the tool is a suggestion too. If the tool is missing, run on the default above and say so.

The stricter mode wins (strictest first: read-only > guided > plan-only > step-through > part-by-part, loop and parallel (equal) > nonstop; commit-each and ship hold nothing back). The default never loosens a mode the user set, and a mode the user set never loosens the default.

Your reply's first line states the active mode and where it came from, for example: `Mode: read-only (from the preset default)`.

One-word override: when the arguments start with `mode:<name>` and <name> is one of plan-only, read-only, guided, part-by-part, step-through, apply that mode to this run only, never looser than the above. Never commit-each, ship or nonstop: those say the user asked to commit, push or never wait, and an argument can't say that for them. It is not saved, so it ends with the run.

No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.

Target: $ARGUMENTS

## When to use

**Use when** you hand over Figma links or frames and want the page to match them.
## Not for

**Not when** there is no design to match and the direction is open. Use the ui-build preset for that.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | the frames you give, one section per part, each checked at desktop, tablet and mobile; no number of sections is set |
| scope | the Figma links or frames you give and the page that has to match them |
| roles | none |
| gate | part: your ok on each section before the next; per-action: a stop before any commit, and publish, tunnel and push commands are printed, never run |
| isolation | branch |

### Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Place | Confirm the repo and a fresh branch from the default branch; load the project's own design-system notes if it has any | You know where the work lives |
| 2 | Read the design | With the Figma connector if available (otherwise ask for exports), fetch each node: desktop first, then mobile. Record tokens, spacing scale, type scale and the assets needed. List the sections in order | A numbered section list you can see |
| 3 | Map to the system | Note per section what existing components and tokens cover and what is new. A system token wins when it looks the same; where the design calls for an exact value, keep it | Nothing is rebuilt from zero by accident |
| 4 | Per section: build | Re-fetch the node first, then build with real content. Only if the user set the parallel mode: one worker per section, each given only its node, tokens and files | Renders with real content |
| 5 | Per section: check | A browser check at **desktop, tablet and mobile**. Compare with the frame: wrapper, nesting, gaps, type, states. Look in computed styles for classes that had no effect and raised no error | Matches at all three widths |
| 6 | Per section: your look | Show screenshots next to the frame. Apply corrections literally | **You say ok / next** |
| 7 | Per section: close | Offer a commit point; report "section N of M" | Progress line given |
| 8 | Whole page | Read the full diff, run an accessibility pass (contrast on real backgrounds, focus order, labels, reduced motion), run the build | Build green, no AA failure |
| 9 | Share | Prepare a preview or a static build for whoever must see it, and print the command for the user to run; you never run a publish or tunnel yourself | An artefact exists |
| 10 | Close | Summary and a suggested commit message; no commit unless you ask | Summary handed over |

Phases 4 to 7 repeat per section. Each section waits at the step 6 gate for your approval before the next one starts. In parallel mode sections are built side by side, and each still waits for its own approval.

## Rules

- Never claim a match from reading the code; put the rendered page beside the frame and compare.
- The tablet width is the one that gets forgotten. Check it every time.
- An animation may run on localhost and still break through a tunnel, so try it on the link you hand over.
- A worker that goes quiet is checked, not waited on.
- When an asset is missing or two frames conflict, ask which one is the target instead of guessing.
- Commit only when asked, staging files by name. Pushing is up to the user: print the command for them; never run it.

## Stops

Stop and ask the user on design ambiguity, missing assets, and before any commit.

## Done means

It matches the frames at all three widths, you have seen it, the build passes, and a shareable artefact exists. Hand any lesson worth keeping to wrap-up.

## Failure modes

A design read can look wrong in ways the build will not show (empty frames, cropped or stale art). For those, use the figma-extraction-traps skill.
