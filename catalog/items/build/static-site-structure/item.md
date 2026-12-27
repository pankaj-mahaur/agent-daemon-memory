---
name: static-site-structure
description: "Use when deciding where a file goes in a static site, or how to split a large template into includes, macros or components in Eleventy, Astro, Hugo or Jekyll."
---
# Static site structure

Read when: you add, move or split files in a static site. The project's own layout wins over every default here.

## Shared method

- Read the folder map and search for an existing piece before adding a file.
- Split a file past about 300 lines, or when it mixes concerns.
- Static markup used as is: a plain include. Same markup with arguments: a macro or a component with properties. One large block of a single page: a section file the page composes in order.
- Folders by role: layouts, includes or components, sections, data, styles, scripts, assets, config. Lower case with hyphens.
- CSS as small partials in an explicit order (tokens, base, layout, components, sections, utilities), built into one stylesheet. Do not let a file glob decide the cascade, and do not add a second stylesheet for one page.
- Scripts deferred or loaded as modules, so they do not block rendering.

## After a pure move

- Before the move, build the unchanged source twice, each time into an empty folder. A dirty folder keeps stale files and hides a missing one. Keep one build as the baseline.
- Note what differs between those two builds (build dates, hashed asset names, scoped style ids). Move, build into an empty folder again, and leave only those known differences out of the comparison. A hash or id that changes only after the move needs a look: check that the content behind it is the same.
- Compare byte by byte; if indentation changed, compare again ignoring whitespace. Compare the joined CSS with the committed version.
- On a scratch copy, break one include and confirm the comparison reports it.
- Never move and restyle in one change.
- A build server may be case sensitive where your machine is not. Match case exactly; for a case-only rename, rename twice through a temporary name. CRLF endings can break byte comparison and script first lines: set endings in `.gitattributes`.

## Eleventy

- Input folder (project root by default) with `_includes` for layouts, partials and macros, and `_data` for global data. A separate layouts folder has to be configured.
- With Nunjucks, include static pieces and import a macro when you pass arguments.
- Copy assets with passthrough copy; join CSS in a template or build step.

## Astro

- `src/pages` defines routes and is the one required folder. `src/layouts`, `src/components` and `src/styles` are conventions.
- Components take properties, so they cover both includes and macros.
- `public` is copied unchanged and not bundled: keep your own CSS and scripts in `src`.
- Content collections are configured in `src/content.config.ts` from Astro 5; earlier releases used `src/content/config.ts`.

## Hugo

- `content`, `layouts`, `static`, `assets` for processed files, `data`.
- Partials live in `layouts/_partials` from Hugo 0.146.0 and in `layouts/partials` before it: follow what the project has.
- A partial given a context does the work of a macro; join CSS through the asset pipeline.

## Jekyll

- `_layouts`, `_includes`, `_data`, `_posts`, `_sass`, `assets`.
- Pass values as `name="value"` on the include tag and read them as `include.name`.
