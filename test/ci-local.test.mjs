import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseArgs, filterByPattern, pickQuick, catalogArgs, classify, isolatedEnv, diffMeta, splitTests, listTestFiles, OTHER_HOST_VAR, OTHER_HOST_DIR } from "../scripts/ci-local.mjs";

const ALL = ["test/memory-scope.test.mjs", "test/flows-run.test.mjs", "test/flows-verify.test.mjs", "test/startup.test.mjs"];

test("ci-local: arguments", () => {
  assert.deepEqual(parseArgs(["--quick", "--file", "flows", "--file=scope"]), { quick: true, files: ["flows", "scope"], help: false, allowRealHome: false });
  assert.equal(parseArgs(["--allow-real-home"]).allowRealHome, true);
  assert.throws(() => parseArgs(["--file"]), /needs a pattern/);
  assert.throws(() => parseArgs(["--nope"]), /unknown argument/);
});

test("ci-local: --file matches by path substring", () => {
  assert.deepEqual(filterByPattern(ALL, ["FLOWS"]), ["test/flows-run.test.mjs", "test/flows-verify.test.mjs"]);
});

test("ci-local: --quick picks touched tests and dependents by name", () => {
  const picked = pickQuick(["src/memory/scope.mjs", "test/startup.test.mjs", "docs/x.md", "src/flows/verify.mjs", "src/index.mjs"], ALL);
  assert.deepEqual(picked, ["test/flows-verify.test.mjs", "test/memory-scope.test.mjs", "test/startup.test.mjs"]);
});

test("ci-local: a seam refusal is skipped only inside an agent's shell", () => {
  const out = "Error: test seams need node --test";
  assert.equal(classify({ ok: true, output: "", agentShell: true }), "pass");
  assert.equal(classify({ ok: false, output: out, agentShell: true }), "seam");
  assert.equal(classify({ ok: false, output: out, agentShell: false }), "fail");
  assert.equal(classify({ ok: false, output: "AssertionError", agentShell: true }), "fail");
  assert.equal(classify({ ok: false, output: "AssertionError", agentShell: true, file: "test/startup.test.mjs" }), "seam");
  assert.equal(classify({ ok: false, output: "AssertionError", agentShell: false, file: "test/startup.test.mjs" }), "fail");
});

test("ci-local: steps get a temp home, and the metadata diff reports changes", () => {
  const e = isolatedEnv("/tmp/h", { HOME: "/real", PATH: "/bin" });
  assert.equal(e.HOME, "/tmp/h");
  assert.equal(e.USERPROFILE, "/tmp/h");
  assert.equal(e[OTHER_HOST_VAR], path.join("/tmp/h", OTHER_HOST_DIR));
  assert.equal(e.CLAUDE_CONFIG_DIR, path.join("/tmp/h", ".claude"));
  assert.ok(e.XDG_CONFIG_HOME.startsWith(path.join("/tmp/h")));
  assert.equal(e.PATH, "/bin");
  assert.deepEqual(diffMeta(new Map([["a", 1], ["b", 1]]), new Map([["b", 2], ["c", 1]])), { added: ["c"], removed: ["a"], changed: ["b"] });
});

test("real-home sandbox: without bwrap a full run is refused unless allowed; scoped, CI and --allow-real-home runs go on with a warning", async () => {
  const sb = await import("../scripts/real-home-sandbox.mjs");
  if (sb.bwrapWorks()) {
    assert.equal(sb.decideMode({}).mode, "sandbox");
    const s = sb.makeSandbox();
    try { assert.ok(s.prefix.includes("--dev-bind") && s.covered.every((c) => c.startsWith(sb.realHome()))); } finally { s.cleanup(); }
    return;
  }
  assert.equal(sb.decideMode({ env: {} }).mode, "refuse");
  for (const o of [{ partial: true }, { allowRealHome: true }, { env: { CI: "1" } }]) {
    const d = sb.decideMode({ env: {}, ...o });
    assert.equal(d.mode, "temp-home");
    assert.match(d.note, /NOT shielded/);
  }
});

test("ci-local: the private deny list is required only when the catalog changed", () => {
  const owner = (changed) => catalogArgs(changed).includes("--owner");
  assert.equal(owner(["src/memory/scope.mjs", "docs/catalog.md", "test/catalog-lock.test.mjs"]), false);
  assert.equal(owner(["catalog/items/debug/x/item.md"]), true);
  assert.equal(owner(["evals/catalog/thresholds.json"]), true);
  // No base to compare with: require it.
  assert.equal(owner(null), true);
});

test("ci-local: the hook latency files run one at a time, the same files as test.yml's serial step", () => {
  const all = listTestFiles();
  const { pool, latency, budgets } = splitTests(all);
  const yml = fs.readFileSync(new URL("../.github/workflows/test.yml", import.meta.url), "utf8");
  const globs = yml.match(/--test-concurrency=1 --test-timeout=\d+ (test\/hook-latency.*)/)[1].trim().split(" ");
  const inStep = all.filter((f) => globs.some((g) => path.posix.matchesGlob(f, g)));
  assert.ok(inStep.length > 1);
  assert.deepEqual(latency, inStep);
  assert.deepEqual(budgets, ["test/l7-latency.test.mjs", "test/startup.test.mjs"]);
  assert.deepEqual([...pool, ...latency, ...budgets].sort(), all, "every file runs once");
  // A --quick or --file run keeps them apart too; the strict budgets are for the full run only.
  const some = ["test/hook-latency.test.mjs", "test/skill-log-latency.test.mjs", "test/startup.test.mjs"];
  assert.deepEqual(splitTests(some, { partial: true }), { pool: ["test/startup.test.mjs"], latency: some.slice(0, 2), budgets: [] });
});
