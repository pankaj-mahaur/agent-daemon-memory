---
name: deploy-addon
description: "Use when a project's own release rules and quirks need a short file that extends the general deploy steps. Says what goes in, builds it from the deploy facts and checks nothing is invented."
---
# Deploy add-on

A short project file that sits on top of the generic deploy steps. Offer it as a proposal after studying the project; never generate it unasked. Start a project with one rule line and a short playbook, and add the full add-on only when a trial deploy shows it helps.

## Inputs

- A filled deploy facts card. Without it the usual result is guessed hosts.
- The generic deploy contract and its version.

## Required parts

1. An id like `shop-deploy`: project name, then `deploy`.
2. The contract version it builds on. Hold only what differs or is specific; copied contract text drifts.
3. Environment table, reach by SSH alias name only, traffic path in one line, app layout, run-as user, service names, ports, neighbours never to touch.
4. Who approves deploy, push, merge, DNS or CDN change and server configuration change.
5. Steps: gates; confirm the change is merged if the server takes a branch; the exact deploy command and its success line; the live marker check; the rollback command.
6. Settings: which file, presence checks only, and which values need a restart or a new build.
7. A table of failures seen here: symptom, where to look, cause.
8. A line on what a rollback does not undo.
9. The date checked.

## Acceptance check

Compare the add-on with the card:

- Alias names, deploy command, marker, rollback command and the "does not undo" line are all present and identical.
- Every host and command in the add-on is on the card.
- No address, key path or secret appears.
- Each missing card field is an open question, not a guess.

A variant below can need facts that the card has no field for. Add them to the card first, check them there, then copy them into the add-on.

## Upkeep

Edit the add-on when the card changes. When they disagree, the card is the source: fix the add-on, and record which of the two was last checked against the server.

## Variants: web targets

All examples are invented.

| Target | Extra facts | Trap |
|---|---|---|
| Static site behind a CDN | build output folder, publish command, purge paths | A cache hit proves nothing; check the marker past the cache |
| One server with a reverse proxy | unit name, proxy test command | Test before reload; build-time variables need a new build |
| Release folders | keep count, shared env and data paths | Health check before and after the switch |

## Variants: services

| Target | Extra facts | Trap |
|---|---|---|
| Second unit on a side port | unit names, both ports, switch and stop order | Stopping the old unit before the new one is verified |
| Containers or compose | image tag or digest, service names | Act only on named services; no prune on a shared machine |
| Shared host | neighbour list, resource limits, shared logs | A global restart takes others down |
| Another person deploys | roles, expected output per command, message template | Sending a whole script instead of one command at a time |

## Example fragment

For an invented project `shop`, the add-on states: reach `shop-prod` (alias), deploy `./deploy.sh`, success line `release is live`, marker `/version` shows the new commit, rollback `./deploy.sh --previous`, not undone: database migrations.
