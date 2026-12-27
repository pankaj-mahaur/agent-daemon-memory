---
name: multi-theme-via-data-attribute
description: "Use when brand or section themes must share one set of components: semantic tokens redefined under a data attribute, on the root or one area, with a saved choice and checks per theme."
---
# Several themes through one data attribute

Read when: one set of components has to look different by theme: per brand or per product area. For light and dark alone, use <<item:dark-mode-theming>>.

## The rule

Components read semantic tokens only. A theme is a block that gives those tokens new values. No component checks which theme is active.

```css
:root, [data-theme="base"] {
  --surface: #ffffff;
  --accent: #1d4ed8;
}
[data-theme="partner"] {
  --surface: #fbf7ef;
  --accent: #9a3412;
}
.card {
  background: var(--surface);
  border-color: var(--accent);
}
```

The colours above are placeholders.

## One area only

Put the attribute on the area's wrapper or route layout, not on the root. The plain attribute selectors above match there, and the named base selector lets a base-themed area sit inside another theme. Also set `background` and `color` from the tokens on that wrapper, or it keeps the text colour it inherits from the page.

## What belongs in a theme

- In: colour roles, shadows, and any value that really differs.
- Out: spacing, type ramp, component structure, unless a brand requires it.
- Each theme defines the full set of roles. A missing one silently falls back to the base value, or to the outer theme's in a nested area, often an unreadable pair.
- Two independent axes (brand and colour mode) get two attributes, not one value per combination.

## Choosing the theme

Take the theme from the route, tenant or account where you can, and render the attribute on the server. For a choice saved in the browser, accept only a name in the list of known themes. Light and dark switching, and the flash on load, belong to <<item:dark-mode-theming>>.

## With Tailwind CSS v4

Declare utilities that follow runtime variables in `@theme inline`. Without `inline`, a theme variable that points to another variable can resolve where it is declared and ignore a theme set lower in the tree.

## Verify per theme

1. Run the contrast pairs again in every theme. A pass in one says nothing about another.
2. Check charts and images with baked-in backgrounds.
3. Search components for the attribute name and theme names. Each hit is a branch to replace with a token.

## Traps

| Trap | Effect |
|---|---|
| Same token name added on two branches | merge keeps both, the later one wins silently; search for duplicates |
| Raw colour in one component | it stays the same in every theme |
| Theme on a subtree with tokens derived at the root | derived values keep the root theme; redeclare them in the theme block |
