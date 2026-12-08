# Fuzz testing

Throw large amounts of random or mutated input at code that takes untrusted input, and watch for crashes, hangs and broken contracts. Always time-boxed. Shared rules: `_core.md`.

## When

- Parsers, decoders, deserializers, file-format readers, protocol handlers, input validators.
- Code that reads user uploads, network input or anything an attacker controls.

## Skip when

- The code never sees untrusted input.
- No time in the budget: on the agent's cheap budget run seconds, not minutes; long runs belong to `verify-run` or the user.
- The only tool needs a toolchain that isn't installed (for example a fuzzer that needs nightly Rust) and the user hasn't OK'd it.

## Steps

1. State the contract: what may the target do with bad input? (Return an error / throw one error type; never crash, hang or allocate without bound.)
2. Seed a corpus from real examples and the repo's test fixtures.
3. Run time-boxed. Save every crashing input to a corpus folder and commit it as a regression test.
4. Tools per stack:
   - Go: native fuzzing `go test -fuzz=FuzzX -fuzztime=30s`, corpus in `testdata/fuzz` (built in; flags probe at runtime).
   - JS/TS: Jazzer.js `@jazzer.js/core`, `npx jazzer` (VERIFIED). Python: Atheris, Python 3.11–3.14 on Linux/macOS (VERIFIED). Rust: cargo-fuzz (needs nightly; probe at runtime). No tool: a time-boxed random loop (scaffold below).

## Trust check

- Plant a crash on a rare input shape: the fuzz run must find it within the time box and save the input.

## Exit criteria

- No crash, hang or contract break within the time box.
- Every crash found is fixed and its input kept as a regression test.

## Evidence to report

Target, contract, command, duration, executions, corpus path, crashes found (saved paths), the planted crash and its result.

## Anti-patterns

- Catching every exception in the harness, so nothing can fail.
- Running without a time box.
- Throwing away crashing inputs instead of keeping them as tests.
- Fuzzing a production endpoint.

## Scaffold

**Ran:** `node --test fuzz.test.mjs` (Node 26; no tool)
**Result:** about 25,000 executions in 2 s, no crash, 1 passed
**Trust check:** planted `TypeError` on inputs containing `é=`: a 3 s run failed and saved the input to `fuzz-crashes/`

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// Contract: returns an object or throws SyntaxError, nothing else.
export function parsePairs(s) {
  const out = {};
  for (const part of s.split(";")) {
    if (!part) continue;
    const i = part.indexOf("=");
    if (i <= 0) throw new SyntaxError(`bad pair: ${part}`);
    out[part.slice(0, i)] = part.slice(i + 1);
  }
  return out;
}

const BUDGET_MS = Number(process.env.FUZZ_MS ?? 2000);
const ALPHABET = "ab=;\\\u0000é🙂 \n";

test(`fuzz parsePairs for ${BUDGET_MS} ms (time-boxed)`, () => {
  const end = Date.now() + BUDGET_MS;
  let execs = 0;
  while (Date.now() < end) {
    const len = Math.floor(Math.random() * 40);
    let input = "";
    for (let i = 0; i < len; i++) input += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    execs++;
    try {
      assert.equal(typeof parsePairs(input), "object");
    } catch (e) {
      if (!(e instanceof SyntaxError)) {
        fs.mkdirSync("fuzz-crashes", { recursive: true });
        fs.writeFileSync(`fuzz-crashes/crash-${execs}.txt`, input);
        throw new Error(`crash on input saved to fuzz-crashes/crash-${execs}.txt: ${e.message}`);
      }
    }
  }
  console.log(`fuzz: ${execs} execs in ${BUDGET_MS} ms, no crash`);
});
```
