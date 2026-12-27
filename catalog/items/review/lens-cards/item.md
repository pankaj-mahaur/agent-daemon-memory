---
name: lens-cards
description: "Use when deciding what to look for in a review, or briefing reviewers with one angle each. Checklists for security, data migration, API, UI and more: what to check, skip and prove."
---
# Reviewer lens cards

Read when: you brief a reviewer or set up a review panel and need to say what it should look for.

Read only the cards you pick, by heading.

## How to use a card

- Give the reviewer the change or slice and its card, with no explanation from whoever wrote the work. It may read surrounding code.
- The skip line is part of the card. Without it a reviewer invents work.
- A finding needs a failing scenario: input or state, path, wrong outcome. With none, it is a question.
- The reviewer reports and does not fix.
- Blocker: wrong result on the normal path, security hole, data loss, unversioned breaking change. Should-fix: wrong under realistic edge conditions, a race, a missing test for a real behaviour change. Note: clarity and small cleanup.
- With 0 to 100 scoring: 80 and up reads as Blocker-grade, 50 to 79 as Should-fix, below 50 as Note or dropped. The card's severity map still decides the class of harm.

## Lens sets by change type

Pick a set instead of running every card.

| Set | Cards |
|---|---|
| lenses-web-ui | correctness, accessibility, design-fidelity |
| lenses-api-change | api-contract, security-auth |
| lenses-data-migration | data-and-migrations, deploy-and-ops |
| lenses-docs-only | docs-drift |
| lenses-infra | deploy-and-ops, secrets-and-config, cost-and-spend |

## correctness

- Check: logic errors, off by one, wrong branch, boundary input (empty, null, huge, duplicate, out of order, second call, retry).
- Skip: style, naming, formatting.
- Evidence required: an input traced to a wrong output.
- Severity map: Blocker: the normal path is wrong. Should-fix: an edge case is wrong. Note: intent is unclear.

## test-gap

- Check: changed behaviour with no test; tests that assert nothing about the change.
- Skip: coverage figures for untouched code.
- Evidence required: the behaviour that could break while all tests stay green.
- Severity map: Blocker: untested money, data or access path. Should-fix: untested non-trivial change. Note: a minor case.

## test-vacuity

- Check: tautological assertions, checks that cannot fail, mocks that hide the path, disabled or weakened tests.
- Skip: slow tests.
- Evidence required: a wrong implementation that still passes (try it on a copy).
- Severity map: Blocker: a release gate test that cannot fail. Should-fix: a weakened assertion. Note: a redundant test.

## silent-failure

- Check: swallowed errors, empty catch, fallbacks that hide a failure, success reported on error, missing await, partial writes, no timeout, no return after sending a response.
- Skip: logging style.
- Evidence required: the failure and what the caller then believes.
- Severity map: Blocker: data lost or false success. Should-fix: failure hidden from operators. Note: a log with too little context.

## state-and-concurrency

- Check: races, stale state, double submit, retries that repeat billed work, cache invalidation.
- Skip: races with no shared state.
- Evidence required: an interleaving or sequence of events.
- Severity map: Blocker: double charge or corrupted data. Should-fix: a stale view. Note: harmless redundancy.

## type-design

- Check: types that allow invalid states, casts that hide bugs, a shared enum drifting between layers (singular against plural and the like).
- Skip: type style.
- Evidence required: a value the type accepts and the code mishandles.
- Severity map: Blocker: drift that bypasses a check. Should-fix: an unsafe cast. Note: a loose type.

## comment-rot

- Check: comments that contradict the code or describe removed behaviour.
- Skip: missing comments.
- Evidence required: the comment beside the contradicting line.
- Severity map: Blocker: a comment that would lead a caller to misuse the code. Should-fix: a misleading comment. Note: a stale remark.

## api-contract

- Check: request and response shapes, versioning, error contract, new required fields with no default.
- Skip: internal renames.
- Evidence required: an existing client call that now fails.
- Severity map: Blocker: deployed clients break. Should-fix: inconsistent errors. Note: naming of a new field.

## data-and-migrations

- Check: irreversible steps, missing backfill, what happens to existing rows, index and lock impact, safe re-run.
- Skip: ORM style.
- Evidence required: an existing data state that fails or is lost.
- Severity map: Blocker: data loss or a long lock. Should-fix: missing index or backfill. Note: missing reverse step with low risk.

## docs-drift

- Check: docs and examples that no longer match the code, stale counts, dead paths.
- Skip: prose style.
- Evidence required: the doc line and the fact that contradicts it.
- Severity map: Blocker: instructions that damage or block. Should-fix: a wrong usage example. Note: a stale count.

## simplifier

- Check: dead code, needless abstraction, duplicated helpers, unused options.
- Skip: working code that is only unfashionable.
- Evidence required: proof of no use, or the existing helper.
- Severity map: Blocker: rare: a duplicate that already diverged. Should-fix: duplication. Note: cleanup.

## security-auth

