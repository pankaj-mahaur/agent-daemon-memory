# Post-release: profiling

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A latency or CPU regression shows up after a release and the hot code is unknown.
- Before a speed fix, to find what to fix.

## Skip when

- No measured problem; profile when a number says so.
- The question is "is it faster" (use a benchmark), not "where is the time".

## Steps

0. Check `kubectl config current-context` and the terraform workspace before any cluster or state command; if it looks like production or is unknown, skip the step and report it as not run. Live-cluster or state commands need a named non-production context that the user's request already allows; without it, skip them and report it.
0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and go on.
0. npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (first-time npx or uvx fetch, docker pull, a profiler install) is skipped and reported, unless the user already asked for it.
1. Reproduce locally first with a CPU profile:
   - Node: `node --cpu-prof --cpu-prof-dir=prof app.mjs` writes a `.cpuprofile` (open in Chrome DevTools).
   - Python: `py-spy record -o out.svg -- python app.py` (or `--pid` on a local process).
   - Go: `go test -cpuprofile cpu.out` then `go tool pprof cpu.out`.
2. Continuous profiling (Pyroscope, Go `net/http/pprof`) is written as config only, behind auth and not on a public port. Turning it on in a shared env needs an OK (R1).
3. Read the top frames by self time, then by total time. Fix one thing, profile again.
4. Profiles can hold paths, args and memory contents; do not upload them to public places (R4).
5. clinic.js is not a default: it is unmaintained (per the plan's production research, r6 and r2 notes). Use the runtime's own profiler.

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report for the user to see.
- The profile covers the slow path (the hot function appears in it).
- The after-profile shows the frame shrank, and a benchmark confirms the speedup.
- Any pprof or profiler endpoint in the diff is behind auth.

## Exit criteria

- The hot frame is named with its share of samples, and a fix or a ticket follows.

## Evidence to report

- Profile command, profile file name, top 3 frames with percentages.

## Anti-patterns

- Guessing the hot spot without a profile.
- `/debug/pprof` open to the internet.
- Profiling a debug build or a cold JIT run only.

## Scaffold

A tiny CPU-bound script profiled with the built-in Node profiler, plus a check that the hot function shows up. Save as `hot.mjs` and `top.mjs`:

**Ran:** `node --cpu-prof --cpu-prof-dir=prof hot.mjs && node top.mjs` (temp dir, Node 26, 8 Dec 2026)
**Result:** exit 0, printed `slowFib 50%, (idle) 14%, compileForInternalLoader 14%`
**Trust check:** `top.mjs` exits 1 unless the known hot function is the top self-time frame.
**Not run:** tool absent (py-spy)

```js
// hot.mjs
function slowFib(n) { return n < 2 ? n : slowFib(n - 1) + slowFib(n - 2); }
console.log(slowFib(30));
```

```js
// top.mjs: print the top self-time functions of the newest .cpuprofile in ./prof
import { readdirSync, readFileSync } from "node:fs";
const f = readdirSync("prof").filter((x) => x.endsWith(".cpuprofile")).sort().at(-1);
const p = JSON.parse(readFileSync(`prof/${f}`, "utf8"));
const byId = new Map(p.nodes.map((n) => [n.id, n]));
const self = new Map();
for (const id of p.samples) { const name = byId.get(id).callFrame.functionName || "(anon)"; self.set(name, (self.get(name) ?? 0) + 1); }
const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 3);
console.log(top.map(([n, c]) => `${n} ${((100 * c) / p.samples.length).toFixed(0)}%`).join(", "));
if (top[0][0] !== "slowFib") process.exit(1);
```
