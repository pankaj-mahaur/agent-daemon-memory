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
3. Add a policy that fails a mirror with no percentage, above the cap, or in
   production, and run it locally.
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

An Istio mirror at 5% for staging, plus a Rego policy, run with a temporary
`docker run` of conftest in a temp dir.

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

deny contains msg if {
  input.kind == "VirtualService"
  some r in input.spec.http
  r.mirror
  not r.mirrorPercentage
  msg := "mirror without mirrorPercentage copies 100% of traffic"
}

deny contains msg if {
  input.kind == "VirtualService"
  some r in input.spec.http
  r.mirrorPercentage.value > 10
  msg := sprintf("mirrorPercentage %v is above the 10%% cap", [r.mirrorPercentage.value])
}

deny contains msg if {
  input.kind == "VirtualService"
  input.metadata.namespace == "production"
  msg := "shadow config targets production: a human applies this"
}
```

Ran (8 Dec 2026, temp dir, image openpolicyagent/conftest:v0.56.0;
`mirror-bad.yaml` is the same file at 50%):
`conftest test mirror.yaml mirror-bad.yaml` -> exit 1

Result line: `FAIL - mirror-bad.yaml - main - mirrorPercentage 50 is above the 10% cap` /
`6 tests, 5 passed, 0 warnings, 1 failure`. The 5% config passed every rule.
Not run: apply (a human step).
