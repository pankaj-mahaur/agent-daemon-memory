import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { findTrees } from "../scripts/validate-built-trees.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const SCRIPT = path.join(ROOT, "scripts", "validate-built-trees.mjs");

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "ad-vbt-"));
}

// An environment where no claude binary can be found: an empty PATH folder.
function noClaudeEnv(empty) {
  const env = { ...process.env, PATH: empty };
  delete env.AD_SKIP_CLAUDE_CLI;
  delete env.AD_CLAUDE_BIN;
  delete env.AD_E2E_CLAUDE_BIN;
  return env;
}

test("findTrees lists each plugin folder and each marketplace manifest, and nothing else", () => {
  const out = tmpdir();
  try {
    const put = (rel, body = "{}") => {
      fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
      fs.writeFileSync(path.join(out, rel), body);
    };
    put("claude-code/.claude-plugin/marketplace.json");
    put("claude-code/plugins/memory/.claude-plugin/plugin.json");
    put("claude-code/plugins/notaplugin/README.md", "x");
    put("product-repo/.claude-plugin/marketplace.json");
    put("cursor/agent-daemon-memory/plugin.json");
    const t = findTrees(out);
    assert.deepEqual(t.plugins.map((p) => path.relative(out, p)), [path.join("claude-code", "plugins", "memory")]);
    assert.deepEqual(t.marketplaces.map((p) => path.relative(out, p)).sort(), [path.join("claude-code", ".claude-plugin", "marketplace.json"), path.join("product-repo", ".claude-plugin", "marketplace.json")]);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test("without the claude CLI the script prints a notice and passes; --require makes it fail", () => {
  const empty = tmpdir();
  try {
    const env = noClaudeEnv(empty);
    const soft = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8", env, timeout: 60000 });
    assert.equal(soft.status, 0, soft.stderr);
    assert.match(soft.stdout, /::notice::claude plugin validate skipped/);
    const hard = spawnSync(process.execPath, [SCRIPT, "--require"], { encoding: "utf8", env, timeout: 60000 });
    assert.equal(hard.status, 1);
    assert.match(hard.stderr, /::error::claude plugin validate skipped/);
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

test("AD_SKIP_CLAUDE_CLI=1 skips with a notice", () => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8", env: { ...process.env, AD_SKIP_CLAUDE_CLI: "1" }, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /AD_SKIP_CLAUDE_CLI=1/);
});

test("with a stand-in claude the script validates every tree with --strict and reports a failure", () => {
  const dir = tmpdir();
  try {
    const log = path.join(dir, "calls.log");
    const fake = path.join(dir, "fake-claude.mjs");
    fs.writeFileSync(
      fake,
      `import fs from "node:fs";
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("9.9.9 (fake)"); process.exit(0); }
fs.appendFileSync(${JSON.stringify(log)}, a.join(" ") + "\\n");
process.exit(process.env.FAKE_CLAUDE_FAIL && a[a.length - 1].includes(process.env.FAKE_CLAUDE_FAIL) ? 1 : 0);
`,
    );
    const bin = path.join(dir, process.platform === "win32" ? "claude.cmd" : "claude");
    fs.writeFileSync(bin, process.platform === "win32" ? `@"${process.execPath}" "${fake}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${fake}" "$@"\n`, { mode: 0o755 });
    const env = { ...process.env, AD_CLAUDE_BIN: bin };
    delete env.AD_SKIP_CLAUDE_CLI;
    const ok = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8", env, timeout: 280000 });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    const calls = fs.readFileSync(log, "utf8").trim().split("\n");
    assert.ok(calls.length >= 3, `at least one plugin and two marketplaces, got ${calls.length}`);
    for (const c of calls) assert.match(c, /^plugin validate --strict /);
    assert.ok(calls.some((c) => /marketplace\.json$/.test(c)), "a marketplace was validated");
    assert.ok(calls.some((c) => /plugins[\\/][^\\/]+$/.test(c)), "a plugin tree was validated");
    const bad = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8", env: { ...env, FAKE_CLAUDE_FAIL: "product-repo" }, timeout: 280000 });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /::error::claude plugin validate --strict failed on product-repo/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
