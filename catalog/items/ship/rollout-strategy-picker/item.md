---
name: rollout-strategy-picker
description: "Use when deciding how to deploy a change to live users: all at once, a few users first, or server by server (rolling, blue-green, canary, release directories). Sets the health signal, abort limit and way back; deploys nothing."
---
# Rollout strategy picker

Pick how one change goes out, and how it comes back, before anyone deploys.

## When to use

- "Blue-green or canary?" or "how do we ship this without downtime?"
- A big change is going out: release it gradually, or switch everyone at once?
- A risky change, a schema change or a new runtime is about to ship.

## Not for

- Deploying now with a known method. Use the normal ship step.
- Agreeing a plan before any work starts. This covers only how a finished change reaches users.
- A pre-release readiness review.

## Steps

1. Answer three questions from the project, not from memory: how many instances serve it; what a short outage or a bad release costs; whether old and new versions can run side by side (database schema, message shapes, API contracts, sessions, static asset names).
2. Pick:

| Situation | Choice |
|---|---|
| Versions cannot coexist | Split into expand, migrate, contract releases. If impossible, plan a short outage and say so |
| One host, brief blip accepted | Atomic release directory |
| One host, no blip, memory to spare | Two local instances behind the proxy |
| Several instances, compatible | Rolling |
| Instant switch back needed, double capacity affordable | Blue-green |
| Risky change, enough traffic and metrics | Canary with thresholds set in advance |

A one-host app usually needs release directories, not blue-green. With little traffic a canary shows nothing.

| File | Read when: |
|---|---|
| references/strategy-cards.md | a strategy needs detail |
| references/platform-table.md | the platform is known |
| references/health-endpoints.md | a health check is being defined |

3. Define the health signal and the abort threshold as numbers: which check, how long you watch, what error rate or latency stops it. A plain 200 is not proof; require the new version id and one real path.
4. Require configuration validation once at boot, with exit on error. The variable that selects production must not default silently to development. Secrets never live in code or the image.
5. Order the data work: additive migrations before the code switch, run once by one job and never by each instance; backfill before adding a constraint; set a lock timeout; destructive steps in a later release with a verified backup.
6. Build once and promote the same artefact.
7. Fill in the rollback list:
   - previous artefact exists and is named
   - exact command
   - old code works with the current schema
   - cache entries whose shape changed are cleared by narrow prefix, never the whole cache
   - who decides, on what signal, and how long you watch
   - rehearsed in pre-production
8. Stage config changes beside the live ones, so the switch is short and reverting means restoring the old file.
9. State the choice, why the others lost, the health signal, the abort threshold and the rollback command. Get the user's OK.

## Stops

- The way back is unknown.
- A destructive migration has no verified backup.
- Versions cannot coexist and nobody has accepted downtime.
- Any production action not yet approved.

## Done means

- One strategy is chosen with reasons.
- Health check and abort threshold are written.
- Config validation is present, or its absence is noted.
- The rollback list has no blank line.

## Failure modes

- A rollback is assumed to undo migrations. It does not.
- Blue-green with a shared database is treated as fully reversible; data written by the new version stays.
- Sessions or uploads on local disk vanish at the switch.
- A migration is run by hand on top of the pipeline's run.
- One failed probe during boot is read as a bad release. Allow retries.
