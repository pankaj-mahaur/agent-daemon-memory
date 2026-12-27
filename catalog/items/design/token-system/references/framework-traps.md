# Framework traps

Read when: you write the tokens file for a particular stack.

| Stack | Where tokens live | Trap |
|---|---|---|
| plain CSS | custom properties on the root | an older framework's more specific selectors beat your rules; check the computed style |
| Tailwind CSS v4 | `@theme` in the stylesheet; `@theme inline` for tokens that point to other variables | keep all breakpoints in one unit, or generated classes can sort wrongly |
| Astro and similar scoped styles | a global stylesheet for tokens | scoped selectors do not reach HTML injected as a raw string |
| React Native | a typed object used in style sheets | no CSS cascade: pass tokens or a theme to components explicitly |

In any CSS stack, a media or container query condition needs a literal value; `var()` does not work there.
