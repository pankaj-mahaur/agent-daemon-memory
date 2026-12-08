# Evidence format

Report every verification in this shape, one block per technique. Keep it short; no raw logs.

```
Verified: <what changed, one line>
- <technique>: `<exact command>` → exit <code>; <pass> passed, <fail> failed, <skip> skipped (<duration>)
  trust: red before the fix (<failing test name>), green after; hand mutation <what you changed> → red
  extra: <seed / execs / coverage delta / mutation score, when the technique has one>
- <technique>: not run: <reason> (budget, no tool, needs the user's OK, needs a human or infra)
Test changes: <none | list: removed assertion in X (why), new skip in Y (why), snapshot Z updated (why)>
Not verified: <what is still unproven>
Next step: <one line>
```

Rules:

- Counts come from the runner's output, never from memory or a guess.
- A non-zero exit is a failure even if the counts look fine.
- "0 tests ran" is not a pass. Check the count is what you expect for the files you changed.
- A partial run says so: "ran test/price.test.mjs only".
- Nothing applicable: `no applicable technique: <reason>; ran nothing`.
- Budget skip: `skipped (budget: 60 s — run verify-run for the full plan)`.
- Strip secrets, tokens, personal data and full URLs with credentials from any command you quote.

Example:

```
Verified: discount rounding in total()
- unit: `node --test test/price.test.mjs` → exit 0; 4 passed, 0 failed, 0 skipped (41 ms)
  trust: hand mutation `100 - pct` → `100 + pct` → 1 failed; restored → green
- regression: `node --test test/price.regression.test.mjs` → exit 0; 1 passed
  trust: red on the unfixed code (expected 0.3, got 0.30000000000000004), green after
Test changes: none
Not verified: rounding for currencies with 3 decimals
Next step: none
```
