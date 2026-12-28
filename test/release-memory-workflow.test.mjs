// P5.4 and L3 P5 (Decisions 24–26): release-memory.yml can't publish by accident (owner
// dispatch only, a dry run by default, the publish job behind a real run and the
// release-memory environment), ships only under the final name (no legacy_name
// flag since the owner kept the name, 28 Nov), passes dispatch inputs through env (never inline), and its one
// build script produces every artifact the release lists.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { FINAL_NAME, nameGate, RETIRED_NAMES } from "../scripts/release-name-gate.mjs";
import { checkCatalogRelease } from "../scripts/release-catalog-check.mjs";
import { artifactNames, packageSbom, releaseBuild, sha256sums } from "../scripts/release-memory-build.mjs";
import { PRODUCT } from "../src/product.mjs";

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILE = path.resolve(RUNTIME, ".github", "workflows", "release-memory.yml");
const text = fs.readFileSync(FILE, "utf8").replace(/\r\n/g, "\n");
const block = (name) => {
  const start = text.indexOf(`\n  ${name}:\n`);
  assert.ok(start >= 0, `job ${name}`);
  const rest = text.slice(start + 1);
  const end = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n|\n[a-z]/);
  return end < 0 ? rest : rest.slice(0, end + 1);
};
// Each step of a job: { name, body }.
const steps = (job) => block(job).split(/\n {6}- name: /).slice(1).map((s) => ({ name: s.split("\n")[0], body: s }));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ad-release-test-"));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5 }));

test("release-memory runs only on dispatch, as a dry run unless told otherwise", () => {
  const on = /\non:\n([\s\S]*?)\n[a-z]/.exec(text)[1];
  assert.match(on, /^ {2}workflow_dispatch:/m);
  assert.doesNotMatch(on, /^ {2}(push|pull_request|release|schedule|workflow_run)\b/m, "no automatic trigger");
  assert.match(on, /dry_run:\n(?: {8}.*\n)*? {8}default: true/);
  assert.match(on, /dist_tag:\n(?: {8}.*\n)*? {8}type: choice\n {8}options:\n {10}- beta\n {10}- latest\n {8}default: beta/, "beta by default (npx <pkg>@beta)");
  assert.doesNotMatch(text, /legacy_name|LEGACY_NAME/, "the name is final: no legacy_name input (W2)");
  assert.match(text, /^permissions:\n {2}contents: read$/m, "read-only unless a job asks");
});

