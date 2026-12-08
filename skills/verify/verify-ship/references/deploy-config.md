# Config tests (k8s, helm, terraform, Dockerfile)

Safety first: [_safety.md](_safety.md). Shared rules:
[../../verify-tests/references/_core.md](../../verify-tests/references/_core.md),
[../../verify-tests/references/_evidence.md](../../verify-tests/references/_evidence.md).

Tools:

- conftest (VERIFIED: `conftest test`, `policy/`)
- kubeconform (VERIFIED: `-summary`)
- hadolint (VERIFIED: `.hadolint.yaml`)
- helm (`helm lint`, `helm template`) and terraform (`terraform validate`): verify at runtime with `--help`

## When

- Any change to k8s manifests, a helm chart or values, terraform, or a
  Dockerfile.
- A new policy rule (no `:latest`, limits set, non-root).

## Skip when

- The diff does not touch deploy config.
- The tool is absent: report `not run: tool absent` and ask. A temporary
  `docker run` of the tool is fine; adding it to the repo is not.

## Steps

1. Use the repo's own policies and configs first (`policy/`,
   `.hadolint.yaml`, CI lint steps).
2. Schema: `kubeconform -strict -summary` on manifests; for helm,
   `helm lint ./chart` then `helm template ./chart | kubeconform -strict -summary`.
3. Terraform: `terraform fmt -check`, `terraform init -backend=false`,
   `terraform validate`. `terraform plan` contacts the state backend: it needs
   a named non-prod workspace and a per-run OK from the user. Never `apply`.
4. Dockerfile: `hadolint --failure-threshold warning Dockerfile`.
5. Policy: `conftest test <files> --policy policy`. Rules use `deny`, so a
   broken rule fails the run. `warn` is for advice only.

## Trust check

- Feed each policy a file that breaks it and confirm a non-zero exit.
- Check that the schema run counted the expected number of resources (not
  `0 resources found`).
- Any new ignore rule (hadolint `ignore`, conftest exception, skipped kind)
  is listed in the report and needs the user's approval.

## Exit criteria

- All tools exit 0 on the real files; policies fail on the broken fixtures.
- Resource counts match the files changed.

## Evidence to report

- Each command, exit code and summary line (resources valid, tests passed).
- Policies added or changed; any ignores (approval needed).
- Not run: `terraform plan` / server dry-run without a non-prod target and a per-run OK.

## Anti-patterns

- Policies as `warn` so nothing ever fails.
- `-ignore-missing-schemas` hiding every custom resource.
- Running `terraform apply` or `helm upgrade` to "test" config.
- Adding a hadolint ignore to make the run green.

## Scaffold

A Rego policy for Deployments, run on a good and a bad manifest with
temporary `docker run` images in a temp dir.

```rego
# policy/deployment.rego
package main

import rego.v1

deny contains msg if {
  input.kind == "Deployment"
  some c in input.spec.template.spec.containers
  endswith(c.image, ":latest")
  msg := sprintf("container %s uses a :latest image", [c.name])
}

deny contains msg if {
  input.kind == "Deployment"
  some c in input.spec.template.spec.containers
  not c.resources.limits.memory
  msg := sprintf("container %s has no memory limit", [c.name])
}

deny contains msg if {
  input.kind == "Deployment"
  not input.spec.template.spec.securityContext.runAsNonRoot
  msg := "pod must set runAsNonRoot: true"
}
```

`good.yaml` is an `apps/v1` Deployment with a pinned image, memory limit and
`runAsNonRoot: true`; `bad.yaml` drops all three.

Ran (8 Dec 2026, temp dir):

```
conftest test good.yaml bad.yaml --policy policy   (conftest:v0.56.0)  -> exit 1
kubeconform -strict -summary good.yaml             (kubeconform:v0.6.7) -> exit 0
hadolint --failure-threshold warning - < Dockerfile (hadolint:v2.12.0)  -> exit 0
```

Result line: `6 tests, 3 passed, 0 warnings, 3 failures` (all three from
bad.yaml); `Summary: 1 resource found in 1 file - Valid: 1, Invalid: 0`;
hadolint printed no findings. helm and terraform: not run: tool absent.
