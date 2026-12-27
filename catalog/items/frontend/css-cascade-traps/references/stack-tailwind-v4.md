# Tailwind v4 traps

Read when: a utility or token does nothing, or behaves unlike version 3, in a Tailwind 4 project. Check the installed version first.

## Generation

- Tailwind 4: an unknown utility, or one built on a token you never defined, emits nothing and the build still passes.
- Tailwind 4: tokens live in CSS in a theme block. The variable prefix decides which utilities exist: color, text (font size), font, spacing, radius, breakpoint.
- Tailwind 4: one name used as both a colour and a text size collides on the `text-` prefix.
- Tailwind 4: a JavaScript config file is read only when the CSS loads it with the config directive. Editing it otherwise does nothing.
- Tailwind 4: for a token that points at a variable a theme selector overrides, declare the theme block with `inline`.

## Searching the built CSS

- Variant and arbitrary names are escaped: a backslash sits before each colon, dot, bracket and slash.
- Output may be minified, and rules may be nested in media or layer blocks.
- A pattern that starts with two hyphens needs `-e`, or grep reads it as an option.
- If every class seems missing, the search is broken, not the build.

## Behaviour

- Tailwind 4: `scale-*`, `rotate-*` and `translate-*` set the individual properties, not `transform`.
- Preflight limits images to `max-width: 100%`.
