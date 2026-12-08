# Shadowing (traffic mirroring)

Safety first: [_safety.md](_safety.md). Shared rules:
[../../verify-tests/references/_core.md](../../verify-tests/references/_core.md),
[../../verify-tests/references/_evidence.md](../../verify-tests/references/_evidence.md).

Tools:

- conftest (VERIFIED: `conftest test`, `policy/`)
- the mesh or proxy the repo already uses (Istio, Envoy, nginx `mirror`): verify at runtime

## When

- A new version should see live-like traffic before it serves any response.
- A rewrite needs real request shapes that fixtures do not cover.

## Skip when

- The new version has side effects that cannot be stubbed (payments, email,
  writes to shared stores). Fix that first.
- Offline tap compare with recorded inputs is enough.
- There is no mesh or proxy that supports mirroring.

## Steps

1. Write the mirror config: low percentage (10% or less), mirror target is a
   separate shadow deployment, namespace is not production.
2. Make the shadow side effect free: writes, emails, payments and outbound
   calls go to stubs or a no-op mode set by config (`SHADOW=1`).
3. Add a policy that fails: a mirror with no percentage, above the cap, a
   missing namespace, a prod-like namespace (`prod|prd|live|production`), and
   any field the policy does not understand (multi-target `mirrors:`). Keep one
   bad fixture per rule and run it locally.
4. Plan how responses are compared (logs or a diff sink), with PII redacted.
5. Stop. Applying the mirror is a human step: hand over the files and the
   apply command for them to run.

## Trust check

- Run the policy on a config that breaks each rule and confirm it fails.
- Show a test that the shadow mode calls no real side effect (the stub records
  zero real calls).

## Exit criteria

- Policy passes on the real config and fails on the broken ones.
- Side effect stubs covered by a test.
- Apply step handed to a human.

## Evidence to report

- Config and policy paths, mirror percentage, target namespace.
- conftest command and exit codes for good and bad configs.
- "Not run: apply (needs a human)".

## Anti-patterns

- Mirroring 100% on day one.
- A shadow that writes to the real database or sends real emails.
- Applying the mirror from an agent session.
- Comparing responses that contain user data without redaction.

## Scaffold

**Ran:** `docker run --rm -v "$PWD:/p" -w /p openpolicyagent/conftest:v0.56.0 test mirror.yaml` (plus SHADOW=1 node --test shadow.test.mjs; conftest 0.56.0, image already present locally (pulled during authoring, before the downloads rule); Node 26.13.1; temp folder)
**Result:** conftest exit 0 (5 tests, 5 passed); shadow test pass 1, exit 0
**Trust check:** each of 5 bad fixtures → conftest exit 1 on its own rule; SHADOW unset → test exit 1 (real mailer called)

An Istio mirror at 5% for staging, a Rego policy with one bad fixture per
rule, and a test that shadow mode makes zero real side-effect calls. conftest
ran through `docker run` (image already present locally (pulled during authoring, before the downloads rule)); nothing was applied.

```yaml
# mirror.yaml
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: orders
  namespace: staging
spec:
  hosts: ["orders"]
  http:
    - route:
        - destination: {host: orders, subset: v1}
          weight: 100
      mirror: {host: orders, subset: v2-shadow}
      mirrorPercentage: {value: 5.0}
```

```rego
# policy/mirror.rego
package main

import rego.v1

prod_like := `(^|-)(prod|prd|live|production)($|-)`

deny contains "VirtualService has no namespace: name a non-prod one" if {
  input.kind == "VirtualService"
  not input.metadata.namespace
}

deny contains msg if {
  input.kind == "VirtualService"
  regex.match(prod_like, input.metadata.namespace)
  msg := sprintf("namespace %s looks like production: a human applies this", [input.metadata.namespace])
}

deny contains "mirror without mirrorPercentage copies 100% of traffic" if {
  input.kind == "VirtualService"
  some r in input.spec.http
  r.mirror
  not r.mirrorPercentage
}

deny contains msg if {
  input.kind == "VirtualService"
  some r in input.spec.http
  r.mirrorPercentage.value > 10
  msg := sprintf("mirrorPercentage %v is above the 10%% cap", [r.mirrorPercentage.value])
}

# `mirrors` (several targets) is newer mesh syntax, not checked here: deny it
# so a human reviews it (unverified field).
deny contains "multi-target mirrors: is not covered by this policy" if {
  input.kind == "VirtualService"
  some r in input.spec.http
  r.mirrors
}
```

The `mirrors:` field (several targets) is newer mesh syntax: unverified
against the mesh docs, so the policy denies it and a human reviews it.

```js
// shadow.test.mjs
// Shadow mode must make zero real side-effect calls.
import { test } from "node:test";
import assert from "node:assert/strict";

function makeHandler({ shadow, mailer }) {
  const send = shadow ? async () => ({ stubbed: true }) : mailer.send;
  return async (order) => { await send(order.email, "receipt"); return { ok: true, id: order.id }; };
}

test("SHADOW=1 calls no real mailer", async () => {
  const calls = [];
  const mailer = { send: async (...a) => { calls.push(a); } };
  const handle = makeHandler({ shadow: process.env.SHADOW === "1", mailer });
  assert.deepEqual(await handle({ id: 7, email: "a@example.com" }), { ok: true, id: 7 });
  assert.equal(calls.length, 0, "real side effect called in shadow mode");
});
```

Bad fixtures, each a one-line change of `mirror.yaml`: `over-cap.yaml` (50%),
`no-percentage.yaml`, `prod-namespace.yaml` (`orders-prod`),
`no-namespace.yaml`, `mirrors.yaml`.

Ran (8 Dec 2026, temp dir, image openpolicyagent/conftest:v0.56.0):

```
conftest test mirror.yaml                 -> exit 0 (5 tests, 5 passed)
conftest test bad/over-cap.yaml           -> exit 1 (mirrorPercentage 50 is above the 10% cap)
conftest test bad/no-percentage.yaml      -> exit 1 (mirror without mirrorPercentage ...)
conftest test bad/prod-namespace.yaml     -> exit 1 (namespace orders-prod looks like production ...)
conftest test bad/no-namespace.yaml       -> exit 1 (VirtualService has no namespace ...)
conftest test bad/mirrors.yaml            -> exit 1 (multi-target mirrors: is not covered ...)
SHADOW=1 node --test shadow.test.mjs      -> exit 0 (pass 1)
node --test shadow.test.mjs (SHADOW unset) -> exit 1 (red: real mailer called)
```

Result line: good config passes, each bad fixture fails on its own rule,
shadow mode makes zero real calls. Not run: apply (a human step).
