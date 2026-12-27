---
name: nextjs-version-notes
description: "Use when changing a Next.js bundler setting, upgrading, or chasing a wrong 200, a blocked browser request or double effects. Short version-gated facts to verify on your install."
---
# Next.js version notes

Facts that are easy to get wrong from memory, checked against the official docs on 2026-12-24.

## When to use

- Before changing build or dev scripts or bundler settings (16.0 and later; confirm the installed version).
- An upgrade changed dev or build behaviour (gate is per note below; confirm the installed version).
- A missing record on a dynamic route answers 200, a new browser request fails, or effects run twice in development (App Router; confirm the installed version).

## Not for

- Learning Next.js or React.
- Shrinking a bundle beyond finding the analyzer.
- Other frameworks.

## Read the version first

Take the exact version from the lockfile, not the range in the manifest. A note whose gate does not match does not apply. Then confirm it in the docs for that version.

## Bundler

- **16.0+ (check installed):** Turbopack is the default for both `next dev` and `next build`. Opt out per command with `--webpack`.
- **16.0+ (check installed):** a custom `webpack` config makes `next build` fail on purpose. Migrate it or pass `--webpack`. Write down why you opted out, so it can be removed later.
- **Dev 16.1+, build 16.3+ (check installed):** Turbopack's disk cache is on by default, under `.next/dev/cache/turbopack` and `.next/cache/turbopack`. In CI, restore `.next/cache` or builds start cold. Delete it only to rule out a stale cache.
- **16.1+ (check installed):** a Turbopack bundle analyzer exists. It arrived as `next experimental-analyze`; newer docs say `next analyze`. Read the name from your version's docs. The webpack analyzer plugin covers webpack builds only.

## Proxy

- **16.0+ (check installed):** the `middleware` file convention is deprecated and renamed to `proxy`.
- **16.0+ (check installed):** `proxy` runs on the Node.js runtime only. If you need the edge runtime, keep `middleware`; do not rename it blindly.

## A 404 that answers 200

- **App Router without Cache Components (check installed):** a `loading` file or any `Suspense` fallback starts streaming, so the status is committed as 200 before `notFound()` runs. The page gets a `noindex` tag, but the status stays 200. With Cache Components on, read your version's streaming docs.
- **Same gate (check installed):** if a real 404 matters (monitoring, analytics, API clients), decide before streaming starts, in `proxy` (16.0+) or `middleware`, or move `loading` down to the segments that need it. Keep that check fast.
- **Check (any version, confirm installed):** on a production build, request a made-up slug or id under a dynamic route whose page calls `notFound()`, and read the status line, not the page text. A path that matches no route still answers 404, so it proves nothing.

```text
curl -s -o /dev/null -w "%{http_code}" <app-url>/<your-dynamic-route>/no-such-record-123
```

## Content security policy

- **All versions (check installed), only if the app sets a policy:** a browser-side request to a new origin is blocked until the origin is in `connect-src`. You see a failed request and a policy message in the browser console, not a server error. Server-side fetches are not affected.
- **App Router development (check installed):** the script policy needs `'unsafe-eval'` for React's debugging tools. Production does not; do not ship it.

## Strict mode

- **App Router, 13.5.1+ (check installed):** strict mode is on by default. In development effects run twice on purpose. Fix the effect's cleanup; turning it off hides the bug. It does nothing in production.
- **Pages Router (check installed):** opt in with `reactStrictMode: true`.

## Stops

- The installed version is unknown: read it before applying any note (all gates).
- A note disagrees with your version's docs: the docs win (all versions; confirm the installed one).

## Done means

- The installed version was read and each note used matches its gate.
- The behaviour was checked on that install: the status line, the console message or the build output.

## Failure modes

- Applying a 16 note to a 15 project.
- Testing status codes or the policy only on the dev server; check a production build too.
