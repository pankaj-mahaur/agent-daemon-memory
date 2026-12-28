// The verify engine ships: it runs from the BUILT plugin tree (server/verify.mjs)
// and from the packed npm tarball (`agent-daemon-memory verify`), with a temp home;
// the build copies the verify pack's references and the agents folder (counted).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fixture, touch, tempHomeEnv, cleanup, tmpDir } from "../testkit/verify-fixtures.mjs";

const hosts = await import("../scripts/build-host-packages.mjs");
const mem = await import("../scripts/build-memory-package.mjs");
after(cleanup);

const runNode = (args, { cwd, env }) => spawnSync(process.execPath, args, { cwd, env, encoding: "utf8", timeout: 120_000, windowsHide: true });

test("the engine is in both closures: plugin server entries and the npm package entries", () => {
  assert.ok(hosts.SERVER_ENTRIES.includes("bin/verify.mjs"));
  assert.ok(mem.ENTRIES.includes("bin/verify.mjs"));
  for (const c of [mem.closure(hosts.SERVER_ENTRIES), mem.closure()]) {
    assert.deepEqual(c.problems, []);
    for (const f of ["src/verify/detect.mjs", "src/verify/select.mjs", "src/verify/run.mjs", "src/verify/summary.mjs", "src/verify/state.mjs", "src/verify/evidence.mjs", "src/verify/cli.mjs"]) assert.ok(c.files.includes(f), f);
  }
  // No third-party package in the engine's own closure, but the optional store driver: the
  // lessons bridge (src/verify/lessons.mjs) opens the memory store only through a dynamic
  // import behind a try/catch, so a copy without better-sqlite3 runs verify and offers no lessons.
  assert.deepEqual(mem.closure(["bin/verify.mjs"]).bare.filter((b) => b !== "better-sqlite3"), []);
  for (const f of ["src/verify/lessons.mjs", "src/verify/causes.mjs", "src/verify/plan.mjs", "src/verify/detect-native.mjs"]) assert.ok(mem.closure().files.includes(f), f);
});

test("built plugin tree: server/verify.mjs runs the plan on a fixture and prints the summary", () => {
  const out = tmpDir("ad-verify-build-");
  const { built } = hosts.build({ out, targets: ["claude-code"] });
  const plugin = path.join(built["claude-code"], "plugins", hosts.NAME);
  const entry = path.join(plugin, "server", "verify.mjs");
  assert.ok(fs.existsSync(entry));
  const { home, env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  touch(dir, "src/math.mjs");
  const r = runNode([entry, "run", "--cwd", dir, "--budget", "full"], { cwd: dir, env });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PASS Unit tests — 2 passed, 0 failed, 1 skipped/);
  assert.match(r.stdout, /Budget: full \(5 min\)/);
  const file = r.stdout.match(/Summary file: (.+)$/m)[1];
  assert.ok(file.startsWith(env.AD_ROOT), file);
  const rep = runNode([entry, "report", "--cwd", dir], { cwd: dir, env });
  assert.match(r.stdout, /^verdict: pass\ncounts: 2 passed, 0 failed, 1 skipped\n/, "the verdict lines come first");
  assert.ok(r.stdout.endsWith(rep.stdout), "the report is the summary, without those lines");
  // The monorepo fixture from the built tree: one package touched, one verified.
  const mono = fixture("monorepo");
  touch(mono, "packages/beta/index.mjs");
  const m = runNode([entry, "run", "--cwd", mono], { cwd: dir, env });
  assert.equal(m.status, 0, m.stdout + m.stderr);
  assert.match(m.stdout, /PASS Unit tests \(packages\/beta\)/);
  assert.match(m.stdout, /packages\/alpha\) — package not touched by the diff/);
});

