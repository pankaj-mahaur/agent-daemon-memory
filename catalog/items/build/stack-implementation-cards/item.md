---
name: stack-implementation-cards
description: "Use when implementing in Next.js, Django, FastAPI, Express, Fastify, Expo, a static site, a Python library or a Go service: where code goes, which checks to run and costly traps."
---
# Stack implementation cards

Read only your card. Confirm each line against the repository (lock file, config, scripts); the repository wins. Framework behaviour that depends on a version needs the official docs. Checked: 2026-12-25.

## Next.js and React

- Where: routes and layouts in whichever router the repo uses (app or pages), route handlers beside them, shared components, hooks and lib folders. In the app router, components are server components unless state or events need the client.
- Reuse first: API client, date and debounce helpers, auth and role check, toast, form and select, cache revalidation.
- Checks: type check, lint, tests, production build.
- Traps:
  - a secret under the `NEXT_PUBLIC_` prefix reaches the browser
  - a fetch in an effect with no cancellation
  - stale pages after a write with no revalidation
  - hydration mismatch from time, random or browser-only values
  - a server action or route handler with no authorisation check of its own; a page-level check does not cover it

## Django and REST framework

- Where: one app per domain with models, serializers, views, permissions and migrations inside it.
- Checks: framework system check, a check for missing migrations, tests.
- Traps:
  - a list view that issues one query per row
  - a model change with no migration
  - a view with no permission class that falls back to an open default
- More conventions: the Django conventions card (with DRF), if you have it.

## FastAPI

- Where: a router per feature; request and response models apart from database models; services; dependencies for session, current user and permissions.
- Reuse first: auth and session dependencies, settings object, error handlers, pagination.
- Checks: import the app, lint, format check, type check if set up, tests with the test client.
- Traps:
  - a blocking call inside an async handler stalls every request
  - a database object returned with no response model leaks fields
  - one session shared across requests, or never closed
  - a path parameter route declared before a fixed path swallows it
  - one route missing the auth dependency

## Express or Fastify

- Where: a route module or plugin per resource, thin handlers, services, schema validation at the edge, middleware or hooks for auth and errors.
- Reuse first: validator, error handler, auth hook, logger.
- Checks: type check if typed, lint, tests with in-process requests, start the server once.
- Traps:
  - Express 4 does not catch a rejected promise from a handler; Express 5 does
  - middleware or plugin registration order changes behaviour
  - in Fastify, encapsulation hides a plugin's decorators and hooks from its siblings
  - a body with no schema or size limit
  - an error path that responds twice, or never

## Expo and React Native

- Where: screens in the router or screens folder; components, hooks, API and storage modules; native settings in the app config.
- Reuse first: API and storage wrappers, theme, shared inputs and lists.
- Checks: type check, lint, tests, a bundle export, and a device or simulator run for anything native or visual.
- Traps:
  - a new native library needs a new native build, not a reload, and may add permissions
  - anything in the app bundle is readable, secrets included
  - a long list without virtualisation
  - keyboard, safe area and permission behaviour differ per platform
  - an over-the-air update that needs native code the installed app lacks

Report device or store behaviour you did not see as not verified.

## Astro or another static generator

- Where: pages, layouts, components, content collections, public assets.
- Reuse first: layout, head and SEO component, image helper.
- Checks: content and type check, build, preview and look at the pages, link check.
- Traps:
  - build-time data shown as if it were live
  - a browser API used during the build
  - base path or relative links that break once deployed
  - client script shipped where none is needed
  - unescaped raw HTML, or content that only fails schema at build

## Python library

- Where: a `src` layout package, a deliberately exported public surface, tests beside it, metadata in the project file.
- Reuse first: exception types, logger naming, config handling.
- Checks: lint, format check, type check, tests, build the distribution and install it in a clean environment.
- Traps:
  - tests pass against the source tree while the built package misses files
  - a public name or signature changed with no deprecation period
  - a mutable default argument
  - side effects at import, including configuring global logging
  - dependency bounds too tight, or absent

## Go service

- Where: a `cmd` folder for entry points, `internal` packages for logic, thin handlers, context passed down.
- Reuse first: error wrapping, middleware, config loader, logger.
- Checks: vet, build, tests with the race detector, the configured linter.
- Traps:
  - an ignored error
  - a goroutine with no way to stop, or a map written without synchronisation
  - a context not passed on, so cancellation is lost
  - the default HTTP client and a zero-value server have no timeouts
  - a response body left open; a `defer` inside a loop runs only when the function returns

## After the card

Screen and server correctness still applies: cancelled async work, cache invalidation, one permission path, decimal types for money.
