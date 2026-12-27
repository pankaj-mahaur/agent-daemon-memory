# Next.js defaults

Read when: the chosen stack is Next.js with the App Router.

Assumes TypeScript. Use utility CSS only if the project already does. Checked 2026-12-24.

- Pages and layouts stay Server Components. Add the client directive only for state, event handlers, effects or browser APIs, as low in the tree as possible. The trap: marking a whole page for one button.
- Each route segment with data gets a loading file or a Suspense boundary. A loading file does not cover runtime or uncached data read by the layout of the same segment.
- Unexpected errors go to an error boundary file, which is a Client Component. Expected errors, such as a failed form action, are returned as values, not thrown.
- A missing record uses the not-found function and file.
- Server-only code and secrets never appear in client files.
- With no existing layout, folders such as app, components, lib, services, hooks and utils are one workable default.

Based on the Next.js documentation on Server and Client Components, error handling and the loading file convention.
