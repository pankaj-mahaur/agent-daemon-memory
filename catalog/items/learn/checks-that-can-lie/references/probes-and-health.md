# Probes, measurements and status

Read when: a probe, a measurement or a status output is the evidence, or many checks fail together.

## no-baseline: nothing to compare with, or one bad shape

- Looks like: a probe exits successfully with no baseline, or only searches for one kind of failure.
- Fix: a missing baseline is a failure. Also probe one target that is known to be broken.
- Canary: point the probe at a baseline path that does not exist. It must exit non-zero.

## broken-harness: many failures, one cause

- Looks like: a large number of tests fail together and are counted as regressions.
- Fix: open one complete failure output before counting. Look for a shared setup, path or environment error.
- Canary: set one harness option wrongly on purpose. It should be reported as a setup failure, not as test failures.

## wrong-tool: the measuring tool is wrong

- Looks like: an impossible or surprising number, for example a size measured while compressed, or a path argument rewritten by the shell.
- Fix: measure a second, independent way before changing any code.
- Canary: measure something whose value you already know. The tool must return that value.

## config-as-state: configuration reported as state

- Looks like: a status command shows what should be running, or succeeds with empty output.
- Fix: read the source of truth for the running state. Treat an empty result as unknown, never as nothing found.
- Canary: first run a query that must return rows. Zero rows means the query is broken.

## one-way-checker: only ever seen on one side

- Looks like: a checker was seen passing, or only failing, never both.
- Fix: for each defect keep one sample that has it and one that does not. A checker that cannot separate them is deleted.
- Canary: run both samples. The results must be opposite.
