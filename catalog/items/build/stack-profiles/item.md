---
name: stack-profiles
description: "Use when comparing a project with a typical stack shape before a stack choice. Four cards: small product team, regulated organisation, internal tool, content site."
---
# Stack profiles

Read when: you want the usual constraints, pattern, floor and approvers for a kind of project before a stack decision.

The floors are relative, not numbers: set each target from your own measurements. To customise, copy a card, edit it and add your own.

## Pick a card

Collect first:

- Team size now and expected within a year.
- Release cadence.
- One of: customer product, internal tool, content site.
- Traffic forecast and monthly infrastructure budget ceiling.
- Hire for the stack, or train the team you have.
- Three success targets you can measure.

Then:

- Pick the card that fits the constraint that binds today, not the team you hope to have next year.
- Name at least two close cards and the trade-off between them.
- Where the project breaks a card's constraint, write that down. Do not stretch the card.
- A product and its marketing site are two profiles, not one.
- A small regulated team fits no card: take the small-team pattern and add the regulated card's gates and approvers.
- Read the Avoid line before you agree to the pattern.

## Customer product, small team

- **Fits:** one or two teams of engineers, releases daily or per change, a modest monthly budget, personal data only.
- **Pattern:** modular monolith, one relational database, server-rendered web framework, managed hosting, one observability tool. Cache optional; no queue until needed; feature flags simple or later.
- **Avoid:**
  - microservices: wrong team shape
  - your own container orchestration: the host already runs the runtime
  - event sourcing: too early
  - federated APIs: no second team
  - a heavy message broker: a database-backed queue is enough
  - service mesh: nothing to mesh
- **Floor:** set targets for API response time (typical and slow tail), mobile load and interaction delay, availability, deploy time and test coverage; keep them moderate, what a small team can hold.
- **Gates:** tests pass, no critical dependency vulnerabilities.
- **Approves:** the tech lead alone for the stack; add an on-call person for changes to live data, and the cost owner when a paid outside service is added.

## Large regulated organisation

- **Fits:** many engineers in several teams, a dedicated platform team, per-change releases behind strict gates, regulated personal, health or payment data, a large budget.
- **Pattern:** a service or modular monolith per business domain on a shared platform; very few languages; relational database with read replicas plus a warehouse; clustered cache; a named owner per queue topic; managed or own orchestration; secrets manager and feature flags required.
- **Avoid:**
  - a monolith without module boundaries: reviews break down
  - one database with no replicas
  - releases without feature flags
  - running with no platform team
  - a disaster-recovery runbook nobody has tested
- **Floor:** the strictest of the four cards for response time, availability and test coverage; also state how much data may be lost and how fast service must be back.
- **Gates:** tests; no high or critical vulnerabilities; static, dependency and container scans; canary, then smoke test.
- **Approves:** a senior architect plus an architecture board for stack changes; data owner, database specialist, on-call person and change board for live data moves; architect, security and finance for a new outside service.

## Internal tool

- **Fits:** a few builders, weekly or on-demand releases, a small signed-in audience, no search ranking, a very small budget.
- **Pattern:** look at a low-code internal-tool platform first. If custom, one web framework or a backend-generated admin interface, a shared or managed relational database (a read replica if it reads production), company single sign-on.
- **Avoid:**
  - design-system investment
  - the strictest accessibility tier (basic accessibility still applies when employees need it)
  - edge delivery tuning
  - orchestration and microservices
  - feature flags, usually unneeded
- **Floor:** the loosest of the four cards: page load that feels fine on the office network, availability for working use, light test coverage.
- **Gates:** tests pass.
- **Approves:** one tech lead, for everything.

## Content or marketing site

- **Fits:** a very small team, per-change releases, public data only, far more reads than writes, search traffic matters, a very small budget. Built apart from the product code.
- **Pattern:** static or mostly static generation with small interactive islands; content in files or a hosted content system; no backend, or edge functions only; CDN host; lightweight cookieless analytics; forms through a function or form service.
- **Avoid:**
  - a client-rendered single-page app: hurts search
  - a custom backend
  - a heavy server-component framework where static is enough
  - early personalisation
  - many third-party scripts
- **Floor:** set targets for mobile load, interaction delay, layout stability, first response, availability, deploy time and lab scores for performance, search and accessibility; be strict on speed.
- **Gates:** those scores, no broken links.
- **Approves:** engineering and marketing leads together; finance too for a costly new service.
