# Formal verification (lightweight)

Shared rules: [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A protocol, lock, retry loop, state machine or permission lattice changes.
- An invariant matters ("never two leaders", "a deleted user can never read") and tests only sample it.
- The repo already has specs (`*.tla`, `*.als`, `*.dfy`, Kani harnesses).

## Skip when

- Plain data transforms that tests and types already cover.
- No spec exists and the change is small — prefer property tests (`verify-tests`).

## Steps

1. Look for existing specs and the repo's command first. Update the spec with the code.
2. Pick the lightest tool that fits:
   - Types: encode the state machine in the type system (tagged unions, exhaustive matches). Cheapest proof.
   - TLA+ (TLC or Apalache), Alloy, Dafny: commands unverified — probe `--help` at runtime; all need their toolchain (TLA+ and Alloy need Java).
   - Rust: Kani (VERIFIED: `cargo kani`).
   - No tool: an explicit-state check in the repo's own language (see Scaffold).
3. State the model bounds: number of processes, values, steps.
4. Inject one bad transition and confirm the checker finds a counterexample.

## Trust check

- The checker reports a counterexample for a seeded bug. A checker that never fails proves nothing.
- The invariant is written down and matches the claim in words.
- Bounds are reported; "holds" means "holds within these bounds".
- The spec diff is reported, and invariants are unchanged unless the user asked to change them.

## Exit criteria

- All invariants hold within stated bounds and the seeded bug is caught.

## Evidence to report

- Tool and version, spec file, invariants, bounds, states explored, the seeded-bug counterexample length.

## Anti-patterns

- A spec that drifts from the code it claims to model.
- Bounds so small (1 process) that the bug cannot appear.
- Weakening the invariant until it passes.
- Claiming a proof when only a bounded check ran.

## Scaffold

TLA+ was not run: tool absent (no Java on the test machine). An explicit-state check in node was run instead.

**Ran:** `node check.mjs` (node v26.13.1, temp folder)
**Result:** `mutual exclusion holds: 8 states explored`
**Trust check:** `BUGGY=1 node check.mjs` drops the lock test → `VIOLATION after 4 steps: …`, exit 1

```js
// check.mjs — explore every state of a 2-process lock; assert mutual exclusion.
// BUGGY=1 drops the lock test to show a counterexample is found.
const BUGGY = process.env.BUGGY === "1";
const init = { pc: ["idle", "idle"], lock: null };
const next = (s) => { const out = [];
  for (const i of [0, 1]) { const pc = s.pc[i];
    if (pc === "idle") out.push({ ...s, pc: s.pc.map((p, j) => j === i ? "want" : p) });
    if (pc === "want" && (BUGGY || s.lock === null)) out.push({ pc: s.pc.map((p, j) => j === i ? "crit" : p), lock: i });
    if (pc === "crit") out.push({ pc: s.pc.map((p, j) => j === i ? "idle" : p), lock: null }); }
  return out; };
const seen = new Map([[JSON.stringify(init), null]]), queue = [init];
while (queue.length) { const s = queue.shift();
  if (s.pc[0] === "crit" && s.pc[1] === "crit") { const trace = []; for (let k = JSON.stringify(s); k; k = seen.get(k)) trace.unshift(k);
    console.log(`VIOLATION after ${trace.length - 1} steps: ${trace.join(" -> ")}`); process.exit(1); }
  for (const n of next(s)) { const k = JSON.stringify(n); if (!seen.has(k)) { seen.set(k, JSON.stringify(s)); queue.push(n); } } }
console.log(`mutual exclusion holds: ${seen.size} states explored`);
```
