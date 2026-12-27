# Viewport units and height

Read when: a section is too tall, clipped, or leaves empty space on phones, at zoom or on large screens.

## Rules

- Prefer `min-height` to a fixed height with hidden overflow, which clips at zoom.
- Under a header that takes flow space, subtract its height from the viewport height.
- Use `svh` where collapsing phone browser bars must not hide content.
- Cap a viewport expression with `clamp`, with a ceiling chosen so ordinary screens look as before.
- When content cannot fit at some height, let it scroll and say so.

## Testing

- Zooming out enlarges the CSS viewport. Simulate it by loading the page in a larger iframe.
- Judge how much of the section the content fills, not the section height alone.
- Headless browsers may hide scrollbars, which changes the available width. Turn them on.
