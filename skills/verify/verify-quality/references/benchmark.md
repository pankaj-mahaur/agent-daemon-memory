# Benchmark

Shared rules: [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- Someone claims a speedup ("2x faster", "removes the slow path").
- A hot path, algorithm or data structure changes.

## Skip when

- No speed claim and the code is not on a hot path.
- The machine is too noisy to measure (shared CI runner) and no stable runner exists — say so.

## Steps

1. Use the repo's bench setup first (`bench` script, `benches/`, pytest-benchmark, Go `testing.B`, criterion). Tool flags: probe `--help` at runtime.
2. Assert both versions return the same result first. Keep every result in a sink and print it, so the work cannot be optimised away.
3. Run before and after on the same machine, same input, interleaved, with warm-up.
4. Take at least 30 rounds per side. Report mean and standard deviation.
5. Test significance (Welch t, or the tool's own comparison). Report the effect size.
6. Compare relative numbers only; never compare absolute times across machines.

## Trust check

- |t| above about 2.7 (roughly p < 0.01 for 30+ rounds) or the tool reports a significant change.
- Both versions return the same result (the faster one is not skipping work).
- Variance is reported; a speedup smaller than one standard deviation is noise.

## Exit criteria

- The claim matches the measured change and it is significant, or the claim is withdrawn.

## Evidence to report

- Command, machine and runtime version, rounds, mean ± sd before and after, t value, the input size.

## Anti-patterns

- Single-run benchmarks.
- No warm-up on a JIT runtime.
- Benchmarking a dead-code-eliminated loop (result never used).
- Comparing numbers from different machines or a laptop on battery.

## Scaffold

**Ran:** `node bench.mjs` (node v26.13.1, temp folder, 30 rounds per side)
**Result:** `before 5.4971±2.1767 ms  after 0.5060±0.2270 ms  t=12.5 significant sink=825000000`
**Trust check:** first version XOR-ed results into the sink and printed `sink=0` (work could be dropped) → switched to a sum; the `assert.equal(before(data), after(data))` guard fails if `after` returns a different total

```js
import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
const before = (a) => a.reduce((s, x) => s + x, 0);
const after = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
const data = Array.from({ length: 1e5 }, (_, i) => i);
assert.equal(before(data), after(data)); // same result before timing
const ROUNDS = 30, ITERS = 50;
let sink = 0; // results are kept so the work cannot be optimised away
const time = (fn) => { const t = performance.now(); for (let i = 0; i < ITERS; i++) sink = (sink + fn(data)) % 1e9; return (performance.now() - t) / ITERS; };
for (let i = 0; i < 5; i++) { time(before); time(after); } // warm-up
const A = [], B = [];
for (let r = 0; r < ROUNDS; r++) { A.push(time(before)); B.push(time(after)); }
const stat = (x) => { const m = x.reduce((s, v) => s + v, 0) / x.length; const v = x.reduce((s, y) => s + (y - m) ** 2, 0) / (x.length - 1); return { m, v }; };
const a = stat(A), b = stat(B);
const t = (a.m - b.m) / Math.sqrt(a.v / A.length + b.v / B.length);
console.log(`before ${a.m.toFixed(4)}±${Math.sqrt(a.v).toFixed(4)} ms  after ${b.m.toFixed(4)}±${Math.sqrt(b.v).toFixed(4)} ms  t=${t.toFixed(1)} ${Math.abs(t) > 2.7 ? "significant" : "NOT significant"} sink=${sink}`);
```
