# Safety rules for deploy, release and post-release work

These rules apply to every reference in this skill. When a rule and a user
request conflict, skip that step, report it and go on. A shared environment is anything other
people or real users depend on: production, staging, shared dev clusters,
shared databases, shared queues and buckets.

An "OK" in this skill's files means the user's own request already names that action and target. Never stop to ask for one: without it, skip the step, report it as `not run: needs OK`, and go on.

## R1 Never touch production

Do not deploy, shift traffic, or run load or chaos against production. Write
the files; a human applies them.

Never read credentials, secret stores or anything from production. No OK
makes this allowed (never, even with OK):

- `cat ~/.aws/credentials`, `cat ~/.kube/config` tokens, `gcloud auth print-access-token`
- `kubectl get secret -o yaml`, `vault kv get`, a cloud secret manager read
- reading `.env.production` or any file holding production secrets

An action on a shared non-prod environment (staging, a shared dev cluster)
needs a per-run OK from the user for that one action; the OK does not carry
over. Forbidden without that OK, and always forbidden on production:

- `kubectl apply -f deploy.yaml` or `kubectl rollout restart` (forbidden without OK)
- `helm upgrade --install api ./chart` (forbidden without OK)
- `terraform apply`, `terraform destroy`, `pulumi up` (forbidden without OK)
- `k6 run -e BASE_URL=https://api.example.com load.js` (a real host, forbidden without OK)
- `kubectl argo rollouts promote api` or editing traffic weights live (forbidden without OK)
- `kubectl apply -f chaos.yaml` on any shared cluster (forbidden without OK)
- `docker push` to a shared registry tag that something deploys from (forbidden without OK)

Current-context stop rule: before any command that leaves this machine, check
where it goes: `kubectl config current-context`, `terraform workspace show`,
`docker context show` (and `DOCKER_HOST`). If it is not clearly local (kind,
minikube, k3d, docker-desktop, `default` docker context with no `DOCKER_HOST`)
or looks like prod (`prod`, `prd`, `live`, `production`) or is unknown,
skip the command and report it as not run.

## R2 Offline checks first

Fully offline, always allowed (they contact nothing):

- `kubeconform -strict -summary deploy.yaml` (with schemas cached locally;
  the first run downloads schemas over the network)
- `helm lint ./chart`, `helm template ./chart | kubeconform -strict -summary`
- `terraform fmt -check`
- conftest, hadolint, `docker compose config` on local files
- analysis metrics added in dry-run mode before they can fail a rollout
- `k6 run` against a local stub at 1 VU

`terraform init -backend=false` still downloads providers and modules over
the network: fine for public registries; private sources go under R2b.

## R2b Anything that contacts a cluster, registry, state backend or cloud API

These read live state with whatever credentials are current, which may be
production. Each needs a named non-prod context and a per-run OK from the user:

- `kubectl apply --dry-run=client` (still calls the API server for discovery; needs per-run OK)
- `kubectl apply --dry-run=server`, `kubectl diff` (needs per-run OK)
- `helm diff upgrade`, `helm rollback --dry-run`, `helm upgrade --dry-run` (needs per-run OK)
- `terraform plan`, `terraform init` with a backend or private module source (needs per-run OK)
- `docker pull` from a private registry with stored credentials (needs per-run OK)
- any `docker` command when `docker context show` is not local or `DOCKER_HOST` is set (needs per-run OK)

Apply the current-context stop rule from R1 first. If the name looks
like prod or you cannot tell, do not run it: report it as not run and go on.

## R3 Safe defaults

- New feature flags default to off.
- Chaos manifests name one namespace, a narrow label selector and a duration.
- Load and soak scripts read the base URL from an environment variable that
  defaults to `http://localhost:...` and use low VUs by default.
- Mirroring starts at 10% or less with side effects stubbed.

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
looser thresholds are new.

## Tools and scaffolds

- If a tool is absent, report `not run: tool absent` and go on.
- `npx`, `uvx` or `docker run` only for a tool already pinned in the repo's
  lockfile or config, or an image already present locally
  (`docker image inspect <image>` exits 0). Any download is skipped and reported, unless the user already asked for it:
  a first-time `npx`/`uvx` fetch, or a `docker pull` (also the implicit
  pull of `docker run`/`compose up` when the image is missing).
- Never add a dependency, config file or CI step without the user asking.
- Write a technique's scaffold into the repo only when the user asked for that
  technique; otherwise list it under "Suggested scaffolds" in the report.
- A scaffold must follow its own reference: no hard-coded real hosts, no
  checks without thresholds, and it includes the trust check.

## No silent loosening

Any new suppression, policy exception, ignore rule or looser threshold goes
in the report for the user to see.
