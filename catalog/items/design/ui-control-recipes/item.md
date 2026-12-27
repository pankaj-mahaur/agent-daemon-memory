---
name: ui-control-recipes
description: "Use when building or fixing form fields, focus rings, tap targets, buttons, toggles, stacking order or pagination: accessible defaults with numbers and a check for each."
---
# Accessible recipes for small controls

Read when: you build or repair a form field, focus ring, button, toggle, overlay or pager.

## Form field

- Visible label tied to the control. A placeholder is not a label.
- Height about 48 px or more; input text at least 16 px, or iOS Safari zooms on focus.
- Border at least 3:1 against the ground. A faint line near 1.5:1 is decoration, not a boundary.
- Error: error-colour border, a message below linked with `aria-describedby`, `aria-invalid="true"` on the field.
- On submit, move focus to the first invalid field and keep what was typed.

## Focus ring

- Style `:focus-visible` with a solid 2 px outline, offset 2 to 4 px.
- At least 3:1 against the ground next to it. Set it per theme, or add an on-dark variant.
- A soft translucent glow alone is not enough. Never remove an outline without a replacement.
- A parent that clips overflow can cut the ring off. Tab through and look.

## Target size

- Primary actions: 44 by 44 px.
- WCAG 2.2 AA floor (2.5.8): 24 by 24 px, with exceptions such as enough spacing or links inside a sentence.
- Enlarge the hit area, not the text. Keep hover areas wrapped to the words, so an invisible full-width block does not react.

## Buttons and links

- A button does something; a link goes somewhere. Use the native element.
- When states collide: disabled, then loading, active, focus, hover, default.
- One primary action per view.
- Small text on an accent fill needs 4.5:1; use a stronger accent if it falls short.
- Loading keeps the button width and announces itself.
- A disabled control says why, nearby.
- Sweep and fill effects stop under reduced motion.

## Toggles and filters

Use a radio group for one choice, or buttons with `aria-pressed`. When filtering changes the result count, announce it in a polite live region.

## Stacking order

Write one named scale with gaps between values, bottom to top:

```text
background < content < sticky < navigation < progress/overlay < modal < toast < skip link
```

No one-off huge numbers. `z-index` on a positioned element, `transform` or `opacity` below 1 can give a wrapper its own stacking context that traps its children; fix the wrapper, not the number. Prefer native `dialog` (opened as modal) and popover, which render in the top layer.

The scale orders only ordinary layers. No `z-index` rises above a modal `dialog`, and the page behind it is inert, so show any message needed during the modal inside the dialog.

## Pagination

- A `nav` with a label, holding a list of real links, so a page can be opened in a new tab and shared.
- `aria-current="page"` on the current one.
- Previous and next have text names. At the ends they are not focusable links.
- Ellipses are not clickable.
- Phone form: previous, "page 3 of 12", next.
- After a change, move scroll (and focus, if content swaps in place) to the list start.

## Check before you ship

1. Keyboard only, from the top of the page.
2. Contrast computed on the real backgrounds.
3. Phone width and 200 percent zoom.
4. Reduced motion on.
5. Submit the form with every field wrong.

## Traps

| Trap | Fix |
|---|---|
| Colour is the only error signal | add text or an icon |
| Custom select or date picker loses keyboard use | use the native control |
| An element with `hidden` still shows in an old stylesheet | a `display` rule overrides it; add a rule for `[hidden]` |