test("build: the verify pack's references (allowlisted) and agents/*.md are copied, counted", () => {
  const src = tmpDir("ad-verify-pack-src-");
  const put = (rel, text = "# x\n") => {
    fs.mkdirSync(path.dirname(path.join(src, rel)), { recursive: true });
    fs.writeFileSync(path.join(src, rel), text);
  };
  put("skills/verify/verify-tests/references/unit-tests.md");
  put("skills/verify/verify-tests/references/mutation.md");
  put("skills/verify/verify-change/references/router.md");
  put("skills/verify/verify-tests/references/notes.txt"); // not .md
  put("skills/verify/verify-tests/SKILL.md"); // not under references/
  put("skills/verify/private-pack/references/secret.md"); // not allowlisted
  put("agents/verifier.md");
  put("agents/.gitkeep", "");
  const plugin = tmpDir("ad-verify-pack-out-");
  const refs = hosts.writeVerifyPackReferences(plugin, { src: path.join(src, "skills", "verify") });
  assert.deepEqual(refs.sort(), ["skills/verify-change/references/router.md", "skills/verify-tests/references/mutation.md", "skills/verify-tests/references/unit-tests.md"]);
  assert.ok(!fs.existsSync(path.join(plugin, "skills", "private-pack")));
  const agents = hosts.writeAgents(plugin, { src: path.join(src, "agents") });
  assert.deepEqual(agents, ["agents/verifier.md"]);
  assert.equal(fs.readdirSync(path.join(plugin, "agents")).length, 1);
  // The repo's own sources: agents/ exists (placeholder until the verifier lands) and the build copies what is there.
  const repoAgents = fs.readdirSync(new URL("../agents/", import.meta.url)).filter((f) => f.endsWith(".md"));
  const plugin2 = tmpDir("ad-verify-pack-repo-");
  assert.equal(hosts.writeAgents(plugin2).length, repoAgents.length);
  assert.ok(repoAgents.includes("verifier.md"), "the verifier agent ships (plan D18)");
  const v = fs.readFileSync(path.join(plugin2, "agents", "verifier.md"), "utf8");
  assert.match(v, /^name: verifier$/m);
  assert.match(v, /^tools: Read, Grep, Glob$/m, "read-only tools only");
  assert.deepEqual(hosts.VERIFY_PACK_SKILLS, ["verify-change", "verify-tests", "verify-quality", "verify-security", "verify-ui", "verify-ship"]);
});

test("build: the real pack ships every entry skill and every reference file", () => {
  const SRC = new URL("../skills/verify/", import.meta.url);
  const plugin = tmpDir("ad-verify-pack-real-");
  const skills = hosts.writeVerifyPackSkills(plugin);
  const present = hosts.VERIFY_PACK_SKILLS.filter((s) => fs.existsSync(new URL(`${s}/SKILL.md`, SRC)));
  for (const s of ["verify-change", "verify-tests", "verify-quality", "verify-security", "verify-ui", "verify-ship"]) assert.ok(present.includes(s), `${s} has an entry skill`);
  assert.deepEqual(skills.sort(), present.map((s) => `skills/${s}/SKILL.md`).sort());
  const refs = hosts.writeVerifyPackReferences(plugin);
  const expected = hosts.VERIFY_PACK_SKILLS.flatMap((s) => {
    try { return fs.readdirSync(new URL(`${s}/references/`, SRC)).filter((f) => /^[\w.-]+\.md$/.test(f)).map((f) => `skills/${s}/references/${f}`); } catch { return []; }
  });
  assert.ok(expected.length >= 50, `${expected.length} reference files`);
  assert.deepEqual(refs.sort(), expected.sort());
  // Shared-core links resolve inside the plugin tree too.
  for (const r of [...skills, ...refs]) {
    const text = fs.readFileSync(path.join(plugin, r), "utf8");
    for (const m of text.matchAll(/\]\((\.\.\/[^)#]+\.md)\)/g)) assert.ok(fs.existsSync(path.resolve(path.dirname(path.join(plugin, r)), m[1])), `${r}: ${m[1]}`);
  }
});

test("packed npm tarball: `agent-daemon-memory verify run` works from the installed dist", () => {
  const out = tmpDir("ad-verify-npm-");
  mem.build({ out });
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const packDir = tmpDir("ad-verify-tgz-");
  const p = spawnSync(npm, ["pack", "--json", "--pack-destination", packDir], { cwd: out, encoding: "utf8", shell: process.platform === "win32", timeout: 120_000 });
  assert.equal(p.status, 0, p.stderr);
  const tgz = path.join(packDir, JSON.parse(p.stdout)[0].filename);
  const x = spawnSync("tar", ["-xzf", path.basename(tgz)], { cwd: packDir, encoding: "utf8", timeout: 60_000 });
  assert.equal(x.status, 0, x.stderr);
  const cli = path.join(packDir, "package", "dist", "cli.mjs");
  assert.ok(fs.existsSync(path.join(packDir, "package", "dist", "src", "verify", "run.mjs")), "dist ships src/verify");
  // The engine needs no npm dependency: run it from the unpacked tarball without node_modules.
  const { home, env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  touch(dir, "src/math.mjs");
  const r = runNode([cli, "verify", "run", "--cwd", dir], { cwd: dir, env });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PASS Unit tests — 2 passed, 0 failed, 1 skipped/);
  const docs = fixture("docs-only");
  touch(docs, "docs/guide.md", "y\n");
  const d = runNode([cli, "verify", "run", "--cwd", docs], { cwd: dir, env });
  assert.match(d.stdout, /No applicable technique for a docs-only change; ran nothing/);
});
