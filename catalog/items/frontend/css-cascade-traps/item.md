---
name: css-cascade-traps
description: "Use when a CSS rule or utility class has no effect, loses to another rule, breaks sticky or full-height layout on phones or at zoom, or works in development but not in the release build."
---
# CSS cascade and layout traps

Find the case before changing anything:

1. Read the computed style of the real element.
2. Not generated: search the built CSS for the selector.
3. Outranked: find the winning rule in the styles panel, then compare layer, then specificity, then source order.
4. Applied: test the geometry at the failing width, height and zoom, with scrollbars visible.

For utilities that emit nothing (undefined token, class names built from strings, often seen only in the release build), wrong spacing steps and tokens resolved where declared, use design-token-silent-failures.

Detail: references/stack-tailwind-v4.md, references/layout-units.md and references/legacy-css.md. Old assets still showing after a swap is a caching problem, not one of these.

## Lessons

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| Utilities lose to a plain element rule | Heading ignores its class | Unlayered rules beat all layered ones | Move base rules into the base layer. Check: the winner sits in no layer | Both rules are in layers |
| Sticky does not stick | Element scrolls away | An ancestor has overflow hidden | Use overflow clip. Check: computed overflow up the tree | No offset such as top is set |
| z-index has no effect | Menu stays under a sibling | Ancestor made a stacking context: transform, opacity below 1, filter, isolation | Raise or remove that ancestor. Check: toggle its property | No ancestor creates one |
| Sideways scroll on desktop | A few extra pixels | 100vw includes the classic scrollbar | Use 100%. Check: run with scrollbars visible | Scrollbars overlay the page |
| Full-height block under a header | Overflows by the header height | Sticky headers still take flow space | Subtract the header. Check: element bottom against viewport | The header is out of flow |
| Phone browser bars cover the bottom | Button hidden | vh uses the large viewport | min-height in svh. Check: on a real phone | Desktop only |
| Zoom out or a huge screen | Large empty bands | Viewport units grow, content does not | clamp with a ceiling; max() cannot cap. Check: render in a larger iframe | Content is meant to fill |
| An image should bleed past its box | It stops at the box edge | Reset gives images max-width 100% | max-width none on it. Check: computed max-width | It should shrink to fit |
| A transition on transform ignores scale | Scale jumps | Tailwind 4 scale sets the scale property | Transition scale. Check: computed scale | You wrote transform yourself |
| Anchor jumps land wrong | Offscreen heights are estimates | content-visibility auto | Exempt those sections. Check: jump with it off | Nothing targets or measures them |
| An element with hidden still shows | It is visible | A class sets display | Add a hidden guard for that class. Check: computed display | No display rule applies |
| New UI in an old stylesheet | Odd borders, spacing or icons | Legacy rules and pseudo-elements leak in | Scope and redeclare. Check: computed before and after | The styles are isolated |
| Measuring after a change | Value between old and new | A transition is still running | Disable it, then read. Check: read twice | No transition |

A green build does not prove styling exists. Do not reach for important or a bigger z-index before you know which rule wins.
