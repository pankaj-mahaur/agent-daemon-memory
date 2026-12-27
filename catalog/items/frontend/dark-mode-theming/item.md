---
name: dark-mode-theming
description: "Use when adding or repairing dark mode, when a page flashes the wrong theme on load or text is unreadable in dark, or when deciding to stay light only."
---
# Dark mode theming

Read when: you add, repair or decide against a dark theme.

## Decide first

- Light only is a valid outcome. Record it in the project's UI notes, declare `color-scheme: light`, write no dark branches and delete half-finished dark styles.
- For two themes, pick the switch: follow the system only (media query, the simplest), or a stored user choice of light, dark or system.

## Tokens

- Name by role: background, foreground, surface, muted text, border, input, primary and its text, accent, destructive and its text, focus ring.
- Components use only tokens. No literal colours, and no per-element dark override where a token will do.
- Define light on the root and dark under one selector on the `html` element, or under the media query. Every token in one theme exists in the other.
- Set `color-scheme` per theme so form controls and scrollbars follow, and add the `color-scheme` meta tag so the first paint is right.

## No flash on load

- With a stored choice, a small blocking script in the head must run before first paint: see references/no-flash-snippet.md. A deferred script, a module script or a framework effect runs too late.
- With a content security policy, give the script a nonce or hash.
- With server rendering the server does not know the stored choice. Suppress the hydration warning on the `html` element only and render no theme-dependent text before mount, or keep the choice in a cookie so the server can set it.
- In system mode, listen for the media query to change and update live.

## Design the dark set

- Do not invert. A dark grey background usually reads better than pure black.
- Show elevation with lighter surfaces; shadows barely read.
- Tone down saturated accents. Recheck borders, disabled states and focus rings.
- Give transparent logos a dark variant or a backing plate. Charts and code highlighting need their own palette.

## Verify

1. Compute contrast in both themes: 4.5:1 body text, 3:1 large text, control boundaries, meaningful icons and focus indicators. For text over images or gradients, sample the rendered pixels.
2. Hard reload with each stored value and each system setting, with a throttled CPU to catch a flash.
3. Screenshot light, dark and a phone width.

## Traps

- A token added to one theme only.
- White or black left inside components, third-party widgets or inline SVG.
- Dialogs and menus rendered outside the themed subtree: put the switch on the root.
- Colour transitions on everything, which fire during the switch and on first load.

## Tailwind

See references/stack-tailwind.md.
