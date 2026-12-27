# Strategy cards

Read when: a strategy needs detail.

## Atomic release directory

- Runs: build into a new dated or commit-named directory, link shared env and uploads, move a current link, reload, check health, move the link back on failure.
- Needs: one host, disk for a few releases.
- Gains: fast switch and return. Costs: a restart drops requests briefly unless the process manager reloads gracefully.
- Not when: several hosts must switch together.

## Rolling

- Runs: replace one or a few instances at a time, waiting for readiness.
- Needs: two or more instances and compatible versions.
- Gains: little extra capacity. Costs: two versions serve at once; return takes another roll.
- Not when: versions cannot coexist.

## Blue-green

- Runs: bring up a full second set, test it, move traffic, keep the old set for a while.
- Needs: about double capacity.
- Gains: instant switch back of code. Costs: the database is usually shared, so data does not switch back.
- Not when: the host cannot hold two copies.

## Canary

- Runs: send a small share first, compare against the rest, step up.
- Needs: traffic splitting, per-version metrics, thresholds decided before the start.
- Gains: limits who is hurt. Costs: slow and more moving parts.
- Not when: traffic is too low to show a difference or versions are incompatible.
