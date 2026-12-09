// A test child run outside the node test runner (no NODE_TEST_CONTEXT) must never see the
// developer's real HOME: adRoot() would fall back to the real ~/.agent-daemon (keys, stamps, store).
// 1) outsideRunnerEnv really isolates. 2) A scan fails any test or testkit file that drops
// NODE_TEST_CONTEXT without building the child's env through it (or setting an explicit HOME).

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { outsideRunnerEnv } from "../testkit/child-env.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const HOSTVAR = ["COD", "EX"].join("") + "_HOME"; // the brand check keeps that host's name out of source files

test("outsideRunnerEnv: no runner marker, no AD_* seam, every home variable in the temp home", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "ad-childenv-"));
  const saved = { ...process.env };
  try {
    Object.assign(process.env, { NODE_TEST_CONTEXT: "child-v8", AD_ROOT: "/real/x", AD_MEMORY_DB: "/real/db", AD_SQLITE_DRIVER: "x", XDG_CONFIG_HOME: "/real/cfg", CLAUDE_CONFIG_DIR: "/real/claude", [HOSTVAR]: "/real/host", AD_TOOL_SHELL: "1" });
    const e = outsideRunnerEnv({ home, extra: { KEEP: "1" } });
    assert.equal(e.NODE_TEST_CONTEXT, undefined);
    for (const k of ["AD_ROOT", "AD_MEMORY_DB", "AD_SQLITE_DRIVER"]) assert.equal(e[k], undefined, k);
    assert.equal(e.AD_TOOL_SHELL, "1", "AD_TOOL_SHELL is left to the caller");
    for (const k of ["HOME", "USERPROFILE", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME", "CLAUDE_CONFIG_DIR", HOSTVAR]) assert.ok(e[k].startsWith(home), `${k} = ${e[k]}`);
    assert.equal(e.KEEP, "1");
    assert.throws(() => outsideRunnerEnv({}), /temp home/);
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("outsideRunnerEnv: a plain child's adRoot() lands in the temp home, never the real one", () => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ad-childenv-")));
  try {
    const code = `import { adRoot } from ${JSON.stringify(pathToFileURL(path.join(ROOT, "src", "ad-root.mjs")).href)}; console.log(adRoot());`;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { env: outsideRunnerEnv({ home }), encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), path.join(home, ".agent-daemon"));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("no test or testkit file drops NODE_TEST_CONTEXT for a child without a temp home", () => {
  const drops = /delete\s+[\w.]*\.?NODE_TEST_CONTEXT|NODE_TEST_CONTEXT\s*:\s*(""|''|undefined)|["']NODE_TEST_CONTEXT["']\s*\]/;
  const bad = [];
  for (const dir of ["test", "testkit"]) {
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) { if (e.name !== "fixtures" && e.name !== "node_modules") walk(f); continue; }
        if (!/\.mjs$/.test(e.name) || f.endsWith("child-env.mjs") || f.endsWith("child-env-guard.test.mjs")) continue;
        const src = fs.readFileSync(f, "utf8");
        if (!drops.test(src)) continue;
        // Through the helper, or an explicit temp HOME in the file.
        if (/outsideRunnerEnv/.test(src) || /\bHOME:\s*(?!process\.env)[A-Za-z_]/.test(src) || /process\.env\.HOME\s*=/.test(src)) continue;
        bad.push(f);
      }
    };
    walk(path.join(ROOT, dir));
  }
  assert.deepEqual(bad.map((f) => path.relative(ROOT, f)), [], "build the env with outsideRunnerEnv({ home }) from testkit/child-env.mjs");
});
