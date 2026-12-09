// M6: the marketplace entries can become git sources at `{name}--v{ver}` tags (12 v16.3). The release (M7)
// turns it on after the tags exist; until then the default build, and the committed marketplace, keep the
// relative paths. Here: the build option, its refusals, and that the flow range accepts the shipped beta.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, flowsDependencyRange, pluginSource, pluginTag } from "../scripts/build-host-packages.mjs";
import { satisfies } from "../src/memory-install/doctor-flows.mjs";

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "flows-mkt-src-")));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const marketplace = (out, target = "claude-code") => JSON.parse(fs.readFileSync(path.join(out, target, ".claude-plugin", "marketplace.json"), "utf8"));
const URL = "https://github.com/pankaj-mahaur/agent-daemon-memory";

test("the default build keeps relative-path entries", () => {
  const out = path.join(tmp, "default");
  build({ out, targets: ["claude-code"] });
  assert.deepEqual(marketplace(out).plugins.map((p) => p.source), ["./plugins/agent-daemon-memory", "./plugins/flow"]);
});

test("--git-sources: each entry is a git-subdir source at its {name}--v{version} tag, and the tree is unchanged", () => {
  const out = path.join(tmp, "git");
  const { version } = build({ out, targets: ["claude-code", "product-repo"], gitSources: { url: URL } });
  for (const target of ["claude-code", "product-repo"]) {
    const m = marketplace(out, target);
    assert.deepEqual(m.plugins.map((p) => p.source), [
      { source: "git-subdir", url: URL, path: "plugins/agent-daemon-memory", ref: `agent-daemon-memory--v${version}` },
      { source: "git-subdir", url: URL, path: "plugins/flow", ref: `flow--v${version}` },
    ]);
    // The path each entry names exists in the tree the tag will point at; the dependency range still travels with flow.
    for (const p of m.plugins) assert.ok(fs.existsSync(path.join(out, target, p.source.path, ".claude-plugin", "plugin.json")), `${p.name}: ${p.source.path} exists`);
    assert.deepEqual(m.plugins.find((p) => p.name === "flow").dependencies, [{ name: "agent-daemon-memory", version: flowsDependencyRange(version) }]);
  }
  // Same plugin trees as the default build: only the marketplace file differs.
  const base = path.join(tmp, "base");
  build({ out: base, targets: ["claude-code"] });
  for (const f of ["plugins/flow/.claude-plugin/plugin.json", "plugins/agent-daemon-memory/.claude-plugin/plugin.json", "plugins/flow/hooks/hooks.json"]) {
    assert.equal(fs.readFileSync(path.join(out, "claude-code", f), "utf8"), fs.readFileSync(path.join(base, "claude-code", f), "utf8"), f);
  }
});

test("a sha pins one entry; a bad url or sha is refused", () => {
  const sha = "a".repeat(40);
  assert.deepEqual(pluginSource("flow", "3.4.0", { url: URL, shas: { flow: sha } }), { source: "git-subdir", url: URL, path: "plugins/flow", ref: "flow--v3.4.0", sha });
  assert.equal(pluginSource("flow", "3.4.0", { url: URL, shas: {} }).sha, undefined);
  assert.equal(pluginSource("flow", "3.4.0"), "./plugins/flow", "no option, no change");
  assert.throws(() => pluginSource("flow", "3.4.0", { url: "git@github.com:x/y.git" }), /needs an https/);
  assert.throws(() => pluginSource("flow", "3.4.0", { url: "https://x/y z" }), /needs an https/);
  assert.throws(() => pluginSource("flow", "3.4.0", { url: URL, shas: { flow: "abc" } }), /40 hex/);
  assert.equal(pluginTag("flow", "3.4.0-beta.1"), "flow--v3.4.0-beta.1");
});

test("the flow range accepts the shipped beta and the release, and nothing below or at the next major", () => {
  assert.equal(flowsDependencyRange("3.4.0"), ">=3.4.0-0 <4");
  assert.equal(flowsDependencyRange("3.4.0-beta.1"), ">=3.4.0-0 <4");
  const range = flowsDependencyRange("3.4.0");
  for (const ok of ["3.4.0-beta.1", "3.4.0-beta.10", "3.4.0", "3.4.1", "3.9.0"]) assert.equal(satisfies(ok, range), true, ok);
  for (const no of ["3.3.9", "3.3.0", "4.0.0", "4.1.0"]) assert.equal(satisfies(no, range), false, no);
  assert.equal(satisfies("3.4.0", "^3.4"), null, "a form we don't read is not guessed");
});

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "build-host-packages.mjs");
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

test("the CLI: --git-sources needs a value; --git-sources-sha pins an entry and needs --git-sources", () => {
  const out = path.join(tmp, "cli-a");
  let r = run("--out", out, "--target", "claude-code", "--git-sources");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--git-sources needs the repository URL/);
  r = run("--out", out, "--target", "claude-code", "--git-sources", "--out", out);
  assert.equal(r.status, 1, "a flag where the URL belongs");
  r = run("--out", out, "--target", "claude-code", "--git-sources-sha", `flow=${"b".repeat(40)}`);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /needs --git-sources/);
  r = run("--out", out, "--target", "claude-code", "--git-sources", URL, "--git-sources-sha", "flow=abc");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /40 hex/);
  const ok = path.join(tmp, "cli-b");
  r = run("--out", ok, "--target", "claude-code", "--git-sources", URL, "--git-sources-sha", `flow=${"b".repeat(40)}`);
  assert.equal(r.status, 0, r.stderr);
  const m = marketplace(ok);
  assert.equal(m.plugins.find((p) => p.name === "flow").source.sha, "b".repeat(40));
  assert.equal(m.plugins.find((p) => p.name === "agent-daemon-memory").source.sha, undefined);
});
