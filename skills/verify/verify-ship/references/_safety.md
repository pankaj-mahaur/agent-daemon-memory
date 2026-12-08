# Safety rules for deploy, release and post-release work

These rules apply to every reference in this skill. When a rule and a user
request conflict, stop and ask. A shared environment is anything other
people or real users depend on: production, staging, shared dev clusters,
shared databases, shared queues and buckets.

## R1 Never touch production

Do not deploy, shift traffic, run load or chaos against production, or read
or use production credentials. Write the files; a human applies them.
Anything against a shared environment needs an explicit OK for that one
action, and the OK does not carry over to the next action.

Forbidden without that OK (examples):

- `kubectl apply -f deploy.yaml` or `kubectl rollout restart` on a shared context
- `helm upgrade --install api ./chart` against a shared cluster
- `terraform apply`, `terraform destroy`, `pulumi up`
- `k6 run -e BASE_URL=https://api.example.com load.js` (a real host)
- `kubectl argo rollouts promote api` or editing traffic weights live
- `kubectl apply -f chaos.yaml` on any shared cluster
- `cat ~/.aws/credentials`, `kubectl get secret -o yaml`, reading `.env.production`
- `docker push` to a shared registry tag that something deploys from

Always check the current context before any cluster command:
`kubectl config current-context`. If it is not a local cluster (kind,
minikube, k3d, docker-desktop), stop.

## R2 Dry-run first

Allowed and expected:

- `kubectl apply --dry-run=server -f deploy.yaml` (only on a local cluster) or
  `--dry-run=client` with no cluster
- `helm lint ./chart`, `helm template ./chart | kubeconform -strict -summary`
- `terraform init -backend=false && terraform validate`; `terraform plan`
  only with the user's OK when it needs real credentials
- analysis metrics added in dry-run mode before they can fail a rollout
- `k6 run` against a local stub at 1 VU

## R3 Safe defaults

- New feature flags default to off.
- Chaos manifests name one namespace, a narrow label selector and a duration.
- Load and soak scripts read the base URL from an environment variable that
  defaults to `http://localhost:...` and use low VUs by default.
- Mirroring starts at a low percentage (10% or less) with side effects stubbed.

## R4 No secrets or PII

- Never print, log, export or paste a secret, token, password or key.
- Never add user ids, emails, URLs with ids, or IPs as metric labels or span
  attribute values that grow without limit.
- Scrub error tracker events (`beforeSend`) and keep default PII off.
- Test fixtures use fake data only (`test-only` passwords, example.com hosts).

## R5 Report

Every run ends with: files changed; each command and its exit code; what was
not run and why (`not run: tool absent`, `needs shared env`, `needs OK`);
which steps a human must do; and which suppressions, policy exceptions or
looser thresholds need approval.

## Tools and scaffolds

- If a tool is absent, report `not run: tool absent` and ask. A temporary
  `npx` or `docker run` that writes no repo files is fine.
- Never add a dependency, config file or CI step without the user asking.
- Write a technique's scaffold into the repo only when the user asked for that
  technique; otherwise list it under "Suggested scaffolds" in the report.
- A scaffold must follow its own reference: no hard-coded real hosts, no
  checks without thresholds, and it includes the trust check.
