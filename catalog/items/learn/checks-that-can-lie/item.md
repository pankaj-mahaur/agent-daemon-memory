---
name: "checks-that-can-lie"
description: "Use when a test, gate, probe or status check is green and about to be trusted, or everything fails at once. Twenty-three ways a check passes without testing, each with a fix and a canary."
---

# Checks that can lie

A check proves something only if it can fail. These are the ways one reports success anyway, for tests, build gates, probes, status commands and measurements.

## Ten-second self-test

Break only a copy, a branch or a disposable environment, never a live service or real data, and save the original first.
For a live check, leave the service alone and point the check at a target known to be broken.

1. Break on purpose the one thing the check is meant to protect.
2. Run the check the same way you normally run it.
3. Pass condition: it goes red, and the message names what you broke.
4. Restore, run again, and see green.

If it stays green, or goes red for another reason, do not trust it yet. Find the case below.
If everything is red, read one full failure first.

## The cases

Each has a short id that stays the same, so a review note can cite it.

| Read when: | File | Ids |
|---|---|---|
| a test suite is the evidence | `references/unit-tests.md` | `only-caller`, `reply-ignored`, `serialised-race`, `tidy-data`, `look-only`, `shared-control`, `seed-missing`, `wide-cleanup` |
| a gate, guard or dry run is the evidence | `references/gates-and-dry-run.md` | `one-source`, `comment-match`, `text-not-behaviour`, `early-refusal`, `unreached-guard`, `dry-run-gap`, `stale-gate`, `name-exemption` |
| a probe, measurement or status output is the evidence | `references/probes-and-health.md` | `no-baseline`, `wrong-tool`, `config-as-state`, `one-way-checker` |
| many checks fail together | `references/probes-and-health.md` | `broken-harness` |
| a running build or a published file is the evidence | `references/deploy-and-media.md` | `old-server`, `user-sees-breakage` |

## When a canary does not go red

- Confirm the check ran at all: the run count or log shows it.
- Confirm your breakage was in the code, file or data the check actually reads.
- Fix the check before the product, then repeat the canary.
- A canary that the old, broken check also rejects proves nothing. Choose one that only the repaired check rejects.

## Before you report

- Each case that applies has been tried with its canary.
- Anything not tried is reported as not verified.
- Every deliberate breakage is undone and the suite is green again.
