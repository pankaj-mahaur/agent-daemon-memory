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
source makes Claude Code enforce flow's dependency range at install (`--git-sources-sha flow=<40 hex>` pins an entry's sha). The release does not use it yet; it
needs the `{name}--v{version}` tags (`claude plugin tag`) on the commit that holds the trees first
(`test/flows-marketplace-sources.test.mjs`).

## Owner steps, in order

These need the owner's accounts. Nothing in the repository can do them.

1. **Create the environment.** GitHub → this repository → Settings → Environments
   → New environment `release-memory`. No secrets and no required reviewer: the
   owner's dispatch is the approval. Optionally restrict its deployment branches
   to `main`. The workflow also refuses a real run from any other ref.
2. **Move npm's trusted publisher.** npmjs.com → package `agent-daemon-memory` →
   Settings → Trusted publisher → GitHub Actions: owner `pankaj-mahaur`,
   repository `agent-daemon-memory`, workflow `release-memory.yml`, environment
   `release-memory`. Save. This replaces the old binding to the Agent-Daemon
   repository: a publish from there stops working.
3. **Repository settings for the plugin-tree commit.** The release job pushes
   the plugin tree straight to `main`. If a branch protection rule or ruleset
   blocks that, the job pushes `release/memory-v<version>` and opens a pull
   request instead. Pick one:
   - Let the push through: add GitHub Actions (`github-actions[bot]`) to the
     bypass list of the `main` rule or ruleset. No pull request then.
   - Or let Actions open the pull request: Settings → Actions → General →
     Workflow permissions → tick "Allow GitHub Actions to create and approve pull
     requests". It is off by default. While it is off, the job can't open the
     pull request. It still passes and prints the `gh pr create` command to run
     by hand.
   A pull request opened with `GITHUB_TOKEN` doesn't start `pull_request`
   workflows, so required checks never report on it. Merge it as an admin
   (`gh pr merge <n> --merge --admin`), or close and reopen it from your own
   account to run the checks.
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
   `dist_tag` `beta`. The publish job:
   - publishes `agent-daemon-memory@<version>` with provenance on `beta`,
   - creates the GitHub release `memory-v<version>` on the built commit (marked
     prerelease for a beta),
   - pushes the mirrors that are configured,
   - commits `chore(marketplace): the Claude Code plugin tree of <version>` to
     `main`. If branch protection refuses the push, it pushes the same commit to
     `release/memory-v<version>` and opens a pull request to `main` (a warning in
     the log says so). Merge that pull request (see step 3): until then
     marketplace users still get the previous plugin.
7. **Verify.**
   - `npm view agent-daemon-memory dist-tags` shows `beta: <version>` (and
     `latest` unchanged).
   - In Claude Code: `/plugin marketplace add pankaj-mahaur/agent-daemon-memory`,
     then `/plugin install agent-daemon-memory@agent-daemon`. The plugin shows
     the new version.
   - On a clean machine (or a fresh user account): `npx agent-daemon-memory@beta install`,
     then `npx agent-daemon-memory@beta doctor`.

**At launch (the first `latest` release):** the docs and README pin every
command to `npx agent-daemon-memory@beta …`, because the untagged package name
resolves to `latest`, an older version until launch. When `latest` moves to the
launch version, drop the `@beta` tag from them again and change
`test/docs-npx-pinned.test.mjs` to forbid `@beta` instead.

## Recovering a failed real run

Every step of a real run can be re-run safely, so the fix is nearly always
"Re-run failed jobs" on the same run. Don't start a new dispatch: it would build
again from `main`'s new tip.

- `publish` failed before npm accepted the package: fix the cause (usually the
  trusted publisher binding or the environment name) and re-run. Nothing is out yet.
- `publish` passed and `release` failed: re-run the failed jobs. `publish` sees
  the version on npm and skips. `release` replaces the assets of an existing
  GitHub release (`gh release upload --clobber`), re-pushes the mirrors (no change
  means no commit), and commits the plugin tree only if it differs.
- The plugin tree ended as a branch without a pull request (the job warned):
  `gh pr create --repo pankaj-mahaur/agent-daemon-memory --base main --head release/memory-v<version> --title "chore(marketplace): the Claude Code plugin tree of <version>"`,
  then merge it (step 3).
- You can't recover the version (a bad package is already on npm): fix it in a
  new version and see Rollback.

## Rollback

- **npm.** A published version can't be replaced. Point users away from it:
  `npm dist-tag add agent-daemon-memory@<previous> beta` (needs an npm login with
  2FA: the trusted publisher covers `npm publish` only), then
  `npm deprecate agent-daemon-memory@<bad> "use <previous>"`. Fix forward with a
  new version.
- **Marketplace.** Revert the plugin tree commit on `main`:
  `git revert <sha of "chore(marketplace): the Claude Code plugin tree of <bad>">`
  and push (or merge it as a pull request). If the fallback pull request was not
  merged yet, close it and delete `release/memory-v<bad>`.
- **GitHub release.** `gh release delete memory-v<bad> --cleanup-tag`, or edit it
  to say it was withdrawn.
- **Mirrors.** Revert the `agent-daemon-memory <bad>` commit in each mirror
  repository.
