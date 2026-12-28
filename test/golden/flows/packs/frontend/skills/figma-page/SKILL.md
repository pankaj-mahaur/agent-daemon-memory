---
name: figma-page
description: "Build a page to match a Figma design exactly, section by section, checked in a browser at desktop, tablet and mobile, from the first section to the last without a stop. Typed only."
argument-hint: "[Figma links or frames]"
disable-model-invocation: true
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

**Use when** you hand over Figma links or frames and want the page to match them.
**Not when** there is no design to match and the direction is open. Use the ui-build preset for that.

## Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Place | Confirm the repo and a fresh branch from the default branch; load the project's own design-system notes if it has any | You know where the work lives |
| 2 | Read the design | With the Figma connector if available (otherwise work from the exports or screenshots you gave), fetch each node: desktop first, then mobile. Record tokens, spacing scale, type scale and the assets needed. List the sections in order | A numbered section list you can see |
| 3 | Map to the system | For each section: which existing components and tokens fit, what is new. Prefer system tokens when visually equal; keep exact values when the design demands them | No section starts from zero by accident |
| 4 | Per section: build | Re-fetch the node first, then build with real content. If you parallelise, one worker per section, each given only its node, tokens and files | Renders with real content |
| 5 | Per section: check | A browser check at **desktop, tablet and mobile**. Compare with the frame: wrapper, nesting, gaps, type, states. Check computed styles for classes that silently did nothing | Matches at all three widths |
| 6 | Per section: show | Put the screenshots next to the frame and fix every difference you see. A correction you send meanwhile is applied literally | No visible difference left, or it is listed |
| 7 | Per section: close | Report "section N of M" and go on; commit only if you asked for commits | Progress line given |
| 8 | Whole page | Read the full diff, run an accessibility pass (contrast on real backgrounds, focus order, labels, reduced motion), run the build | Build green, no AA failure |
| 9 | Share | Prepare a preview or a static build for whoever must see it, and print the command for the user to run; you never run a publish or tunnel yourself | An artefact exists |
| 10 | Close | Summary and a suggested commit message; no commit unless you ask | Summary handed over |

Phases 4 to 7 repeat per section, without waiting between sections.

## Extraction traps

- **A metadata read lists children only.** An image-filled frame can read as empty, and its position can ignore flips. Also use the asset download and the design-context read.
- **The raw image is the uploaded bitmap, not what the node draws.** The node's crop and mirror are absent from it, and a rectangle is reported before its transform. Export the node as rendered.
- **Asset export has traps.** Screenshots never exceed 1x; a plain HTTP client can receive an empty body from an asset URL; only the export itself tells you what the asset contains.
- **A replaced node can measure the same as an empty placeholder.** Tracking a slot by id misses artwork that arrived later.
- **A band's contents can be rebuilt while its frame id stays the same.** A signed-off page can go stale. Re-fetch before each section; do not trust an earlier read.
- **A node handed over for one page can belong to another.** Only its geometry against every candidate page decides.
- **The artboard width is the one safe width.** Layout solved at the artboard width and gated on a breakpoint breaks in between, where the file has no artboard. Treat those widths as undesigned and check them in the browser.

## Rules

- Never claim a match from the code. Compare the rendered page with the frame.
- The tablet width is the one that gets forgotten. Check it every time.
- An animation that works on localhost can fail through a tunnel. Test it through the link you hand over.
- A worker that goes quiet is checked, not waited on.
- Missing asset: use a placeholder of the right size and list it. Two frames that disagree: follow the one for the width being built, else the newer one, and list the difference.
- Commit only when asked, staging files by name. Pushing is yours: print the command for you to run; never run it.

## Defaults

- No frame can be read at all (no connector, no export, no image): build nothing and end with what is missing, in one line.
- Any other ambiguity: the choice closest to the frame, listed at the end with its section.

## Done means

It matches the frames at all three widths, the screenshots are in the reply, the build passes, a shareable artefact exists, and every guess is listed. Hand any lesson worth keeping to wrap-up.
