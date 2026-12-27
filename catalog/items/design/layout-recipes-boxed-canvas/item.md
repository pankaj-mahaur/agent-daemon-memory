---
name: layout-recipes-boxed-canvas
description: "Use when a page with a max-width frame looks right at the design width but drifts elsewhere: edge maths, full-window objects, one-screen sections, sticky, anchor landing and a width test list."
---
# Layout recipes for a capped, centred canvas

Read when: content sits in a max-width, centred frame while bands, objects or artwork are placed against the full window.

## Name the two edges first

With a frame of `cap` width, auto margins and side padding `pad`, on a window wider than the cap:

```text
left edge  = (window - cap) / 2 + pad
right edge = window - left edge
```

The formula assumes `box-sizing: border-box` on the frame, so `cap` includes the padding. Below the cap the left edge is just `pad`. `window` is the client width. Where scrollbars are visible it is often about 10 to 17 px less than what `100vw` reports.

Put the cap and the padding on the **same element**. Padding on an outer wrapper with the cap on an inner one moves the content edge by up to `pad` once the window is wider than the cap. A cap outside with padding inside gives the same edge as one element, so sections that mix the two arrangements disagree. Make one frame component and reuse it; do not rebuild the pair per section.

## Scaled or fixed

State for every design-file number which it is:

- Scales with the canvas: write it as a fraction of the canvas.
- Stays fixed: use a fixed rem step.

Anything placed as a fraction of the window belongs inside a full-width parent. Inside the capped frame or a grid column it drifts as the window widens.

## One-screen section

- Minimum height one small-viewport unit (`100svh`), not a fixed height.
- Centre the cluster so the space above equals the space below (within about 2 px), or use equal flexible bands. Do not use vertical padding as the spacing device.
- On phones, top-align with a fixed top inset.
- Reserve room for any fixed bottom bar.
- Content taller than the screen may make the section taller. Do not shrink type to force a fit.

## Sticky and overflow

Clip horizontal overflow with `overflow-x: clip`. `hidden` creates a scroll container and silently stops a sticky child from sticking, also when it sits on an ancestor.

## Anchor landing

Choose `scroll-margin-top` together with the section height, so that arriving by link shows the composed frame.

| Section | Scroll margin |
|---|---|
| fills the screen | 0, or the bottom row drops under the fold |
| sticky story | 0, and its first state is already complete |
| ordinary, under fixed navigation | the navigation height |

With margin 0, fixed navigation covers the top of the section. Reserve its height inside the section and check the arrival view: no text under the navigation.

Test with a real click. A scripted instant jump can leave scroll-driven chrome stale. Elements using `content-visibility` with placeholder sizes can put anchors off; leave measured sections out.

## Right-aligned label without right-aligned text

A relative wrapper with no height holds an absolutely placed label at `right: 0; top: 0`. It takes no space in the flow and lines up with the frame edge and the top of the opener. Keep it to one short line; on phones move it into the top inset.

## Stepped blocks

1. Measure the widest state of the block above, including any state that grows the text, such as the longest label or the longest status text. Measure at the narrowest width of each breakpoint.
2. Next indent = that width plus 10 to 32 px, rounded to a spacing step. Use fixed rem indents from the left edge, not percentages or auto margins.
3. Check the last step plus its widest line still fits before the right edge.
4. Define how it collapses per breakpoint, flat at the smallest.

## Ruled rows

For a list that fills its section: each row flexes with a minimum height and centres its content with flex, not padding. Hairlines run the full width and only between rows (one fewer than the rows). Labels stay inside the frame component.

## Grid or scroller

A grid suits a fixed count. If the count grows with data, a grid leaves orphans and adds height: use a snapping scroller with a partly visible next card, keyboard access and real buttons, or pick a wrap rule that works at the largest count.

## Floating object

- Place it on the empty side by a fraction of the window width, chosen so it sits in the space the text leaves free. Do not centre it on a wide screen.
- Share the vertical midline of the main block.
- Give it a fixed pixel size per breakpoint, switching where the type switches.
- Set a minimum gap, sized to the object and the type, and keep it from all text and chrome in every state, including its own animation extremes.
- A fixed layer above content hides text. Keep a written stacking order.

## Prove it

Check at 375, 390, 640, 767, 768, 1024, 1025, 1280, 1440, 1536, 1920 and 2560 px, with scrollbars visible. At least one width must be above the cap. Add a short and a tall window when the layout depends on height. Recheck each width; do not extrapolate.

## Usual causes

| Symptom | Likely cause |
|---|---|
| Edges shift or disagree on wide screens | padding outside the cap, or sections that build the frame differently |
| Object drifts as the window grows | positioned inside the frame |
| Sticky does nothing | `overflow: hidden` on an ancestor |
| Element stays under a sibling despite a high `z-index` | a wrapper made its own stacking context |
| A utility class has no effect, build passes | unknown class name; read the computed style |

Keep a short list of recipes you retired, with the reason and the replacement, so they are not copied back.
