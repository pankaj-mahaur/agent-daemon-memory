---
name: test-policy
description: "Use when writing down a team's testing standards so everyone, new contributors included, knows the bar: required tests, what must pass to merge, coverage, mocking, flaky and skipped tests."
---
# Test policy

One file that settles the testing arguments of one project. Fill it from the project's own files and profile first, then ask only what they cannot answer, at most three questions (usually the coverage floors and the gating jobs). Save it where the project keeps its conventions; if a policy already exists, update that file.

## Fill in

- {project}: the project name
- {layers}: each test layer in use, its exact command, and one command that runs all
- {floors}: coverage floor per area, why, and the date it was decided. There is no default number. Sign-in and money may sit higher
- {flows}: the few user journeys tested end to end, and whether they gate a merge or a release
- {gate jobs}: which pipeline jobs block, cheap ones first, and which only report
- {fixtures}: where fixtures and factories live
- {quarantine}: how long a quarantined test may stay before it is fixed or removed

Choosing a layer: unit for pure logic, validation and transformation; integration for queries, handlers, middleware, files and outside calls (stand in for the outside part only); end to end for critical journeys, flows across services, and places that already broke when parts were joined. Many fast tests, few slow ones.

A coverage figure shows which lines ran, not whether any assertion would catch a bug.

## Skeleton

```markdown
# Test policy: {project}

## Layers and commands
{layers}

## Not tested
Pass-through calls to a library, layout and styling, one-line wrappers, constants,
type declarations, generated code (test the generator), tests that restate the code.
```

```markdown
## Writing a test
- Assert results and stored state through the public interface, not internal calls.
- The name reads as a behaviour. One behaviour per test: arrange, act, assert.
- A long setup becomes a factory.
- Select by role, then label, then visible text, then test id. Never by style class
  or tree position. An icon-only control gets an accessible name.
- Wait for a state or a name change. No fixed sleeps, no spinner timing.
- Replace only the edges (network, clock, randomness, payment, mail), never our own
  modules. Prefer a fake or provider sandbox; a patch must check the real signature.
- Keys come from the environment or seeded storage, never the repo. No real user data.
- Any order, repeatable: reset globals, timers, environment and network handlers;
  clean the database; use temporary directories.

## Coverage floors
| Area | Floor | Why | Decided |
|---|---|---|---|
{floors}

## Rules that do not bend
- A bug fix starts with a test that fails for that bug.
- Never disable or weaken a test to pass. A retry is a diagnostic, not a fix.
- A quarantined test has an owner, an issue and an expiry ({quarantine}).
```

```markdown
## Gates
End to end: {flows}
Pipeline: {gate jobs}
Fixtures and factories: {fixtures}
```

Filled example, for an invented booking app (not a recommendation):

```text
Layers: unit `run-tests unit`; integration `run-tests api`; end to end `run-tests e2e`; all `run-tests`
Floors: booking and payment | asked and recorded | money moves | <date>
        everything else     | asked and recorded | team choice | <date>
End to end: sign in, book a slot, cancel with refund; gates release
Pipeline: lint, types, unit, api block; e2e blocks release; visual diff reports only
Fixtures: tests/factories
```

The trap that costs most: every collaborator mocked, so the suite passes while only the glue between stand-ins was ever run.
