---
name: component-authoring-contract
description: "Use when you write or review a React button, badge or card with variants and a caller class: merge order, defaults, native props, and why an override class has no effect."
---
# Writing a variant-driven component

Read when: you write or review a component with variants that callers must be able to restyle. Assumes React, a variant library such as class-variance-authority and utility CSS.

## Shape

1. Keep base classes in the variant definition, as an array grouped by layout, type, states and focus, so diffs read cleanly.
2. One variant key per choice, with named values and a default for every key. Use compound variants for styles that depend on two keys, not conditionals at call sites.
3. The caller's class goes last and passes through your class merge helper (conditional joining plus Tailwind conflict resolution). Merge inside the exported variants function, so every user of it gets the same handling. A variant library alone only appends the class; stylesheet order then picks the winner.
4. Export the variants function beside the component, so a link can look like a button without a link nested in a button.
5. Forward the remaining native props and the ref to the real element. Follow the project's ref style for its React version.
6. No outer margin inside the component; the parent owns spacing.
7. A button defaults to type "button" so it cannot submit a form by accident; a caller can pass submit.
8. Hide decorative icons with aria-hidden. An icon-only control needs an accessible name from the caller.
9. A focus ring that depends on the surface needs an escape hatch (variant or CSS variable) for dark or coloured surfaces.
10. Headings: the tag follows the document outline, and visual size is a separate prop.
11. Read theme tokens or CSS variables. Never branch on which theme or product area the component is in.

## When to add what

| Sign | Do |
|---|---|
| the same override at three call sites | add a variant |
| the same structure appears twice | extract a component |
| a one-off used in one place | no variant system |

Never copy a component's source just to restyle it.

## A new token

Change every place that declares or lists it in one change: the theme declaration, the merge helper's configuration if the token creates a new class name (a custom text size, for example), and any specimen page.

## Traps

- The merge helper does not know custom token names. It can take a custom font-size class for a colour and silently drop one of the two. Register them.
- Class names built by string interpolation are never seen by the CSS scanner, so nothing is generated.
- Passing the caller's class to the variant function but skipping the merge.
- One boolean prop per tweak instead of one variant axis, which allows impossible combinations.

## Check

Pass an override that conflicts with a base class, then read the computed style of the rendered element. The class attribute alone proves nothing.
