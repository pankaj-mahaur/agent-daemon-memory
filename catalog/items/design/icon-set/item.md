---
name: icon-set
description: "Use when drawing, generating or tidying a family of SVG icons so they match. Gives style rows with stroke and corner numbers, then drawing, file and accessibility checks."
---
# Icon set

Choose one style row, write its numbers down, and hold every icon to them. A set looks wrong mostly because icons differ in stroke, corner and optical weight, not because one is badly drawn.

## Pick a style row

Numbers assume a 24 by 24 drawing box. They are sound starting points, not a standard.

| Style | Stroke and fill | Corners and ends | Fits | Avoid when |
|---|---|---|---|---|
| Regular outline | 2 units, no fill | round joins, round caps | product interfaces, toolbars | shown under 16 px |
| Light outline | 1 to 1.5 units | small radius | large empty states, editorial pages | low-contrast screens or small sizes |
| Heavy outline | 2.5 to 3 units | very round | children's, casual and game interfaces | dense tables |
| Solid | filled shape, details cut out | radius about 2 units | tab bars, selected state, tiny sizes | many inner details are needed |
| Two tone | 2 unit line over a pale fill | round | feature lists, onboarding | the theme cannot supply a second tint |
| Sharp geometric | 2 units | mitre joins, square ends | technical, finance, industrial tools | a friendly consumer voice |
| Pixel | filled squares on a 16 grid | none | retro themes, games | it must scale to odd sizes |
| Hand drawn | uneven line | loose | illustrations, one-off accents | it sits among system controls |

Outline for idle and solid for selected is a fair pair when both come from the same shapes. Any other mix of rows is a defect.

## Fix the drawing rules

- [ ] One `viewBox` for every file, such as 0 0 24 24.
- [ ] Live area 20 by 20, so 2 units of padding on each side.
- [ ] Points on whole or half units. A 2 unit stroke centred on a whole unit stays crisp at 24 px.
- [ ] One stroke width, one corner radius, one cap style across the set.
- [ ] Circles slightly larger than squares and triangles slightly offset, until they look the same weight.
- [ ] No gap or counter narrower than the stroke; it closes up when scaled down.
- [ ] Draw the smallest size you ship as its own file when the large one turns muddy there.

## Clean the files

- [ ] Colour comes from `currentColor`, with no hard-coded hex.
- [ ] `width` and `height` are set by the user of the icon; `viewBox` stays.
- [ ] No editor metadata, unused ids, hidden layers, embedded pictures, scripts or external links.
- [ ] Ids that must remain are unique across the whole set, for example prefixed with the icon name. An icon inlined twice on one page repeats its ids, so give it none.
- [ ] File names describe the shape (`bell`), not one use of it (`alerts`).

A Regular outline icon that follows these rules (saved as its own `.svg` file, the root also needs the SVG `xmlns` attribute):

```svg
<svg stroke="currentColor" stroke-width="2"
     fill="none" stroke-linejoin="round" stroke-linecap="round" viewBox="0 0 24 24">
  <circle cx="12" cy="12" r="9"/>
  <path d="M12 8v8M8 12h8"/>
</svg>
```

Inline in a labelled button, it takes a size and is hidden from screen readers: `<button type="button"><svg aria-hidden="true" width="20" height="20" ...>...</svg> Add item</button>`, with the same attributes and shapes inside.

## Make them usable

- [ ] Decorative icon beside a text label: `aria-hidden="true"`.
- [ ] Icon alone as a control: the button carries the name, such as `aria-label="Delete"`.
- [ ] Contrast of at least 3 to 1 against its background for icons that carry meaning.
- [ ] Click target at least 24 by 24 CSS pixels; 44 is kinder on touch.
- [ ] Meaning does not rest on colour alone.

## Review the set together

1. Put all icons in one grid at the smallest size you ship, on light and dark.
2. Squint. Any icon much darker or lighter than its neighbours gets redrawn.
3. Show the unlabelled ones to someone who has not seen them. A wrong or slow guess means the icon needs a label or another metaphor.
4. Check borrowed icons against their licence and record it next to the files.
