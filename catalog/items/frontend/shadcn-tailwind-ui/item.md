---
name: shadcn-tailwind-ui
description: "Use when building UI with shadcn components and Tailwind v4: set up, add a component, change the theme, add a validated form, or fix a component that fails to import or style."
---
# shadcn and Tailwind v4 UI

## When to use

- Setting up shadcn on Tailwind 4, or adding a component to a project that has it.
- Customising the theme, adding a validated form, or fixing an added component.

## Not for

- Choosing a visual direction.
- Projects on another component kit.

## Steps

1. Read before writing: package versions, `components.json`, the global CSS entry and the path aliases. Component and style paths come from there. On Tailwind 3, say so and add no version 4 syntax.
2. Check each command against the installed or pinned CLI with `--help`. Typical forms, `init` for setup only:

```text
npx shadcn@latest init
npx shadcn@latest add button dialog --dry-run
```

3. Note the tree state (commit or `git status`) before any CLI command. The CLI writes source into the repository and installs packages.
4. No `components.json` yet: set up Tailwind 4 and the path alias first. See references/build-tools.md. Then run `init` and review the git diff. `init` has no `--dry-run` or `--diff`, so that diff is its review.
5. Add components: preview with `--dry-run` or `--diff`, which belong to `add` only. Use no `--overwrite` on a component edited locally. Then run the add without the preview flag and review the diff.
6. Treat the components as your code. Edit variants in the file, keep the class-merging helper so the caller's classes win, and wrap a component only on real repetition.
7. Keep Tailwind 4 configuration in CSS: one import and a theme block. In `components.json` leave the config path blank.
8. Theme by changing the semantic variables (background, foreground, primary, muted, border, ring and their foreground pairs) in the light and dark sets, not component by component.
9. Build forms from one schema that gives both types and messages, connected through the form library's resolver. See references/forms-and-validation.md.
10. Keep what the headless primitives give: arrow keys, focus trap and return, Escape. Give each dialog a title and description, name icon-only buttons, pass props and ref through a custom trigger, and keep focus rings.
11. Style phone first: unprefixed classes are the phone layout, prefixed ones apply from a breakpoint up. Use container queries when layout depends on the component's own width. Write class names in full.
12. Run the type check and a production build. In the browser, use the component by keyboard, in each theme and at phone width.

## Stops

- The documented commands do not match the installed version.
- An add would overwrite locally edited files.
- The project uses another kit, or the CLI wants to change files you did not expect.

## Done means

- The build passes.
- The component works by keyboard and reads correctly in every theme the project has.
- Each command you ran was checked against the installed version.

## Failure modes

- Version 3 habits in a version 4 project: tailwind directive lines, theme in a config file.
- An animation plugin copied from an old guide; use the one the installed registry expects.
- A missing path alias, so added components fail to import.
- An element rule outside any cascade layer that beats component classes.