- Check: sessions, identity, authorisation and ownership on every new route and object, request forgery and origin checks, rate limits, client-side gates with no server check.
- Skip: hardening advice with no reachable path.
- Evidence required: a request by a role or anonymous caller and what it gets.
- Severity map: Blocker: a reachable bypass. Should-fix: a missing throttle. Note: hardening.

## security-input

- Check: injection, unsafe deserialisation, uploads, path traversal, output encoding, formula injection in spreadsheet exports.
- Skip: paths that no real request can reach.
- Evidence required: the payload and the sink it reaches.
- Severity map: Blocker: exploitable now. Should-fix: needs a rare precondition. Note: defence in depth.

## secrets-and-config

- Check: secrets in code, logs or client bundles, environment handling, defaults that fail open, wildcard cross-origin with credentials.
- Skip: values in files clearly marked as examples.
- Evidence required: where the value lands, or which unset variable opens what; never print the value.
- Severity map: Blocker: a real secret exposed. Should-fix: a fail-open default. Note: naming.

## privacy-and-personal-data

- Check: personal data in logs, exports, prompts and screenshots; retention; consent.
- Skip: anonymised fixtures.
- Evidence required: which field reaches which place.
- Severity map: Blocker: exposure to the wrong party. Should-fix: over-collection or no retention limit. Note: wording.

## dependency-and-supply-chain

- Check: need for a new package, upkeep, licence, size, install scripts, lockfile changes, overlap with what is there.
- Skip: routine version bumps with no advisory, no new or changed install script, no new transitive package and no change of source or maintainer.
- Evidence required: the package and the concrete risk.
- Severity map: Blocker: a known exploitable or suspicious script. Should-fix: unmaintained or duplicate package. Note: size.

## licence-and-provenance

- Check: licences of code, model weights, media and text; attribution; record of origin.
- Skip: licences of build tools that are not shipped.
- Evidence required: the shipped item and the missing or conflicting term.
- Severity map: Blocker: use not permitted. Should-fix: missing attribution. Note: incomplete record.

## accessibility

- Check: keyboard path, focus, accessible names, contrast over the real background, reduced motion.
- Skip: visual choices that are only preference.
- Evidence required: the user action that cannot be done or read, with the element.
- Severity map: Blocker: a task is impossible. Should-fix: a serious barrier. Note: polish.

## product-and-first-use

- Check: first-use path, unhappy paths, delivery order, product decisions made silently, whether the request is met.
- Skip: implementation detail.
- Evidence required: the user's steps to the dead end, or the request line left unmet.
- Severity map: Blocker: the core ask is unmet. Should-fix: a confusing empty or error state. Note: a suggestion.

## design-fidelity

- Check: measured differences from the design contract: tokens, spacing, radii, motion.
- Skip: taste.
- Evidence required: the contract value against the rendered value.
- Severity map: Blocker: broken layout. Should-fix: a visible mismatch. Note: a tiny offset.

## copy-and-voice

- Check: clarity, banned phrasing, point first, length, match to the voice guide.
- Skip: correctness of the subject matter (another lens).
- Evidence required: the sentence and the rule it breaks.
- Severity map: Blocker: text that misleads. Should-fix: unclear text. Note: wording.

## performance

- Check: N+1 queries, waterfalls, unbounded lists, hot-path allocations, bundle cost.
- Skip: micro-optimisation with no measure.
- Evidence required: the data size or count at which it hurts.
- Severity map: Blocker: outage or timeout at real scale. Should-fix: measurable slowness. Note: small gain.

## deploy-and-ops

- Check: rollback, migration order, config per environment, health checks, effect on neighbouring services.
- Skip: infrastructure preference.
- Evidence required: the deploy step and what fails there.
- Severity map: Blocker: cannot roll back, or breaks a neighbour. Should-fix: missing config or check. Note: docs.

## cost-and-spend

- Check: billed calls, loops that can run away, missing caps, paid machines left on.
- Skip: free-tier calls under the cap.
- Evidence required: the trigger and how spend grows.
- Severity map: Blocker: unbounded spend. Should-fix: missing cap or alert. Note: waste.

## compliance-framework

- Check: clauses of the chosen framework, sampled against real records.
- Skip: clauses outside the chosen scope.
- Evidence required: the clause, the record sampled and the gap.
- Severity map: Blocker: a clause is unmet. Should-fix: weak evidence. Note: record hygiene.

## claims-verifiability

- Check: statements that need a measure or baseline to be true, absolute words.
- Skip: choices of marketing tone.
- Evidence required: the sentence and the missing measure.
- Severity map: Blocker: a false public claim. Should-fix: an unproven claim. Note: soften the wording.

## learnings-and-rules

- Check: the user's accepted lessons and project rules that apply to this change.
- Skip: rules from other projects.
- Evidence required: the rule and the line that breaks it.
- Severity map: Blocker: a hard rule is broken. Should-fix: a convention is broken. Note: a reminder.
