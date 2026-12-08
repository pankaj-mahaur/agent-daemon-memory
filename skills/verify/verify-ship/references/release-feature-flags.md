# Release: feature flags

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- New code ships dark behind a flag, or a flag is added, changed or removed.

## Skip when

- The change is small, safe to roll back by deploy, and nobody asked for a flag. Flags are debt.

## Steps

1. Read flags through one wrapper (OpenFeature API or a thin wrapper in its shape). Every call passes a safe default.
2. The wrapper returns the default on any abnormal execution: provider error, timeout, wrong type, unknown key. OpenFeature evaluation is specified to do this; keep it in your wrapper too.
3. New flags default off (R3).
4. Flag keys are constants in code. Never build a key from user input.
5. Test both branches: flag on and flag off, plus provider failure.
6. Record owner, expiry date and a cleanup ticket for each flag.

- Remote gate: validate client-side only by default. Anything that contacts a cluster, registry, monitoring backend (Prometheus, tracker API) or cloud API needs a named non-prod context and a per-run user OK. First run `kubectl config current-context` (or the tool's equivalent); if it looks like prod or is unknown, stop and ask.
- If a tool named here is absent, report `not run: tool absent` and ask. Do not add a tool, dependency or config on your own. Use npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally; any download (first npx/uvx fetch, docker pull, a promtool or kubeconform binary) needs the user's OK first.

## Trust check

- A test forces the provider to throw and asserts the old path runs.
- The off branch is the current behavior, unchanged.
- No flag value is logged with user data next to it.
- Any loosened or tuned threshold, deleted or silenced alert, or flipped flag default in the diff is listed in the report and needs user approval.

## Exit criteria

- Both branches and the failure path pass tests; default is off; owner, expiry and cleanup ticket recorded.

## Evidence to report

- Test command and result line, flag key, default, owner, expiry, cleanup ticket.

## Anti-patterns

- Calling the vendor SDK directly in many places.
- A default of on for an untested path.
- Flags with no expiry that live forever.
- Testing only the on branch.
- Turning a flag on in production from the agent.

## Scaffold

Wrapper with an in-memory provider, run with node:test in a temp dir.

```js
// flags.mjs
// Registry entry for each flag: { key: "new-checkout", default: false, owner: "checkout team", expires: "2027-03-01", cleanup: "TICKET-123" }
export function makeFlags(provider) {
  return {
    async getBoolean(key, defaultValue = false) {
      if (!/^[a-z0-9-]+$/.test(key)) return defaultValue; // keys are constants
      try {
        const r = await provider.resolveBoolean(key, defaultValue);
        return typeof r?.value === "boolean" ? r.value : defaultValue;
      } catch {
        return defaultValue; // abnormal execution returns the default
      }
    },
  };
}
export function memoryProvider(values) {
  return { async resolveBoolean(key, d) { return key in values ? { value: values[key] } : { value: d }; } };
}
```

```js
// flags.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeFlags, memoryProvider } from "./flags.mjs";
const render = async (f) => ((await f.getBoolean("new-checkout")) ? "new" : "old");
test("on", async () => assert.equal(await render(makeFlags(memoryProvider({ "new-checkout": true }))), "new"));
test("off", async () => assert.equal(await render(makeFlags(memoryProvider({ "new-checkout": false }))), "old"));
test("missing: default off", async () => assert.equal(await render(makeFlags(memoryProvider({}))), "old"));
test("provider throws", async () => assert.equal(await render(makeFlags({ resolveBoolean() { throw new Error("down"); } })), "old"));
test("bad key", async () => assert.equal(await makeFlags(memoryProvider({ "x y": true })).getBoolean("x y"), false));
```

```sh
node --test flags.test.mjs
```

**Ran:** `node --test flags.test.mjs` (Node 26, temp folder, in-memory provider)
**Result:** 5 passed, 0 failed
**Trust check:** planted bug (wrapper rethrows instead of returning the default): 4 passed, 1 failed (provider throws).
