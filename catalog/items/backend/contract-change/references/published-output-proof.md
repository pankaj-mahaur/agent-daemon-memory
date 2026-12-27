# Published output proof

Read when: a site build or another system reads your delivery API, snapshot or export.

1. Name exactly what that reader consumes.
2. Check whether the change reaches it. "Not reached", with evidence, is a valid result; stop there.
3. On a disposable copy of the data, run the old and new code over every published record. Report differing records by id and count.
4. Build twice from the same data. Differences point to clocks, random values or unordered sets.
5. Confirm that saving does not publish, and that a save with no change keeps its dates and triggers nothing.
6. Keep importers idempotent. A changed mapping needs a forced re-run.
7. A change in behaviour with the same shape still changes output. Draft a one-line heads-up to the reader's owner, or write why none is needed.

Trap: a development server that reloads, or a stored hash that is stale, can fake a difference or hide one. Rebuild both sides fresh.
