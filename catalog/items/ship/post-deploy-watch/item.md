---
name: post-deploy-watch
description: "Use when a release is out and needs watching: compare live URLs with a baseline for a set time, report drift and late errors, give a go or no-go, or compare staging with production."
argument-hint: "[urls and minutes]"
---
# Post-deploy watch

Compare the live site with how it behaved before the release, for a fixed window.

## When to use

- A risky merge or dependency upgrade is going live.
- The user asks for the site to be watched for a while after a deploy.
- Staging and production responses need a side by side comparison.

## Not for

- Deciding how to undo a bad release: use rollback-release.
- Doing the deploy, or designing a dashboard.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| scope | the listed URLs |
| roles | none |
| gate | per-action |
| isolation | none |

1. Get the URL list (home, the changed pages, the key API and health endpoints), the window and interval, the stop time and the rollback command. Never run open-ended.
2. Take the baseline before the deploy. Per URL: status, body size, a marker that must be present (a heading or call to action), the version string, median response time of a few requests, and, if a browser is available, console errors, failed requests, largest contentful paint and layout shift. Without one, say the paint, shift and console rows are not checked. If the deploy already happened, say there is no baseline: only the fixed limits and a staging comparison remain.
3. After the deploy, first prove the new build is answering: the version string changed. Read the cache status and age headers and add a unique query string. An answer from the edge cache is a void probe, neither pass nor fail.
4. Pick a mode: quick (one pass), sustained (each interval until the window ends) or diff (staging and production).
5. Judge each pass against limits kept in one block at the top of the probe script. These are starting values; adjust them for the site:

| Level | Condition |
|---|---|
| critical | expected 200 now differs; any 5xx from an API; marker missing; more than 5 new console errors; largest contentful paint over 4 s |
| warning | paint time up over 500 ms; layout shift over 0.1; response time over twice baseline; new console warnings; body size much changed |
| info | small timing differences; new third-party requests |

   Count only errors the baseline did not have. A fixed limit already exceeded in the baseline is reported as old, not critical. A large drop in body size is suspicious: error pages often answer 200.
6. On one failed probe, check the probe itself once (network, address, tool) before calling it critical.
7. Critical: stop, show the evidence, print the rollback command and leave running it to the user. Window over with no critical: report clean and list the warnings.
8. With server access, also read the logs and check that the service has not been restarting. Empty log output can mean you lack permission to read it.
9. Report per URL: value, baseline, difference. Then the verdict, the void probes and what was not checked.

## Stops

- The first confirmed critical.
- The stop time or the end of the window.
- Every probe void: report "no verdict", not clean.

## Done means

- The verdict rests on non-void probes of the new build.
- A critical came with evidence and the rollback command.
- Any lesson about a missing check was offered at wrap-up.

## Failure modes

- "It returns 200, so it is up": it may be the old cached page or an error page.
- The baseline was taken after the deploy, so it matches the broken state.
- Only the home page was watched while the changed path failed.
- Only reads were probed; a broken form or login needs its own marker or a manual try.
