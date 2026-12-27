# Render comparison

Read when: a design render exists and the build is to be compared with it.

## Checks

1. Count sections and repeated items on both sides.
2. Diff the list of child elements.
3. Compare drawn heights with the build's measured heights.
4. Overlay build and render in two tints.
5. Sample flat fills and both ends of each gradient.
6. Try widths between the drawn breakpoints.
7. If the design shows the open state of a component (menu, accordion, dialog) in only one place, the open states built elsewhere have no design behind them. List them as unspecified, not as matching.
8. Look for a recorded decision before calling a difference a defect.
