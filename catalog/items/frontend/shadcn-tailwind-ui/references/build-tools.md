# Setup by build tool

Read when: you set up Tailwind 4 for shadcn. Check the current install pages first. Finish Tailwind and the path alias before `init`.

## Vite

- Add the `@tailwindcss/vite` plugin to the Vite config and import Tailwind in the CSS entry.
- Set the path alias in both the TypeScript config and the Vite config.

## PostCSS frameworks such as Next.js

- Use the `@tailwindcss/postcss` plugin.
- With the app router, mark a component as a client component only where it uses hooks or interaction. Put the theme provider at the root.

## components.json

For Tailwind 4 the `tailwind.config` path stays blank, and `tailwind.css` points at the CSS entry.
