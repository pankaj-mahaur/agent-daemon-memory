---
name: figma-extraction-traps
description: "Use when reading a Figma or design file misleads: empty frame, blurry screenshot, dead asset link, wrong positions, hidden or masked layers, or before writing CSS from its measurements."
---
# Design file reading traps

Each trap: what you see, then what to do. The render of the node is the evidence; the layer tree is only a hint. Connector behaviour changes over time, so re-test a trap when it matters.

## What the read hides

1. **A frame looks empty.** A structure or metadata read lists children, so an image fill does not show. Export the node and look before building an empty box.
2. **A flat box of any colour.** It may stand in for a missing image. Export it and ask whether art belongs there.
3. **The raw bitmap differs from the design.** It lacks crop and mirroring, and a rectangle can be reported before its transform. Export the node as rendered.
4. **Only the file tells.** Layer names and metadata do not say what an asset contains. Open it.
5. **A rotated node.** One positioned from its far corner may be turned 180 degrees. Check the rotation value against the render.
6. **Art outside the page frame.** Deliverables can sit on the canvas around it. Look outside, not only inside.
7. **The tree and the picture disagree.** A hidden layer, a mask or an instance override changes what shows. Take content and values from the rendered instance, not from every listed layer or the main component.

## Exports and links

8. **Soft or small screenshot.** It may be capped at one times scale. Check the file's pixel width; use a real export for more.
9. **Empty download.** A plain HTTP client can get an empty body from an asset link. Check the byte size; retry with a browser-like user agent.
10. **Dead link.** Asset links expire. Download at once, or read the node again for fresh ones.

## Stale or wrong node

11. **Same id, new contents.** A section can be rebuilt while its frame id stays. Re-read before building each section, and when asked about one property, re-read the whole node.
12. **A placeholder that never changes.** A replaced node still answers as the old empty one, so artwork added later is missed. Re-read the parent and look for new children.
13. **A node from another page.** A link handed over for one page can point into a different one. Compare its geometry with each candidate page, and ask if unclear.

## Numbers that mislead

14. **Positions look wrong.** Coordinates are relative to a containing frame, not the page, and flips are not reflected. A layer in a group is measured from the frame around the group. Use the absolute bounding box when the read gives one. Otherwise add the offsets of containing frames only, not of groups, and confirm one known element against the render. Do not read a child's offset as a gap.
15. **Width or height.** A measure in a note or drawn as a thin line can be a height where you assumed a width. Check each number's axis against the render.
16. **One artboard width.** The design proves only the widths it draws. Geometry solved there and switched on at a breakpoint can break between breakpoints. Check intermediate widths in the browser and treat them as undesigned.

## When to stop and ask

Ask which is the target when an asset is missing or two frames disagree. Do not infer the art or pick a frame.

## Without a connector

Ask for a manual export of the node and compare screenshots side by side. For a property that cannot be seen, ask for its value.
