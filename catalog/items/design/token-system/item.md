---
name: token-system
description: "Use when colours, sizes and spacing are inconsistent, or a brand guide must become code: measure or derive, three token layers, a specimen page and an add-a-token checklist."
---
# Design token system

Turn loose style values into one small set of named tokens, approved before it is written.

## When to use

- Colours, sizes or spacing are inconsistent, or near-duplicates have piled up.
- A brand guide or design-file variables must become code.
- A redesign is about to start.

## Not for

- Adding one class or fixing one colour: that is ordinary UI work (<<item:ui-build>>).
- Choosing brand colours or typefaces.
- Runtime theme switching on tokens that already exist.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | full, or glance for an audit with no writes |
| scope | one project |
| roles | none |
| gate | plan on token names and values before any file is written |
| isolation | branch |

1. Find what the build really reads: style entry file, theme config, font setup, component folder. A leftover config file is often dead; find the live one by reading the build config and imports, and by tracing which file supplies a value seen in computed styles. If a test edit is still needed, make it in a disposable copy of the project.
2. Ask for the stance (match what exists, extend it, or redesign), where the tokens file lives, and the replacement tolerance (how far a raw value may sit from a token and still be swapped).
3. Get the values, one way or both.
   - From code: count every colour, font size, radius, spacing, shadow and breakpoint by use. Take the common value, not the outlier. List off-scale values and near-duplicates with counts and files. Read rendered values in the browser; a documented value is only a claim.
   - From a brand guide or design variables: copy what is there. Never invent a brand colour; if one is missing, ask. A tint mixed for contrast is labelled derived.
4. Propose three layers.

| Layer | Holds | Points to | Named by |
|---|---|---|---|
| primitive | raw values | nothing | what it is (`blue-600`) |
| semantic | purpose aliases | a primitive | role (`text-muted`), not looks |
| component | a knob one component truly needs | a semantic | component and part |

Spacing, radius, type and shadow come from scales only. An inner radius is smaller than the outer one. Make opacity tints with `color-mix()` or channels, not new literals.

5. Before fixing names, search all remote branches for them: two same-named tokens merge silently.
6. Show the names, values, mapping from old values and exceptions. Wait for approval.
7. Write the tokens file (the single source), a short doc giving each token's role, and a specimen page rendering all of them: swatches with contrast computed on their real backgrounds, type ramp, spacing, radius, shadow. A class-merging helper with its own class list must learn new text and size names, or it can drop them.
8. Replace raw values that sit within tolerance. Report the rest as exceptions; do not force them.
9. Open the specimen and a few real screens, and read computed styles. A class that maps to no token produces nothing and the build still passes.

| File | Read when: |
|---|---|
| references/add-a-token.md | a token is added later, or two branches were merged |
| references/framework-traps.md | you write tokens for a particular stack |

10. Record the stance and exceptions in the project's design rules file, offer a lint or search that fails on raw colour literals, then continue with <<item:ui-build>>.

## Stops

- Names and values are not approved: write nothing.
- A brand colour would have to be invented: ask.
- A wanted name already exists on another branch with another value: settle it first.
- The live config cannot be identified: say so and ask.

## Done means

- Every semantic token resolves to a primitive, and each token shows on the specimen.
- No raw colour or size remains in components, or the exceptions are listed.
- Contrast was computed now, not copied from an old document.
- Lessons worth keeping were offered at wrap-up.

## Failure modes

- Values are renamed but duplicates are not merged, so the inconsistency survives.
- Unlayered element rules in a global stylesheet beat every utility in layered utility CSS; keep base rules in the base layer.
- An accent used as small text misses 4.5:1; give it a separate text token.
- Someone edits the dead config and nothing changes.
