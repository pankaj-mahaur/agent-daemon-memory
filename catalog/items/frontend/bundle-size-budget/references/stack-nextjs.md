# Bundle budget in Next.js

Read when: the project is a Next.js app. Checked against the official docs on 2026-12-24; confirm against the installed version.

- From version 16, `next dev` and `next build` use Turbopack by default. Pass `--webpack` to opt out.
- From version 16, `next build` no longer prints the size and first load JS columns. A budget read from that output needs another source: the network panel measure in the main checklist, or the analyzer below.
- Turbopack analyzer, added in 16.1 as `next experimental-analyze`; current docs call it `next analyze`. Use the name your CLI help lists. It does not produce a build.

```text
npx next analyze
npx next analyze --output
```

The second form saves to `.next/diagnostics/analyze`; copy that folder to compare before and after.

- Webpack builds: add the `@next/bundle-analyzer` plugin, enable it from an environment variable, and build with the webpack flag.

```text
ANALYZE=true npx next build --webpack
```

- Lazy loading: `next/dynamic`, or React `lazy` with a suspense fallback.
- A client directive high in the tree pulls everything it imports into the browser. Move it down to the interactive leaf.
