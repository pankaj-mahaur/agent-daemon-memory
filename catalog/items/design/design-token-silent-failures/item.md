---
name: design-token-silent-failures
description: "Use when a token, theme or utility change builds clean but looks wrong, a Tailwind v4 class has no effect, or you are about to add a token: symptom, cause, fix and a check for each."
---
# Design token failures that build clean

Check the render, not the build. Rows are ordered by how invisible the failure is. Rows 1 to 5, 7 and 8 assume Tailwind v4; re-test on the installed version.

## Lessons

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| Adding a custom breakpoint | one responsive class overrides another at some widths | its unit differs from the rem defaults, so the media queries sort wrongly | use one unit for all; check that compiled queries ascend | you replaced all breakpoints in one unit |
| A theme token points at another variable | overriding that variable lower in the tree changes nothing | without inline, the token resolves where it is defined | declare it in an inline theme block; check the computed value inside the override | the value is a literal or only overridden at the root |
| A custom utility should read a named token | invalid or wrong value | the spacing function multiplies a number by the spacing scale; it looks nothing up | read the token with var(); check computed style | you want a multiple of the scale |
| A CSS variable in an arbitrary value, often code from v3 | style missing | v4 writes a bare variable in parentheses, as in bg-(--brand), not in square brackets | use parentheses or var() inside brackets; search for brackets opening with two hyphens | the brackets hold a full value or var() |
| Adding a text-size token and expecting a weight | text keeps the inherited weight | a size sets weight only with its font-weight companion variable | add the companion; check computed font-weight | a separate class sets weight on purpose |
| Fixed height plus vertical padding under border-box | content squeezed or clipped | padding and border sit inside the height | use min-height or recount; inspect the content box | the height is meant to include padding |
| A class that only looks like a utility, or is built by joining strings | nothing happens | unknown utilities generate no CSS | define the token and write class names in full; search the compiled CSS | it is a plain hook for scripts or tests |
| Typing a spacing step | a wrong but real size, such as a mistyped big number | the step is generated from the scale, so a typo still works | decide the size in rem or px first; compare with step times the spacing unit | the large step is deliberate and verified |

## Before adding a token

Search for the name in the theme and on other branches, since two same-named tokens can merge without a conflict. Then check one element that uses it in the browser.