test("dispatch inputs reach scripts only through env, never inline in a run script", () => {
  const runs = [...text.matchAll(/\n( *)run: ([|>][^\n]*\n(?:\1 {2}.*\n|\s*\n)*|[^\n]*\n)/g)];
  assert.ok(runs.length > 5);
  for (const m of runs) assert.doesNotMatch(m[2], /\$\{\{\s*(inputs|github\.event)\./, m[2]);
});

test("the build job: the name gate first, then the tests, then one build script; it publishes nothing", () => {
  const s = steps("build");
  const gate = s.findIndex((x) => /release-name-gate\.mjs/.test(x.body));
  const build = s.findIndex((x) => /release-memory-build\.mjs --out "\$RUNNER_TEMP\/out"/.test(x.body));
  assert.ok(gate >= 0 && build > gate, "the gate runs before anything is built");
  const tests = s.find((x) => /node --test/.test(x.body)).body;
  for (const f of ["host-packages", "memory-package", "listings", "tools-list", "release-memory-workflow", "release-catalog-check"]) assert.match(tests, new RegExp(`test/${f}\\.test\\.mjs`));
  assert.match(s[build].body, /id: build/);
  assert.doesNotMatch(text, /PRODUCT_REPO/, "this repository is the product: its README names PRODUCT.marketplaceRepo, no variable");
  const upload = s.find((x) => /upload-artifact/.test(x.body)).body;
  for (const d of ["dist", "hosts", "hosts-legacy", "listing"]) assert.match(upload, new RegExp(`/out/${d}\\n`));
  assert.doesNotMatch(block("build"), /npm publish|gh release|git push|contents: write/);
});

test("the publish job: a real run from the owner's environment, OIDC only, skips a version already on npm", () => {
  const publish = block("publish");
  assert.match(publish, /if: \$\{\{ !inputs\.dry_run \}\}/);
  assert.match(publish, /environment: release-memory/);
  assert.match(publish, /permissions:\n {6}contents: read\n {6}id-token: write\n {4}env:/, "npm job: OIDC and read only");
  assert.doesNotMatch(text, /NPM_TOKEN|NODE_AUTH_TOKEN/, "no stored npm token");
  assert.match(publish, /node-version: "24"/, "npm 11.5.1+ for trusted publishing");
  assert.match(publish, /sha256sum --check --strict SHA256SUMS/, "the downloads are what the build listed");
  assert.match(publish, /DIST_TAG: \$\{\{ inputs\.dist_tag \}\}/);
  assert.match(publish, /case "\$DIST_TAG" in beta\|latest\)/, "a tag outside the list is refused");
  assert.match(publish, /npm publish .* --provenance --access public --tag "\$DIST_TAG"/);
  assert.match(publish, /if \[ "\$\(npm view "agent-daemon-memory@\$V" version 2>\/dev\/null \|\| true\)" = "\$V" \]; then echo "::notice::[^"]*"; exit 0; fi\n {10}npm publish/, "a re-run skips a published version");
  assert.doesNotMatch(publish, /contents: write|pull-requests|git push|gh release/, "the OIDC job writes nothing to git");
});

test("the release job: no OIDC, the GitHub release first on the built commit (re-runnable), checksummed trees to each repository", () => {
  const release = block("release");
  assert.match(release, /needs: \[build, publish\]/);
  assert.match(release, /permissions:\n {6}contents: write\n {6}pull-requests: write\n {6}actions: write\n {4}env:/);
  assert.doesNotMatch(release, /id-token|environment:/);
  assert.match(release, /sha256sum --check --strict SHA256SUMS/);
  const s = steps("release");
  const at = (re) => s.findIndex((x) => re.test(x.name));
  assert.ok(at(/^Check the downloads/) < at(/^Unzip/) && at(/^Unzip/) < at(/^GitHub release/) && at(/^GitHub release/) < at(/^Commit the released plugin tree/), "checksums, unzip, release, then the tree");
  const unzip = s[at(/^Unzip/)].body;
  for (const z of ["claude-code-marketplace-\\$V\\.zip\" -d trees\\/marketplace", "claude-code-marketplace-legacy-\\$V\\.zip\" -d trees\\/legacy", "gemini-extension-\\$V\\.zip\" -d trees\\/gemini"]) assert.match(unzip, new RegExp(`unzip -q "out\\/dist\\/agent-daemon-memory-${z}`));
  assert.doesNotMatch(release, /out\/hosts/, "no raw build tree is pushed");
  const gh = s[at(/^GitHub release/)].body;
  assert.match(gh, /if gh release view "memory-v\$V" --repo "\$GITHUB_REPOSITORY" >\/dev\/null 2>&1; then\n {12}gh release upload "memory-v\$V" out\/dist\/\* --repo "\$GITHUB_REPOSITORY" --clobber\n {12}exit 0/, "a re-run replaces the assets");
  assert.match(gh, /gh release create "memory-v\$V" out\/dist\/\* --repo "\$GITHUB_REPOSITORY" --target "\$GITHUB_SHA" /, "tagged on the built commit");
  assert.match(gh, /if \[ "\$DIST_TAG" = latest \]; then KIND=\(--latest\); else KIND=\(--prerelease --latest=false\); fi/, "a beta is a prerelease without the Latest badge");
  const push = (key, repo, tree) => assert.match(release, new RegExp(`KEY: \\$\\{\\{ secrets\\.${key} \\}\\}\\n {10}REPO: \\$\\{\\{ vars\\.${repo} \\}\\}\\n {8}run: bash -c "\\$PUSH_TREE" -- ${tree.replace(/\//g, "\\/")}\\n`), `${tree} → ${repo}`);
  push("MARKETPLACE_DEPLOY_KEY", "MEMORY_MARKETPLACE_REPO", "trees/legacy/claude-code");
  push("GEMINI_DEPLOY_KEY", "MEMORY_GEMINI_REPO", "trees/gemini/gemini");
  assert.doesNotMatch(text, /PRODUCT_DEPLOY_KEY/, "this repository is the product: no separate product repository to push");
  assert.match(text, /PUSH_TREE: \|\n[\s\S]*if \[ -z "\$\{KEY:-\}" \] \|\| \[ -z "\$\{REPO:-\}" \]; then echo "::notice::/, "an unconfigured target is skipped");
  for (const m of text.matchAll(/uses: actions\/checkout@\S+\n((?: {8}.*\n)*)/g)) assert.match(m[1], /persist-credentials: false/, "no checkout leaves the token in .git/config");
});

test("the launch goes to latest through npm publish alone (W5): no dist-tag add, no prerelease on latest", () => {
  const publish = block("publish");
  assert.doesNotMatch(text, /npm dist-tag (add|rm)/, "trusted publishing covers npm publish only; dist-tag add would need a token");
  assert.match(publish, /case "\$DIST_TAG\/\$V" in latest\/\*-\*\) echo "::error::/, "a prerelease version can't go to latest");
  // The guard as bash runs it.
  const guard = (tag, v) => spawnSync("bash", ["-c", 'case "$DIST_TAG/$V" in latest/*-*) exit 1 ;; esac'], { env: { PATH: process.env.PATH, DIST_TAG: tag, V: v } }).status;
  if (spawnSync("bash", ["-c", "true"]).status === 0) {
    assert.equal(guard("latest", "3.3.0"), 0);
    assert.equal(guard("latest", "3.3.0-rc.1"), 1);
    assert.equal(guard("beta", "3.3.0-rc.1"), 0);
  }
  assert.doesNotMatch(text, /needs? the environment's approval|behind an approved environment/, "the environment has no required reviewer (C1)");
});

test("the name gate: the final name passes with no flag; a retired name or a half-done rename fails", () => {
  assert.equal(FINAL_NAME, "agent-daemon-memory", "the owner kept the name (28 Nov 2026)");
  assert.equal(PRODUCT.package, FINAL_NAME);
  assert.ok(RETIRED_NAMES.includes("teachonce"));
  assert.ok(!RETIRED_NAMES.includes(FINAL_NAME));
  assert.equal(nameGate().ok, true);
  const all = (n) => ({ package: n, bin: n, plugin: n, mcpServerKey: n });
  const retired = nameGate({ product: all("teachonce") });
  assert.equal(retired.ok, false);
  assert.match(retired.message, /retired name/);
  const half = nameGate({ product: { ...all(FINAL_NAME), plugin: "something-else" } });
  assert.equal(half.ok, false, "any name off the final one counts");
  assert.match(half.message, /plugin something-else/);
  // The script as the workflow runs it: no inputs at all, so a dry run checks the same.
  const run = (env) => spawnSync(process.execPath, [path.join(RUNTIME, "scripts", "release-name-gate.mjs")], { env: { PATH: process.env.PATH, ...env }, encoding: "utf8" });
  assert.equal(run({}).status, 0, run({}).stderr);
  assert.equal(run({ DRY_RUN: "false" }).status, 0, "a real run needs no flag");
});

test("SHA256SUMS lists every file but itself, sorted, in sha256sum's format", () => {
  const d = path.join(TMP, "sums");
  fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, "b.zip"), "b");
  fs.writeFileSync(path.join(d, "a.tgz"), "a");
  fs.writeFileSync(path.join(d, "SHA256SUMS"), "old");
  assert.equal(sha256sums(d), "ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb  a.tgz\n3e23e8160039594a33894f6564e1b1348bbd7a0088d42c4acb73eeaed59c009d  b.zip\n");
});

test("the SBOM is the released package's: metadata names it, the scratch project and local paths are gone, its dependencies are listed", () => {
  // The shape npm 10/11 writes for a scratch project with the tarball installed.
  const raw = {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    metadata: { tools: [{ vendor: "npm", name: "cli" }], component: { "bom-ref": "x-sbom@3.1.0", type: "library", name: "sbom-scratch", version: "3.1.0", purl: "pkg:npm/x-sbom@3.1.0" } },
    components: [
      { "bom-ref": "x@3.1.0", type: "library", name: "x", version: "3.1.0", purl: "pkg:npm/x@3.1.0", properties: [{ name: "cdx:npm:package:path", value: "node_modules/x" }], externalReferences: [{ type: "distribution", url: "file:/tmp/build/dist/x-3.1.0.tgz" }] },
      { "bom-ref": "dep@1.0.0", type: "library", name: "dep", version: "1.0.0", purl: "pkg:npm/dep@1.0.0" },
    ],
    dependencies: [{ ref: "x-sbom@3.1.0", dependsOn: ["x@3.1.0"] }, { ref: "x@3.1.0", dependsOn: ["dep@1.0.0"] }],
  };
  const s = packageSbom(raw, { name: "x", version: "3.1.0", dependencies: { dep: "1.0.0" } });
  assert.equal(s.metadata.component.purl, "pkg:npm/x@3.1.0");
  assert.equal(s.metadata.component.type, "application");
  assert.deepEqual(s.metadata.component.externalReferences, [{ type: "distribution", url: "https://registry.npmjs.org/x/-/x-3.1.0.tgz" }], "not the local tarball npm installed it from");
  assert.deepEqual(s.components.map((c) => c.name), ["dep"]);
  assert.deepEqual(s.dependencies.map((d) => d.ref), ["x@3.1.0"]);
  assert.doesNotMatch(JSON.stringify(s), /sbom-scratch|node_modules\/x/);
  assert.throws(() => packageSbom({ ...raw, bomFormat: "SPDX" }, { name: "x", version: "3.1.0" }), /isn't CycloneDX/);
  assert.throws(() => packageSbom(raw, { name: "x", version: "3.2.0" }), /doesn't list x@3\.2\.0/);
  assert.throws(() => packageSbom(raw, { name: "x", version: "3.1.0", dependencies: { other: "2.0.0" } }), /doesn't list other@2\.0\.0/);
  assert.throws(() => packageSbom(raw, { name: "x", version: "3.1.0", dependencies: { dep: "^1.0.0" } }), /dep is "\^1\.0\.0": pin an exact version/);
  const fileRef = structuredClone(raw);
  fileRef.components[1].externalReferences = [{ type: "distribution", url: "file:../vendor/dep-1.0.0.tgz" }];
  assert.throws(() => packageSbom(fileRef, { name: "x", version: "3.1.0" }), /local path/, "a dependency installed from a file");
  const mac = structuredClone(raw);
  mac.components[1].properties = [{ name: "cdx:npm:package:path", value: "/private/var/folders/x/T/node_modules/dep" }];
  assert.throws(() => packageSbom(mac, { name: "x", version: "3.1.0" }), /local path/);
  const leaky = structuredClone(raw);
  leaky.components[1].properties = [{ name: "cdx:npm:package:path", value: "/home/sam/build/node_modules/dep" }];
  assert.throws(() => packageSbom(leaky, { name: "x", version: "3.1.0" }), /local path/);
});

test("the product README carries the repository's owner/name when the release knows it, else the placeholder", async () => {
  const { build } = await import("../scripts/build-host-packages.mjs");
  const read = (repo) => {
    const out = fs.mkdtempSync(path.join(TMP, "pr-"));
    fs.rmSync(out, { recursive: true });
    return fs.readFileSync(path.join(build({ out, targets: ["product-repo"], productRepo: repo }).built["product-repo"], "README.md"), "utf8");
  };
  assert.match(read("acme/memory"), /\/plugin marketplace add acme\/memory\n/);
  assert.match(read("not a repo; rm -rf"), /\/plugin marketplace add pankaj-mahaur\/agent-daemon-memory\n/);
  assert.match(read(undefined), /pankaj-mahaur\/agent-daemon-memory/);
});

const hasZip = spawnSync("zip", ["-v"], { encoding: "utf8" }).status === 0;
test("the build script produces every artifact the release lists (SBOM aside: it needs the registry)", { skip: hasZip ? false : "zip isn't installed here", timeout: 300_000 }, async () => {
  const out = path.join(TMP, "release");
  const r = await releaseBuild({ out, sbom: false, log: () => {} });
  const names = artifactNames(r.version);
  assert.deepEqual(names.filter((n) => !n.endsWith(".cdx.json")).sort(), fs.readdirSync(r.dist).sort());
  const p = PRODUCT.package;
  const v = r.version;
  assert.deepEqual(names, [`${p}-${v}.tgz`, `${p}-${v}.cdx.json`, "tools-list.json", `${p}-claude-code-marketplace-${v}.zip`, `${p}-claude-code-marketplace-legacy-${v}.zip`, `${p}-product-repo-${v}.zip`, `${p}-agent-plugin-${v}.zip`, `${p}-cursor-${v}.zip`, `${p}-gemini-extension-${v}.zip`, "server.json", "SHA256SUMS"]);
  assert.equal(fs.readFileSync(path.join(r.dist, "SHA256SUMS"), "utf8"), sha256sums(r.dist));
  const hook = (root) => JSON.parse(fs.readFileSync(path.join(root, "claude-code", "plugins", PRODUCT.plugin, "hooks", "hooks.json"), "utf8")).hooks.UserPromptSubmit[0].hooks[0];
  assert.equal(hook(r.hosts).command, "node", "the product's marketplace: exec form");
  assert.match(hook(r.legacy).command, /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/server\/hook\.mjs" prompt\.submit --host claude-code --plugin$/, "the old marketplace: shell form");
  assert.equal(hook(r.legacy).args, undefined);
  const product = path.join(r.hosts, "product-repo");
  assert.ok(fs.existsSync(path.join(product, ".claude-plugin", "marketplace.json")) && fs.existsSync(path.join(product, "plugins", PRODUCT.plugin, ".claude-plugin", "icon.png")));
  assert.match(fs.readFileSync(path.join(product, "README.md"), "utf8"), /## Claude Code[\s\S]*## Every other agent: the npm package/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(r.dist, "tools-list.json"), "utf8")).schemaVersion, 1);
  await assert.rejects(releaseBuild({ out, sbom: false, log: () => {} }), /pick an empty folder/, "never over an earlier build");
  // Each zip's top folder is what its host unpacks.
  if (spawnSync("unzip", ["-v"]).status === 0) {
    const top = (zip) => [...new Set(spawnSync("unzip", ["-Z1", path.join(r.dist, zip)], { encoding: "utf8" }).stdout.split("\n").filter(Boolean).map((l) => l.split("/")[0]))];
    assert.deepEqual(top(`${p}-claude-code-marketplace-${v}.zip`), ["claude-code"]);
    assert.deepEqual(top(`${p}-claude-code-marketplace-legacy-${v}.zip`), ["claude-code"]);
    assert.deepEqual(top(`${p}-product-repo-${v}.zip`), ["product-repo"]);
    assert.deepEqual(top(`${p}-agent-plugin-${v}.zip`), [p]);
    assert.deepEqual(top(`${p}-cursor-${v}.zip`), [p]);
    assert.deepEqual(top(`${p}-gemini-extension-${v}.zip`), ["gemini"]);
  }

  // What the catalog check can say about any build of this tree; review, attestation and the bench
  // record are the owner's, and are checked at the release.
  const built = checkCatalogRelease({ out });
  const artifacts = ["artifact", "copies", "export", "hashes", "version", "shards", "skills", "server"];
  assert.deepEqual(built.problems.filter((x) => artifacts.includes(x.rule)), []);
});

test("the catalog is checked before anything is published, on the whole history, with no private list", () => {
  const s = steps("build");
  const at = (re) => s.findIndex((x) => re.test(x.body));
  assert.match(s.find((x) => x.name.startsWith("Checkout")).body, /persist-credentials: false\n {10}fetch-depth: 0\n/, "the attested commit must be reachable");
  const build = at(/release-memory-build\.mjs --out/);
  const rules = at(/run: node scripts\/check-catalog\.mjs --release\n/);
  const check = at(/run: node scripts\/release-catalog-check\.mjs --out "\$RUNNER_TEMP\/out"\n/);
  const upload = at(/upload-artifact/);
  assert.ok(build >= 0 && rules > build && check > build && upload > check && upload > rules, "after the build, before the upload");
  for (const i of [rules, check]) assert.doesNotMatch(s[i].body, /continue-on-error|\n {8}if:|\|\| true/);
  assert.doesNotMatch(text, /AD_PRIVATE_DENYLIST|secrets\.[A-Z_]*DENY/, "the private list never reaches this repository");
  assert.match(s[upload].body, /\/out\/locks\n/, "the staged lock files travel with the artifacts");
});

test("the marketplace commit carries the checked lock files, and stops before a push when they differ", { skip: process.platform === "win32" ? "runs the step's own bash" : false }, () => {
  const step = steps("release").find((x) => /^Commit the released plugin tree/.test(x.name)).body;
  const from = step.indexOf("rm -rf .claude-plugin plugins");
  const to = step.indexOf("\n", step.indexOf('echo "marketplace tree unchanged"'));
  assert.ok(from > 0 && to > from && to < step.indexOf("git push"), "the comparison sits before the first push");
  const script = step.slice(from, to).replace(/\n {10}/g, "\n");

  const work = fs.mkdtempSync(path.join(TMP, "commit-"));
  const put = (file, body) => {
    fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
    fs.writeFileSync(path.join(work, file), body);
  };
  for (const f of [".claude-plugin/marketplace.json", "plugins/one/plugin.json"]) put(`trees/marketplace/claude-code/${f}`, "{}\n");
  put("out/locks/released.lock.json", '{"version":"9.9.9"}\n');
  put("out/locks/shipped-ids.lock", "orchard-check\n");
  put("repo/catalog/index.md", "index\n");
  const repo = path.join(work, "repo");
  const env = { PATH: process.env.PATH, HOME: work, GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid", V: "9.9.9" };
  const sh = (body) => spawnSync("bash", ["-euo", "pipefail", "-c", body], { cwd: repo, env, encoding: "utf8" });
  assert.equal(sh("git init -q -b main && git add catalog && git commit -q -m start").status, 0);

  const first = sh(`${script}\necho reached-push`);
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /reached-push/);
  assert.equal(sh("git show HEAD:catalog/shipped-ids.lock").stdout, "orchard-check\n");
  assert.equal(sh("git show HEAD:catalog/released.lock.json").stdout, '{"version":"9.9.9"}\n');

  const again = sh(`${script}\necho reached-push`);
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /marketplace tree unchanged/);
  assert.doesNotMatch(again.stdout, /reached-push/);

  // An ignore rule would keep a lock file out of the commit: the job must stop, not push.
  put("repo/.gitignore", "catalog/*.lock\n");
  assert.equal(sh("git rm -q --cached catalog/shipped-ids.lock && git commit -q -m dropped").status, 0);
  const dropped = sh(`${script}\necho reached-push`);
  assert.notEqual(dropped.status, 0);
  assert.doesNotMatch(dropped.stdout, /reached-push/);
});

test("the build refuses a package whose tools/list isn't the reviewed one", { skip: hasZip ? false : "zip isn't installed here", timeout: 300_000 }, async () => {
  const golden = path.join(TMP, "skewed-golden.json");
  const real = JSON.parse(fs.readFileSync(path.join(RUNTIME, "test", "fixtures", "tools-list.golden.json"), "utf8"));
  fs.writeFileSync(golden, JSON.stringify({ ...real, hashes: { ...real.hashes, "cursor/auto": "0".repeat(64) } }));
  await assert.rejects(releaseBuild({ out: path.join(TMP, "skewed"), sbom: false, golden, log: () => {} }), /the package's tools\/list isn't the reviewed one:\n {2}cursor\/auto/);
});

test("the marketplace tree: committed by the release job only, from the checksummed zip; a refused push becomes a PR or manual steps, never a failure", () => {
  const build = block("build");
  assert.doesNotMatch(build, /plugins/, "never the build job");
  assert.doesNotMatch(block("publish"), /Commit the released plugin tree/);
  const s = steps("release");
  const tree = s.find((x) => /^Commit the released plugin tree/.test(x.name)).body;
  assert.match(tree, /cp -R \.\.\/trees\/marketplace\/claude-code\/\.claude-plugin \.\.\/trees\/marketplace\/claude-code\/plugins \./);
  assert.match(tree, /cp \.\.\/out\/locks\/released\.lock\.json \.\.\/out\/locks\/shipped-ids\.lock catalog\/\n/);
  assert.match(tree, /git add -A \.claude-plugin plugins catalog\/released\.lock\.json catalog\/shipped-ids\.lock\n/);
  assert.match(tree, /git show "HEAD:catalog\/\$f" \| cmp - "\.\.\/out\/locks\/\$f" \|\| \{ echo "::error::/);
  assert.match(tree, /GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.match(tree, /ORIGIN="https:\/\/x-access-token:\$\{GH_TOKEN\}@github\.com\/\$\{GITHUB_REPOSITORY\}\.git"/, "the token is passed only for the push");
  assert.match(tree, /if git push "\$ORIGIN" HEAD:main; then (dispatch_ci main; )?exit 0; fi/, "a direct push first");
  assert.match(tree, /BRANCH="release\/memory-v\$V"/);
  assert.match(tree, /git push --force "\$ORIGIN" "HEAD:refs\/heads\/\$BRANCH"/);
  assert.match(tree, /gh pr list --repo "\$GITHUB_REPOSITORY" --head "\$BRANCH" --base main --state open/, "a re-run doesn't open a second pull request");
  assert.match(tree, /if gh pr create --repo "\$GITHUB_REPOSITORY" --base main --head "\$BRANCH"[\s\S]*?; then (dispatch_ci "\$BRANCH"; )?exit 0; fi\n {10}echo "::warning::could not open the pull request[^\n]*gh pr create/, "no permission to open a PR: manual steps, job passes");
  const body = tree.slice(tree.indexOf("run: |"));
  assert.doesNotMatch(body.split("\n").filter((l) => l.trim()).at(-2) ?? "", /exit 1/);
});

test("the release job dispatches CI on main after the tree commit (GITHUB_TOKEN pushes start no workflow)", () => {
  const release = block("release");
  assert.match(release, /permissions:\n(?: {6}.*\n)*? {6}actions: write/, "actions: write on the release job");
  assert.match(text, /^permissions:\n {2}contents: read$/m, "top level stays read-only");
  const body = steps("release").find((s) => /Commit the released plugin tree/.test(s.name)).body;
  assert.match(body, /gh workflow run "\$wf" --repo "\$GITHUB_REPOSITORY" --ref "\$1"/);
  assert.match(body, /for wf in test\.yml validate-plugin\.yml/);
  assert.match(body, /git push "\$ORIGIN" HEAD:main; then dispatch_ci main; exit 0/, "after the direct push");
  assert.match(body, /already open"; dispatch_ci "\$BRANCH"; exit 0/, "after the fallback branch, existing PR: CI runs on the branch itself");
  assert.match(body, /dispatched runs on the branch\."; then dispatch_ci "\$BRANCH"; exit 0/, "after the fallback PR is opened: CI runs on the branch itself");
  for (const wf of ["test.yml", "validate-plugin.yml"]) {
    const y = fs.readFileSync(path.join(RUNTIME, ".github", "workflows", wf), "utf8").replace(/\r\n/g, "\n");
    assert.match(y, /\non:\n(?: {2}.*\n)*? {2}workflow_dispatch:/, `${wf} accepts workflow_dispatch`);
  }
});

test("test.yml: one quick job on PRs and main, the full matrix nightly and on dispatch, an issue on a failed nightly", () => {
  const y = fs.readFileSync(path.join(RUNTIME, ".github", "workflows", "test.yml"), "utf8").replace(/\r\n/g, "\n");
  assert.match(y, /^ {2}schedule:\n {4}- cron: "30 21 \* \* \*"/m, "nightly cron");
  assert.match(y, /^ {2}workflow_dispatch:\n {4}inputs:\n {6}os:\n(?: {8}.*\n)*? {8}options: \[all, ubuntu-latest, macos-latest, windows-latest\]/m, "OS choice on dispatch");
  assert.match(y, /^concurrency:\n {2}group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}$/m, "cancel PR runs only");
  const jobBlock = (id) => (y.match(new RegExp(`^ {2}${id}:\\n((?: {4}.*\\n|\\n| {6}.*\\n)*)`, "m")) || [])[0] || "";
  const quick = jobBlock("quick");
  assert.match(quick, /if: github\.event_name == 'pull_request' \|\| github\.event_name == 'push'/);
  assert.doesNotMatch(quick, /npm test|node --test/, "no test run on a PR");
  for (const id of ["plan", "test", "flows", "flows-run", "install-e2e"]) {
    assert.ok(jobBlock(id), `job ${id} exists`);
  }
  for (const id of ["test", "flows", "flows-run", "install-e2e"]) {
    assert.match(jobBlock(id), /needs: plan/, `${id} waits for the plan (nightly and dispatch only)`);
    const out = id === "flows-run" ? "flows_run" : "os";
    assert.match(jobBlock(id), new RegExp(`fromJSON\\(needs\\.plan\\.outputs\\.${out}\\)`), `${id} follows the OS choice`);
  }
  // A matrix emptied by `exclude` fails the run with no failed job (a dispatch on ubuntu-latest alone):
  // flows-run takes its legs from the plan and is skipped when there are none.
  assert.doesNotMatch(jobBlock("flows-run"), /exclude:/, "flows-run has no exclude");
  assert.match(jobBlock("flows-run"), /if: needs\.plan\.outputs\.flows_run != '\[\]'/, "flows-run is skipped on an empty list");
  assert.match(jobBlock("plan"), /if: github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'/);
  const issue = jobBlock("nightly-issue");
  assert.match(issue, /github\.event_name == 'schedule'/);
  assert.match(issue, /issues: write/);
  assert.match(issue, /label nightly-ci/);
  assert.match(issue, /gh issue (comment|create)/);
  assert.equal((y.match(/issues: write/g) || []).length, 1, "issues: write on that job only");
  assert.match(y, /^permissions:\n {2}contents: read$/m);
  const v = fs.readFileSync(path.join(RUNTIME, ".github", "workflows", "validate-plugin.yml"), "utf8").replace(/\r\n/g, "\n");
  assert.match(v, /cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/);
  assert.match(v, /runs-on: ubuntu-latest/);
  // Both run once a night, in the first flows shard: the catalog's age checks and the whole bench.
  for (const run of ["check-catalog.mjs --nightly", "catalog-eval.mjs --full"]) {
    assert.match(y, new RegExp(`if: matrix\\.shard == '1/2'\\n {8}run: node scripts/${run.replace(".", "\\.")}\\n`), run);
  }
  assert.doesNotMatch(y, /catalog-eval\.mjs[^\n]*--record/, "the record is the owner's to write");
});

test("test.yml: the memory suites run in three parts, and the serial latency steps run after a failed suite too", () => {
  const y = fs.readFileSync(path.join(RUNTIME, ".github", "workflows", "test.yml"), "utf8").replace(/\r\n/g, "\n");
  const job = y.slice(y.indexOf("\n  test:\n"), y.indexOf("\n  flows:\n"));
  const shards = JSON.parse(job.match(/^ {8}shard: (\[.*\])$/m)[1]);
  assert.deepEqual(shards, ["1/3", "2/3", "3/3"]);
  for (const [, s] of job.matchAll(/matrix\.shard == '([^']+)'/g)) assert.ok(shards.includes(s), `${s} is one of the parts`);
  assert.match(job, /- name: Run test suite \(memory\)\n {8}id: suite\n/);
  for (const name of ["Hook latency (serial)", "Hook budgets (serial)"]) {
    const step = job.split("\n      - name: ").find((x) => x.startsWith(name));
    assert.match(step, /\n {8}if: \$\{\{ !cancelled\(\) && steps\.suite\.outcome != 'skipped' && matrix\.shard == '\d\/3' \}\}\n/, name);
  }
});

test("a real run publishes from main only", () => {
  const s = steps("publish");
  assert.match(s[0].body, /REF: \$\{\{ github\.ref \}\}/, "the ref reaches the script through env");
  assert.match(s[0].body, /if \[ "\$REF" != "refs\/heads\/main" \]; then echo "::error::/, "the first publish step refuses another ref");
});

test("every version source agrees: package template, root package, lockfile, CHANGELOG; the committed plugin tree is never ahead", () => {
  const read = (...p) => JSON.parse(fs.readFileSync(path.join(RUNTIME, ...p), "utf8"));
  const v = read("package", "package.json").version;
  assert.match(v, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
  assert.equal(read("package.json").version, v, "root package.json");
  const lock = read("package-lock.json");
  assert.equal(lock.version, v, "package-lock.json");
  assert.equal(lock.packages[""].version, v, "package-lock.json packages['']");
  const changelog = fs.readFileSync(path.join(RUNTIME, "CHANGELOG.md"), "utf8");
  assert.match(changelog, new RegExp(`^## ${v.replace(/\./g, "\\.")}(?: \\(beta\\))?$`, "m"), `CHANGELOG has a ## ${v} section`);
  // The release job bumps the committed plugin tree: it carries the last released version, never a later one.
  const num = (x) => x.split("-")[0].split(".").map(Number).reduce((a, n) => a * 1000 + n, 0);
  const plugin = read("plugins", PRODUCT.plugin, ".claude-plugin", "plugin.json").version;
  const market = read(".claude-plugin", "marketplace.json");
  assert.equal(read("plugins", PRODUCT.plugin, "server", "package.json").version, plugin, "the plugin's server copy");
  assert.equal(market.metadata.version, plugin, "marketplace metadata");
  for (const p of market.plugins) assert.equal(p.version, plugin, `marketplace entry ${p.name}`);
  assert.ok(num(plugin) <= num(v), `the plugin tree (${plugin}) is ahead of the package (${v})`);
});

test("the build job installs with --ignore-scripts, and the package builds and tests without a native module", () => {
  const install = steps("build").find((s) => /^Install deps/.test(s.name));
  assert.ok(install, "the build job has an install step");
  assert.match(install.body, /run: npm ci --ignore-scripts\n/, "no dependency install script runs in the release build");
  for (const s of steps("build")) assert.doesNotMatch(s.body, /npm (ci|install)(?! --ignore-scripts)/, `${s.name}: no other npm install in the build job`);
  // better-sqlite3 is optional and its native build is what --ignore-scripts skips: the tests run on node:sqlite
  const tests = steps("build").find((s) => /^Package, host-package and release tests/.test(s.name));
  assert.match(tests.body, /AD_SQLITE_DRIVER: node:sqlite/);
});

test("every action in every workflow is pinned to a full commit SHA, with its version in a comment", () => {
  const dir = path.join(RUNTIME, ".github", "workflows");
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((x) => /\.ya?ml$/.test(x))) {
    for (const m of fs.readFileSync(path.join(dir, f), "utf8").matchAll(/^\s*(?:- )?uses:\s*(\S+)(.*)$/gm)) {
      n++;
      if (m[1].startsWith("./")) continue;
      assert.match(m[1], /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/, `${f}: ${m[1]} must be pinned to a 40-hex SHA`);
      assert.match(m[2], /^\s+#\s*v\d+(\.\d+){0,2}\s*$/, `${f}: ${m[1]} needs a "# vX.Y.Z" comment`);
    }
  }
  assert.ok(n >= 10, "the scan saw the workflows' actions");
});

test("rolling back the marketplace keeps the record of what npm has released", () => {
  const doc = fs.readFileSync(new URL("../docs/releasing.md", import.meta.url), "utf8");
  const step = doc.slice(doc.indexOf("## Rollback")).split("- **Marketplace.**")[1].split("- **GitHub release.**")[0];
  assert.match(step, /git revert --no-commit/);
  assert.match(step, /git checkout HEAD -- catalog\/released\.lock\.json catalog\/shipped-ids\.lock/);
});
