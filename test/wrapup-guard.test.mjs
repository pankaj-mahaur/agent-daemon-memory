// The wrap-up loop's guards (13 §7, W6): never auto-applied (mutation-checked), applied only by
// the user's own review command, no model client or network, self-protect classes for the new
// verbs, and a mutation check for each guard: remove it from a copy of src/ and a probe must
// see the bad outcome the guard stopped.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SCRUB_ENV } from "../testkit/wrapup-fixtures.mjs";
import { CASES } from "../testkit/wrapup-mutations.mjs";
import { verbClass } from "../src/hooks/self-protect.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ad-wrapup-guard-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith(".mjs")) out.push(p);
  }
  return out;
};
const rel = (f) => path.relative(SRC, f).split(path.sep).join("/");
const importsOf = (file) => [...fs.readFileSync(file, "utf8").matchAll(/(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g)].map((m) => m[1]).filter((s) => s.startsWith("."));
const resolveImport = (file, spec) => rel(path.resolve(path.dirname(file), spec));

test("only the review command's module reaches the apply engines; hooks, tools, submit and the server never do", () => {
  const importers = [];
  for (const f of walk(SRC)) for (const spec of importsOf(f)) if (resolveImport(f, spec) === "wrapup/apply.mjs") importers.push(rel(f));
  // (plus `packs map adopt`, the user's own terminal command: it stores the adoption as a proposal and applies it with the review token
     // reviewToken() gives it, the same gate; only packs/cli.mjs, the user's packs command, reaches it)
  assert.deepEqual(importers.sort(), ["packs/cli/map.mjs", "wrapup/review.mjs"]);
  const mapCli = [];
  for (const f of walk(SRC)) for (const spec of importsOf(f)) if (resolveImport(f, spec) === "packs/cli/map.mjs") mapCli.push(rel(f));
  assert.deepEqual(mapCli.sort(), ["packs/cli.mjs"], "the adopt command is reached by the packs command line only");
  const reviewers = [];
  for (const f of walk(SRC)) for (const spec of importsOf(f)) if (resolveImport(f, spec) === "wrapup/review.mjs") reviewers.push(rel(f));
  assert.deepEqual(reviewers.sort(), ["review.mjs"], "the review module is reached by the review command only (a dynamic import)");
  // what a hook or the MCP server can reach (transitively through relative imports) holds no apply code
  const reach = (start) => {
    const seen = new Set();
    const q = [path.join(SRC, start)];
    while (q.length) {
      const f = q.pop();
      if (seen.has(f) || !fs.existsSync(f)) continue;
      seen.add(f);
      for (const spec of importsOf(f)) q.push(path.resolve(path.dirname(f), spec));
    }
    return [...seen].map(rel);
  };
  for (const start of ["wrapup/hooks.mjs", "wrapup/tools.mjs", "wrapup/submit.mjs", "hooks/stop-steps.mjs", "wrapup/store.mjs", "wrapup/brief.mjs", "wrapup/instr.mjs", "wrapup/places.mjs", "wrapup/notes.mjs", "wrapup/targets.mjs"]) {
    const r = reach(start);
    assert.ok(!r.includes("wrapup/apply.mjs") && !r.includes("wrapup/review.mjs"), `${start} reaches apply code`);
  }
});

test("the loop makes no model call and no network call: no model client, no http, no fetch in src/wrapup", () => {
  for (const f of walk(path.join(SRC, "wrapup"))) {
    const text = fs.readFileSync(f, "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/\bfetch\s*\(|node:https?|node:net|node:dgram|XMLHttpRequest|WebSocket|@anthropic|openai|anthropic\.com|api\.openai/i.test(text), `${rel(f)} reaches out`);
    // child processes: only git.mjs, through the trusted git
    if (/node:child_process/.test(text)) assert.equal(rel(f), "wrapup/git.mjs");
  }
  const git = fs.readFileSync(path.join(SRC, "wrapup", "git.mjs"), "utf8");
  assert.ok(!/node:child_process/.test(git), "git goes through safe-spawn's no-shell exec");
  assert.match(git, /trustedGit\(\)/);
});

test("phase 2: the modules that read the project's files and the store (rule inserts, places, notes, targets) write nothing; the review service is not theirs", () => {
  for (const f of ["wrapup/instr.mjs", "wrapup/places.mjs", "wrapup/notes.mjs", "wrapup/targets.mjs"]) {
    const text = fs.readFileSync(path.join(SRC, f), "utf8").replace(/\/\/.*$/gm, "");
    assert.ok(!/\b(writeFileSync|appendFileSync|renameSync|rmSync|rmdirSync|unlinkSync|mkdirSync|copyFileSync|cpSync|symlinkSync|writeFile|appendFile|rename|rm|unlink)\s*\(/.test(text), `${f} writes`);
    assert.ok(!/review-service/.test(text), `${f} reaches the review service`);
  }
  // the store's status changes (archive, revive) are made only through the review service, and only apply.mjs calls them
  const callers = [];
  for (const f of walk(SRC)) if (/\b(archiveStale|reviveArchived)\s*\(/.test(fs.readFileSync(f, "utf8").replace(/\/\/.*$/gm, ""))) callers.push(rel(f));
  assert.deepEqual(callers.filter((c) => c.startsWith("wrapup/")), ["wrapup/apply.mjs"]);
});

test("every writer to the proposal store's applied state is apply.mjs", () => {
  const offenders = [];
  for (const f of walk(path.join(SRC, "wrapup"))) {
    if (rel(f) === "wrapup/apply.mjs") continue;
    // Asking the store for applied proposals writes nothing.
    const code = fs.readFileSync(f, "utf8").replace(/listProposals\([^)]*\)/g, "");
    if (/status:\s*["']applied["']/.test(code)) offenders.push(rel(f));
  }
  assert.deepEqual(offenders, []);
});

test("self-protect: review undo/restore/--wrapup and config wrapup widening are the token's; wrapup verbs and narrowing are not", () => {
  const cls = (...a) => verbClass("pkg", a).cls;
  for (const a of [["review", "undo", "x"], ["review", "restore", "x"], ["review", "--wrapup"], ["review", "--wrapup", "--accept-all"], ["review", "--accept-all", "--kind", "docs"], ["config", "wrapup", "auto"], ["config", "wrapup", "offer"], ["config", "wrapup", "include", "docs/"], ["config", "wrapup", "kinds", "+skill"], ["config", "wrapup", "backlog", "BACKLOG.md"]]) assert.equal(cls(...a), "token", a.join(" "));
  for (const a of [["review", "--list"], ["review", "--wrapup", "--list"], ["wrapup", "status"], ["wrapup", "submit"], ["wrapup", "brief"]]) assert.equal(cls(...a), "read", a.join(" "));
  for (const a of [["config", "wrapup", "off"], ["config", "wrapup", "kinds", "-skill"], ["config", "wrapup", "exclude", "docs/"], ["config", "wrapup", "backlog", "off"]]) assert.equal(cls(...a), "variant", a.join(" "));
  assert.equal(verbClass("ad", ["memory", "review", "undo", "x"]).cls, "read", "unchanged: `ad memory` verbs keep their own rule");
});

// Mutation checks ----------------------------------------------------------------------------

/** A copy of src/ (and package.json) with one string replaced in one file. */
function mutated(name, file, from, to) {
  const dir = path.join(tmp, name);
  fs.cpSync(SRC, path.join(dir, "src"), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "package.json"), path.join(dir, "package.json"));
  if (fs.existsSync(path.join(ROOT, "node_modules"))) fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"));
  if (file) {
    // `file`, `from` and `to` may be arrays, element by element (a guard with a second line of defence in another file).
    const files = [].concat(file);
    [].concat(from).forEach((fr, i) => {
      const f = path.join(dir, "src", files[i] ?? files[0]);
      const text = fs.readFileSync(f, "utf8");
      assert.equal(text.split(fr).length - 1, 1, `the mutation target occurs once in ${files[i] ?? files[0]}: ${fr.slice(0, 50)}`);
      fs.writeFileSync(f, text.replace(fr, () => [].concat(to)[i]));
    });
  }
  return path.join(dir, "src");
}

function probe(srcDir, scenario) {
  const home = fs.mkdtempSync(path.join(tmp, "home-"));
  const env = { ...process.env, HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon"), NODE_TEST_CONTEXT: "1" };
  for (const k of SCRUB_ENV) delete env[k];
  const r = spawnSync(process.execPath, [path.join(ROOT, "testkit", "wrapup-probe.mjs"), srcDir, scenario], { env, encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").pop());
}


test("the unmutated tree: every probe scenario shows its guard holding", () => {
  const src = mutated("real", null);
  for (const c of CASES) assert.deepEqual(probe(src, c.scenario), c.good, c.scenario);
});

for (const c of CASES) {
  test(`mutation: with ${c.guard} removed, the probe sees the bad outcome (so the guard test is real)`, { skip: c.scenario === "colon" && process.platform === "win32" && "a colon can't be made in a Windows file name" }, () => {
    const src = mutated(`mut-${c.scenario}`, c.file, c.from, c.to);
    assert.deepEqual(probe(src, c.scenario), c.bad);
  });
}
