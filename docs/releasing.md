# Releasing agent-daemon-memory

Releases run from `.github/workflows/release-memory.yml`, dispatched by the owner.
A dry run (the default) builds and checks every artifact and publishes nothing.
A real run (from `main` only) has two jobs:

1. `publish`: the npm package through npm's trusted publisher (OIDC, no stored
   token). It is the only job with `id-token: write`, and it skips a version
   that is already on npm.
2. `release`: in this order, the GitHub release `memory-v<version>` tagged on
   the built commit, the optional mirror trees, then the Claude Code plugin tree
   committed to `main` (this repository is the marketplace). Every tree it
   pushes is unzipped from a zip that SHA256SUMS covers.

The version comes from `package/package.json`. The root `package.json`, the
lockfile and a `## <version>` heading in `CHANGELOG.md` must match it
(`test/release-memory-workflow.test.mjs` checks this). Do not bump
`plugins/agent-daemon-memory` or `.claude-plugin/marketplace.json` by hand: the
publish job rewrites them from the build.

## Flows ships in the same release

The release carries two Claude Code plugins from one build: `agent-daemon-memory` and `flow`
(`plugins/flow/` in the marketplace tree, so the one marketplace and the one version serve both).
`flow` declares `dependencies: [{name: "agent-daemon-memory", version: ">=<major>.<minor>.0-0 <<major+1>"}]`
in its plugin.json and its marketplace entry, and its version equals `package/package.json`'s.
The shell-form (legacy) marketplace for Claude Code before 2.1.314 carries memory only.
`scripts/release-flows-check.mjs` (a step of the build job, covered by
`test/release-flows-check.test.mjs`) fails the build when flows is partial (a missing plugin file, a
version or range that disagrees, no flows source or CLI verb in the npm package) or sits where it does
not belong (the legacy marketplace, another host's tree, the memory plugin, the packs).
The four packs are not in this release: they build alone (`--target flows-packs`).
`node scripts/build-host-packages.mjs --out <dir> --git-sources <repo url>` writes the marketplace entries as
git sources (`git-subdir`, `path: plugins/<name>`, `ref: <name>--v<version>`) instead of relative paths: only a git
source makes Claude Code enforce flow's dependency range at install. Each entry also carries `sha: <40 hex>` next to `ref`: the build resolves it from the `{name}--v{version}` tag with `git ls-remote` (an annotated tag is peeled to its commit), `--git-sources-sha <plugin>=<40 hex>` overrides it, and a missing tag fails the build. A pinned entry installs that exact commit, so a moved or re-created tag cannot change what users get. The release does not use it yet; it
needs the `{name}--v{version}` tags (`claude plugin tag`) on the commit that holds the trees first
(`test/flows-marketplace-sources.test.mjs`).

## Owner steps, in order

These need the owner's accounts. Nothing in the repository can do them.

1. **Create the environment.** GitHub → this repository → Settings → Environments
   → New environment `release-memory`. No secrets and no required reviewer: the
   owner's dispatch is the approval. Its deployment branches are restricted to
   `main` (applied), and the workflow also refuses a real run from any other ref.
2. **Move npm's trusted publisher.** npmjs.com → package `agent-daemon-memory` →
   Settings → Trusted publisher → GitHub Actions: owner `pankaj-mahaur`,
   repository `agent-daemon-memory`, workflow `release-memory.yml`, environment
   `release-memory`. Save. This replaces the old binding to the Agent-Daemon
   repository: a publish from there stops working.
3. **Repository settings for the plugin-tree commit.** The ruleset "main" (applied)
   requires a pull request and allows no force-push or deletion, so the release
   job's direct push to `main` is refused and it takes its fallback path every
   time: it pushes `release/memory-v<version>`, opens a pull request to `main`,
   and dispatches CI on that branch (`gh workflow run test.yml` and
   `validate-plugin.yml` with `--ref release/memory-v<version>`).
   Opening the pull request needs Settings → Actions → General → Workflow
   permissions → "Allow GitHub Actions to create and approve pull requests" (off
   by default and still off: the job passes and prints the `gh pr create`
   command to run by hand, see step 6).
   A pull request opened with `GITHUB_TOKEN` gets no `pull_request` workflows, so
   required checks never report on it by themselves. Start them with
   `gh workflow run test.yml --ref release/memory-v<version>` (the job already
   does, and says so in a warning if that failed), or close and reopen the pull
   request from your own account. Then merge it (the owner's own merge, not the
   bot's).
   The ruleset "release tags" (applied) keeps `*--v*` and `memory-v*` tags from
   being deleted or moved, which is what makes the marketplace `ref` and `sha`
   pins hold. The unused "release" deploy key is deleted.
4. **Optional mirrors.** Only if you still serve them:
   - `vars.MEMORY_MARKETPLACE_REPO` (owner/name) plus secret
     `MARKETPLACE_DEPLOY_KEY`: the shell-form plugin for the 3.1.0 marketplace.
   - `vars.MEMORY_GEMINI_REPO` plus secret `GEMINI_DEPLOY_KEY`: the Gemini
     extension tree.
   Each deploy key is a write-enabled deploy key on the target repository; its
   private half goes into the secret. A target with no variable or key is
   skipped with a notice.
5. **Dry run.** Actions → release memory → Run workflow, branch `main`,
   `dry_run` checked. When it is green, download the
   `agent-daemon-memory-<version>` artifact and check:
   `sha256sum --check --strict SHA256SUMS` in `dist/` passes, the tarball is
   `agent-daemon-memory-<version>.tgz`, and `server.json` and the plugin
   manifests in `hosts/claude-code` carry the same version.
6. **Real run.** Run workflow again from `main`, `dry_run` unchecked,
   `dist_tag` `beta` or `latest` (`latest` only on the owner's explicit OK; the same
   run is `gh workflow run release-memory.yml --ref main -f dry_run=false -f dist_tag=<tag>`). The publish job:
   - publishes `agent-daemon-memory@<version>` with provenance on the chosen tag,
   - creates the GitHub release `memory-v<version>` on the built commit (marked
     prerelease for a beta),
   - pushes the mirrors that are configured,
   - commits `chore(marketplace): the Claude Code plugin tree of <version>` to
     `main`. The ruleset on `main` refuses that push, so it pushes the same commit to
     `release/memory-v<version>` and dispatches CI on the branch (a warning in the log
     says so). It then tries to open the pull request. In 3.5.0 and 3.5.1 it could not
     (Actions may not create pull requests here), so plan to open it by hand:
     `gh pr create --repo pankaj-mahaur/agent-daemon-memory --base main --head release/memory-v<version> --title "chore(marketplace): the Claude Code plugin tree of <version>"`.
     Check that `test.yml` and `validate-plugin.yml` ran on that branch; if not, start them:
     `gh workflow run test.yml --ref release/memory-v<version>` and
     `gh workflow run validate-plugin.yml --ref release/memory-v<version>`.
     When they pass, squash-merge the pull request (see step 3): until then
     marketplace users still get the previous plugin.
   - npm can take a few minutes after the publish before `npm view` shows the version.
     The job log line `+ agent-daemon-memory@<version>` is the proof of the publish.
7. **Plugin tags.** On the merged tree commit (the squash commit on `main`), create annotated
   tags for both plugins and push them:
   ```sh
   git fetch origin main && git checkout origin/main
   git tag -a agent-daemon-memory--v<version> -m "agent-daemon-memory <version>"
   git tag -a flow--v<version> -m "flow <version>"
   git push origin agent-daemon-memory--v<version> flow--v<version>
   ```
   The "release tags" ruleset locks them once pushed, so check the commit first.
8. **Git sources.** Only a git source makes Claude Code enforce flow's dependency range, and it
   needs the tags from step 7. Build the marketplace file with the sources, copy it in, validate
   and merge it as a pull request:
   ```sh
   node scripts/build-host-packages.mjs --target claude-code \
     --git-sources https://github.com/pankaj-mahaur/agent-daemon-memory.git --out <dir>
   cp <dir>/.claude-plugin/marketplace.json .claude-plugin/marketplace.json
   T=$(mktemp -d); HOME=$T CLAUDE_CONFIG_DIR=$T/.claude claude plugin validate --strict .
   ```
   Open a branch and a pull request with that one file, run `test.yml` and `validate-plugin.yml`
   on it, then merge. Each entry now carries `ref` and `sha` for its tag.
9. **Verify.**
   - `npm view agent-daemon-memory dist-tags` shows the tag you published as `<version>` (a
     `beta` release leaves `latest` unchanged; `latest` leaves `beta` where it was).
   - In Claude Code: `/plugin marketplace add pankaj-mahaur/agent-daemon-memory`,
     then `/plugin install agent-daemon-memory@agent-daemon`. The plugin shows
     the new version.
   - On a clean machine (or a fresh user account): `npx agent-daemon-memory@<tag> install`,
     then `npx agent-daemon-memory@<tag> doctor` (`<tag>` is `beta`, or `latest`).

**At launch (the first `latest` release):** done in 3.5.1. The docs and README use the plain
`npx agent-daemon-memory …`, because the untagged package name resolves to `latest`, and
`test/docs-npx-pinned.test.mjs` forbids a `@beta` pin there. A later beta soak (the steps above) tests
`npx agent-daemon-memory@beta …` by hand; the docs stay on the plain name.

## Recovering a failed real run

Every step of a real run can be re-run safely, so the fix is nearly always
"Re-run failed jobs" on the same run. Don't start a new dispatch: it would build
again from `main`'s new tip.

- `publish` failed before npm accepted the package: fix the cause (usually the
  trusted publisher binding or the environment name) and re-run. Nothing is out yet.
  The binding is per repository, workflow file and environment. A binding made for
  the old Agent-Daemon repository fails here with `E404 Not Found - PUT`; the Edit
  button can't change the repository, so add a new publisher for
  `agent-daemon-memory`. It shows "Pending validation" until the first publish.
- npm may take a few minutes to serve a version it just accepted ("being
  processed"). Wait before treating a 404 from `npm view` as a failure.
- `publish` passed and `release` failed: re-run the failed jobs. `publish` sees
  the version on npm and skips. `release` replaces the assets of an existing
  GitHub release (`gh release upload --clobber`), re-pushes the mirrors (no change
  means no commit), and commits the plugin tree only if it differs.
- The plugin tree ended as a branch without a pull request (the job warned, as it did for
  3.5.0 and 3.5.1):
  `gh pr create --repo pankaj-mahaur/agent-daemon-memory --base main --head release/memory-v<version> --title "chore(marketplace): the Claude Code plugin tree of <version>"`,
  then run CI on the branch and merge it (steps 3 and 6). Steps 7 and 8 (tags, git sources)
  come after that merge.
- You can't recover the version (a bad package is already on npm): fix it in a
  new version and see Rollback.

## Good to know

- The release job's commit to `main` and its fallback pull request are made with
  `GITHUB_TOKEN`, which starts no `push` or `pull_request` workflow. The job runs
  `gh workflow run test.yml` and `validate-plugin.yml` (`workflow_dispatch`) on the ref that
  holds the tree: `release/memory-v<version>` on the fallback path (every release now), `main`
  after a direct push; check those runs, or start them by hand with
  `gh workflow run test.yml --ref release/memory-v<version>`. On dispatch `test.yml` runs the full matrix, not just the quick job.
- The published tarball ships `dist/src/`, not `src/`. Consumers, including ad's
  tests, must not import package-internal `src/` paths.

## Rollback

- **npm.** A published version can't be replaced. Point users away from it:
  `npm dist-tag add agent-daemon-memory@<previous> beta` (needs an npm login with
  2FA: the trusted publisher covers `npm publish` only), then
  `npm deprecate agent-daemon-memory@<bad> "use <previous>"`. Fix forward with a
  new version.
- **Marketplace.** Revert the plugin tree commit on `main`, but not the two lock files it
  carries: they record what is already on npm, and a later release check reads them.
  `git revert --no-commit <sha of "chore(marketplace): the Claude Code plugin tree of <bad>">`,
  then `git checkout HEAD -- catalog/released.lock.json catalog/shipped-ids.lock`, then commit
  and push (or merge it as a pull request). If the fallback pull request was not
  merged yet, bring its two lock files to `main` in a pull request of their own, then close it
  and delete `release/memory-v<bad>`.
- **GitHub release.** `gh release delete memory-v<bad> --cleanup-tag`, or edit it
  to say it was withdrawn.
- **Mirrors.** Revert the `agent-daemon-memory <bad>` commit in each mirror
  repository.

## 3.4.0 checklist

The first release that carries the `flow` plugin, work modes, the verification pack and the
session-end learning loop next to memory. It goes to npm `beta` and the existing marketplace first,
soaks, then moves to `latest`. Do the steps in order; stop at the first red one. **[owner]** marks a
step that needs the owner's accounts, spend or approval; the rest can be done by anyone with the
repository checked out.

### Before the version moves

1. **Everything is merged and main is green.** Each part of the release is merged into `main` and
   the `test` workflow passes there on Linux, macOS and Windows. **[owner]** merges.
2. **Fold the changelog.** Move the entries under `## Unreleased` into the `## 3.4.0 (beta)`
   section of `CHANGELOG.md`, leave `## Unreleased` empty, and read the section once as a user would.
3. **Docs match the code.** `npm run check:claims` and `npm run lint:brand` pass and every relative link in
   the README and `docs/` resolves; the README's "What you get" and "Start here"
   name only commands that exist.

### Version bump (lockstep)

4. **Bump to 3.4.0 everywhere.** Set `3.4.0` in `package/package.json`, the root `package.json`,
   both version fields of `package-lock.json` (`npm install --package-lock-only`), and make the
   changelog heading `## 3.4.0 (beta)`. Do not touch `plugins/*` or `.claude-plugin/marketplace.json`
   by hand: the release job rewrites them from the build.
5. **Run the lockstep checks.**
   - `node --test test/release-memory-workflow.test.mjs` (every version source agrees, and the committed plugin tree is
     never ahead of the package).
   - `node --test test/release-flows-check.test.mjs` and the build test that the memory plugin, the `flow` plugin,
     both marketplace entries and the package carry one version.
   - The `flow` dependency range on memory is `>=3.4.0-0 <4`: it must accept `3.4.0-beta.1` and `3.4.0` and refuse `3.3.9`
     and `4.0.0` (a `^3.4` range would refuse the beta).
6. **Full local run.** `npm ci && npm test` is green.

### Validate the trees

7. **`claude plugin validate --strict`, both plugin trees and both marketplaces.** With the `claude` CLI
   installed, run `node scripts/validate-built-trees.mjs --require`. It builds the Claude Code trees into a
   scratch folder and validates the memory and `flow` plugin folders and the marketplace manifests of the
   `claude-code` and `product-repo` builds, in a throwaway HOME. Any error or warning is a stop. (The
   `validate plugin trees` workflow runs the same script on every pull request when a `claude` CLI is on the
   runner and prints a notice and passes when it is not.)
8. **Eval suites.** **[owner]** (they spend model tokens). Stage `evals/` into the built plugin trees and run
   `claude plugin eval` with `--scaffold --no-publish --max-cost-usd <cap>` as described in
   [`evals/README.md`](../evals/README.md). The 12 cases cover the verify router, `verify-run`, the production
   guard, a flows `build` run, `/wrap-up`, work modes and memory recall. Read the report; a case that
   fails with the plugin and passes without it blocks the release.
9. **Dry run.** **[owner]** Actions -> release memory -> Run workflow, branch `main`, `dry_run` checked. Download
   the artifact and check it as in step 5 of the owner steps above (`sha256sum --check --strict SHA256SUMS`,
   one version in the tarball, `server.json`, `hosts/claude-code` and the plugin manifests).

### Publish to `beta`

10. **Real run on `beta`.** **[owner]** Run workflow from `main`, `dry_run` unchecked, `dist_tag` `beta` (owner
    steps 6 and 7 above). It publishes `agent-daemon-memory@3.4.0` to `beta`, creates the GitHub release
    `memory-v3.4.0` (a prerelease), and commits the plugin trees to `main`. If branch protection sends the tree
    as a pull request, merge it before the next step.
11. **Tag the plugin trees.** **[owner]** On the commit that holds the plugin trees (the marketplace commit from
    step 10), run `claude plugin tag` in each plugin folder (`plugins/agent-daemon-memory` and `plugins/flow`;
    `claude plugin tag --help` lists the flags). Each tag is `{name}--v{version}`:
    `agent-daemon-memory--v3.4.0` and `flow--v3.4.0`. Check the tag points at the tree commit
    (`git rev-parse <tag>^{commit}`), then push the tags. The existing `memory-v3.4.0` release tag stays.
12. **Build the git-sources marketplace.** Needs the tags from step 11 to exist on the remote
    (`git ls-remote --tags origin '*--v3.4.0'` lists both). Then:
    `node scripts/build-host-packages.mjs --out <dir> --target claude-code --git-sources https://github.com/pankaj-mahaur/agent-daemon-memory.git`.
    Every entry becomes a git source (`git-subdir`, `path: plugins/<name>`, `ref: <name>--v3.4.0`); only a git
    source makes Claude Code enforce the `flow` dependency range at install. Each entry also gets `sha: <40 hex>`,
    resolved from its tag (`--git-sources-sha <plugin>=<40 hex>` overrides it). Run `claude plugin validate --strict` on the written marketplace, then
    **[owner]** commit it as `.claude-plugin/marketplace.json` on `main` (a pull request is fine). Until that
    commit lands, marketplace users still resolve the relative paths of step 10.
13. **Check what is out.** `npm view agent-daemon-memory dist-tags` shows `beta: 3.4.0` and `latest` unchanged;
    the GitHub release lists every artifact and `SHA256SUMS`.

### Soak (before `latest`)

Use a fresh HOME and a fresh `CLAUDE_CONFIG_DIR` for each leg so nothing of your own setup is read. Write
the result of each leg into the release notes.

14. **Install round trip from the marketplace.** **[owner]** (needs `claude` and the network).
    - `claude plugin marketplace add pankaj-mahaur/agent-daemon-memory`, then
      `claude plugin install agent-daemon-memory@agent-daemon` and `claude plugin install flow@agent-daemon`.
    - `claude plugin list --json`: every entry's `errors[]` is empty and both plugins show 3.4.0. Read
      `errors[]`, not the exit code: an install can exit 0 and the plugin still fail to load.
    - Negative leg: in a second fresh HOME install `flow` without memory. `errors[]` must name the missing
      dependency, and installing memory afterwards clears it.
    - `claude plugin uninstall` for both leaves no entry in `claude plugin list --json`.
15. **No-network smoke.** On a machine or namespace with the network off (Linux: `unshare -rn`), with the
    plugins installed from step 14's cache: start a session, save a note, recall it, run `verify-plan` on a
    small repository, and run `doctor`. Nothing may wait on a connection, no hook may print an error, and the
    memory server must report no outbound call.
16. **Prerelease git-tag leg.** **[owner]** In a scratch marketplace repository (not this one), publish a git-source
    entry whose `ref` is a prerelease tag (`flow--v3.4.0-beta.1`). Check that
    - the `>=3.4.0-0 <4` range accepts the prerelease at install,
    - a `sha` pin inside a git source resolves,
    - after you push a newer tag and move the entry's `ref`, `claude plugin update` picks it up.
    Run the three as one batch in a fresh HOME.
17. **Rollback rehearsal.** **[owner]** (needs an npm login with 2FA). Rehearse the Rollback section above before
    you need it:
    - `npm whoami` works and `npm view agent-daemon-memory@3.2.0` still resolves, so there is a version to
      point `beta` back at (3.3.0 was never published: 3.2.0 was the `beta` before 3.4.0); write the exact `npm dist-tag add` and `npm deprecate` commands for 3.4.0 into
      the release notes.
    - On a scratch branch, `git revert` the plugin-tree commit and the marketplace commit, install from that
      branch in a fresh HOME and confirm the previous plugin tree loads with an empty `errors[]`.
    - Confirm `gh release delete memory-v3.4.0 --cleanup-tag` is the command you would run (do not run it).
18. **Live smoke on three real repositories.** **[owner]** One JavaScript, one Python, one other. In each: a
    fix with the verify router firing before "done", a `/flow:critique` run (read-only, edits nothing), a
    `/wrap-up` that leaves proposals waiting, and a recalled correction. Nothing reaches production and no
    proposal is applied without your own review command.

### Promote

19. **Promote to `latest`.** **[owner]** Only when steps 14 to 18 are green. `npm dist-tag add agent-daemon-memory@3.4.0 latest`
    (npm login with 2FA; the trusted publisher covers `npm publish` only), then edit the `memory-v3.4.0` GitHub
    release to a full release. Check `npm view agent-daemon-memory dist-tags`.
20. **After promotion.** The README and the docs already use the plain `npx agent-daemon-memory …` and
    `test/docs-npx-pinned.test.mjs` forbids a `@beta` pin (the "At launch" note above). Open the `## Unreleased` heading again in `CHANGELOG.md`.
    If any soak step failed instead, fix forward in 3.4.1 on `beta` and repeat from step 4; never move `latest`
    to a version that did not pass.
