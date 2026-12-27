---
name: bundle-size-budget
description: "Use when the JS bundle is too big, pages download too much script or a new library would reach the browser: find what bloats it, lazy load, and set a size limit per route."
---

# Bundle size budget

Read when: a route ships too much JavaScript, you are about to add a client dependency, or a review needs a pass or fail line.

## The budget line

Keep one line per route, or route class, in the project's UI notes:

```text
budget: <route> <= <size> gzip, first load JS (measured <date>, <how>)
```

- Measure first. A number invented without a baseline is always red or never red.
- No product target yet: use today's value plus 5 to 10 percent, then tighten after each cleanup.
- State gzip, brotli or raw. Never compare one with another.
- Track the shared chunk as its own line. Every route pays for it, and per-route numbers can hide it.
- Raise a budget only as its own change with a reason, never to turn a check green.

## Measure the same way

- Production build only. A development server ships different code.
- Same command, flags and tool version before and after.
- Simple cross-check: load the route with an empty cache and add up the transferred script bytes in the browser's network panel.
  - Read the scripts' content-encoding header and record it as the unit: a host may send brotli, a local preview may send no compression.
  - Leave out third-party scripts and chunks prefetched for other routes.
  - Use the same server for before and after.
- To enforce it, have the build job compute the same number and fail above the line.

## Over budget

Open the analyzer for that route and look for, largest first:

1. A whole library imported for one function.
2. One package twice, in two versions.
3. Every locale, icon or timezone file bundled.
4. Server-only code pulled into the client through a shared module.
5. Polyfills your supported browsers do not need.

Fix in this order: delete, replace with a platform feature or a smaller package, import the narrow entry point, move the work to the server, lazy load.

## Lazy load

- Defer: dialogs, editors, charts, maps, admin screens, widgets below the fold, rare branches.
- Do not defer what is visible at first paint or needed for the first click: it adds a request and often a layout shift.
- Give the placeholder the final size, and handle a failed chunk load with a retry or a message.
- The trap that costs most: one static import of the same module anywhere on the path keeps it in the main chunk, and the split silently does nothing. Check the analyzer again after splitting.

```text
const Chart = lazy(() => import("./Chart"))
```

## Before adding a dependency

| Question | Stop if |
|---|---|
| Can the platform or 20 lines of your own do it? | yes |
| Does it run in the browser or only on the server? | server only: no budget cost, keep it out of client imports |
| Compressed size, including what it pulls in? | it breaks the route's line |
| Tree-shakeable (ES modules, declares no side effects)? | no, and you need a small part |
| Already present through another package? | yes: reuse that one |
| Still maintained? | no |

Write the measured before and after size of the affected route in the change description.

## Stack notes

| Stack | File |
|---|---|
| Next.js | `references/stack-nextjs.md` |
| Vite apps | `references/vite.md` |

Other bundlers: use a source map explorer, or the bundler's metadata output.
