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

- Remote gate: validate client-side only by default. Anything that contacts a cluster, registry, monitoring backend, error tracker, flag service or cloud API needs a named non-prod target and a per-run user OK. Check the target first: `kubectl config current-context` for clusters, the Prometheus URL, the tracker org/project, the flag service environment key. If it looks like prod or is unknown, skip the step and report it as not run.
- Never read or use prod credentials or secrets; DSNs, tokens and keys stay in env and out of logs and reports.
- If a tool named here is absent, report `not run: tool absent` and go on. Do not add a tool, dependency or config on your own. Use npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally; any download (first npx/uvx fetch, docker pull, a promtool or kubeconform binary) is skipped and reported, unless the user already asked for it.

## Trust check

- A test forces the provider to throw and asserts the old path runs.
- The off branch is the current behavior, unchanged.
- No flag value is logged with user data next to it.
- Any loosened or tuned threshold, deleted or silenced alert, or flipped flag default in the diff is listed in the report for the user to see.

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

Flag registry and wrapper with an in-memory provider.

**Ran:** `node --test flags.test.mjs` (Node 26, temp folder, no SDK)
**Result:** 6 passed, 0 failed
**Trust check:** planted bug (registry entry `default: true` with no owner): 3 passed, 3 failed.

```js
// flags.mjs
// One registry: every flag has a safe default (off), an owner, an expiry and a cleanup ticket.
export const FLAGS = {
  "new-checkout": { default: false, owner: "checkout team", expires: "2027-03-01", cleanup: "TICKET-123" },
};
// Thin wrapper in the OpenFeature shape: every read returns the default on abnormal execution.
export function makeFlags(provider) {
  return {
    async getBoolean(key) {
      const def = FLAGS[key]?.default ?? false; // unknown keys (never from user input) read as off
      if (!FLAGS[key]) return def;
      try {
        const r = await provider.resolveBoolean(key, def);
        return typeof r?.value === "boolean" ? r.value : def;
      } catch {
        return def;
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
import { FLAGS, makeFlags, memoryProvider } from "./flags.mjs";
const render = async (f) => ((await f.getBoolean("new-checkout")) ? "new" : "old");
test("registry: default off, owner, expiry, cleanup", () => {
  for (const [k, f] of Object.entries(FLAGS)) {
    assert.equal(f.default, false, `${k} default off`);
    for (const field of ["owner", "expires", "cleanup"]) assert.ok(f[field], `${k} ${field}`);
    assert.ok(new Date(f.expires) > new Date(), `${k} not expired`);
  }
});
test("on", async () => assert.equal(await render(makeFlags(memoryProvider({ "new-checkout": true }))), "new"));
test("off", async () => assert.equal(await render(makeFlags(memoryProvider({ "new-checkout": false }))), "old"));
test("missing: default off", async () => assert.equal(await render(makeFlags(memoryProvider({}))), "old"));
test("provider throws", async () => assert.equal(await render(makeFlags({ resolveBoolean() { throw new Error("down"); } })), "old"));
test("unknown key", async () => assert.equal(await makeFlags(memoryProvider({ "x y": true })).getBoolean("x y"), false));
```
