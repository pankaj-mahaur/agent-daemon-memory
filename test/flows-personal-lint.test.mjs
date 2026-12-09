// The personal-content lint for flows sources (plan 12, M-D10): generic patterns, reserved names,
// and the private-term file named by AD_PRIVATE_DENYLIST. Needs nothing from the flows port.
// The real flows/ tree must be clean; every rule fails on a named mutation.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  FLOWS_DIR, GENERIC_RULES, NAMESPACED_OK, RESERVED, RESERVED_HOST, itemNames, loadPrivateDenylist, reservedNameHits, scanText, scanTree,
} from "../scripts/check-flows-personal.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "check-flows-personal.mjs");
const rules = (hits) => [...new Set(hits.map((h) => h.rule))].sort();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "flows-personal-"));
const put = (root, rel, text) => {
  const f = path.join(root, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
const run = (args, env = {}) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", env: { ...process.env, AD_PRIVATE_DENYLIST: "", ...env } });

test("the real flows/ sources are clean (generic patterns and reserved names)", () => {
  const hits = scanTree(FLOWS_DIR);
  assert.deepEqual(hits, [], hits.map((h) => `${h.file}:${h.line ?? ""} [${h.rule}] ${h.text ?? ""}`).join("\n"));
});

test("each generic rule fails on a named mutation", () => {
  const bad = {
    "third-person": "He approves the plan before anything is built.",
    "he-says": "| Phrase | He says |",
    "drive-path": "Open C:\\work\\notes first.",
    "mnt-path": "Copy it from /mnt/d/projects/app.",
    "home-path": "Look in /home/someone/projects.",
    "tilde-path": "Edit ~/.sometool/settings.json.",
    devanagari: "यह एक परीक्षा है",
    hinglish: "Isko abhi theek karo.",
    "ip-or-login": "ssh deploy@203.0.114.9",
    email: "Write to someone@corp.test.",
  };
  assert.deepEqual(Object.keys(bad).sort(), GENERIC_RULES.map(([r]) => r).sort(), "every generic rule has a mutation");
  for (const [rule, line] of Object.entries(bad)) assert.ok(rules(scanText("x.md", line)).includes(rule), `${rule} should fire on: ${line}`);
});

test("example paths and documentation addresses are allowed", () => {
  const ok = ["Windows paths read C:/Users/... in the notes.", "Use 192.0.2.10 or ~/.ssh/config as examples.", "See https://example.com/docs and write to user@example.com.", "Branch from <your main branch>."];
  for (const line of ok) assert.deepEqual(scanText("x.md", line), [], line);
});

test("personal metadata in front matter or JSON fails; the provenance fields of pack.json do not", () => {
  assert.ok(rules(scanText("a.md", "---\nname: a\nauthor: someone\n---\nbody")).includes("personal-field"));
  assert.ok(rules(scanText("a.md", "---\nname: a\norigin: \"a session\"\n---\nbody")).includes("personal-field"));
  assert.deepEqual(scanText("a.md", "---\nname: a\ndescription: d\n---\nThe origin: is a word in a body line."), []);
  assert.ok(rules(scanText("pack.json", '{ "author": "someone" }')).includes("personal-field"));
  assert.deepEqual(scanText("pack.json", '{ "origin": "own", "license": "MIT" }'), []);
});

test("private terms come only from the untracked file named by AD_PRIVATE_DENYLIST", () => {
  const dir = tmp();
  try {
    put(dir, "packs/x/presets/ok.md", "---\nname: ok\ndescription: d\nargument-hint: a\n---\nThe zebra-project rollout is next.\n");
    assert.deepEqual(scanTree(dir), [], "no list, no private-term hit");
    const list = path.join(dir, "denylist.txt");
    fs.writeFileSync(list, "# comment\n\nzebra-project\n");
    assert.deepEqual(loadPrivateDenylist(list), ["zebra-project"]);
    assert.deepEqual(loadPrivateDenylist(""), [], "unset means generic only");
    const hits = scanTree(dir, { privateTerms: loadPrivateDenylist(list) });
    assert.deepEqual(rules(hits), ["private-term"]);
    assert.ok(!JSON.stringify(hits).includes(list), "findings never name the list file");
    assert.throws(() => loadPrivateDenylist(path.join(dir, "missing.txt")), /ENOENT/, "an unreadable list is an error, never a silent clean");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the script: clean tree exits 0, a hit exits 1, an unreadable list exits 2, the list is applied", () => {
  const dir = tmp();
  try {
    put(dir, "presets/fine.md", "---\nname: fine\ndescription: d\n---\nPlain words for you.\n");
    const clean = run(["--root", dir]);
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);
    assert.match(clean.stdout, /generic patterns only/);
    put(dir, "presets/leak.md", "---\nname: leak\ndescription: d\n---\nSee /mnt/d/x for the zebra-project.\n");
    const dirty = run(["--root", dir]);
    assert.equal(dirty.status, 1);
    assert.match(dirty.stdout, /\[mnt-path\]/);
    assert.doesNotMatch(dirty.stdout, /private-term/);
    const list = path.join(dir, "..", `deny-${path.basename(dir)}.txt`);
    fs.writeFileSync(list, "zebra-project\n");
    try {
      const withList = run(["--root", dir], { AD_PRIVATE_DENYLIST: list });
      assert.match(withList.stdout, /\[private-term\]/);
      assert.match(withList.stdout, /1 private terms/);
    } finally {
      fs.rmSync(list, { force: true });
    }
    const missing = run(["--root", dir], { AD_PRIVATE_DENYLIST: path.join(dir, "nope.txt") });
    assert.equal(missing.status, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("reserved names: the host's built-ins, the bundled skills and the memory names", () => {
  for (const n of ["loop", "review", "plan", "debug", "status", "verify", "ship", "init", "goal", "compact", "context", "clear", "memory"]) assert.ok(RESERVED.includes(n), `${n} is reserved`);
  for (const n of ["remember", "recall", "report", "forget", "restore", "mode", "verify-run", "verify-report", "verify-plan", "verify-trust", "verify-change"]) assert.ok(RESERVED.includes(n), `${n} is reserved`);
  assert.deepEqual(RESERVED_HOST.filter((n) => !/^[a-z][a-z-]*$/.test(n)), []);
});

test("a pack item, preset, block or pack name that takes a reserved name fails; the namespaced plan block is the one pass", () => {
  const dir = tmp();
  try {
    for (const [rel, name] of [["packs/p/presets/status.md", "status"], ["packs/p/workflows/review.md", "review"], ["packs/p/skills/ship.md", "ship"], ["presets/loop.md", "loop"], ["blocks/debug.md", "debug"], ["packs/context/pack.json", "context"]]) {
      put(dir, rel, rel.endsWith(".json") ? '{ "name": "context", "items": [] }' : `---\nname: ${name}\ndescription: d\n---\nbody\n`);
    }
    // a front matter name that differs from its file is checked as well
    put(dir, "packs/p/presets/fine.md", "---\nname: goal\ndescription: d\n---\nbody\n");
    const hits = reservedNameHits(dir);
    assert.deepEqual(hits.map((h) => h.text).sort(), ["context", "debug", "goal", "loop", "review", "ship", "status"]);
    assert.ok(hits.every((h) => h.rule === "reserved-name"));
    const core = tmp();
    put(core, "blocks/plan.md", "---\nname: plan\ndescription: d\n---\nbody\n");
    put(core, "packs/p/presets/plan.md", "---\nname: plan\ndescription: d\n---\nbody\n");
    const planHits = reservedNameHits(core);
    assert.deepEqual(planHits.map((h) => h.file), ["packs/p/presets/plan.md"], "only the core block gets the pass");
    assert.deepEqual([...NAMESPACED_OK], ["plan"]);
    fs.rmSync(core, { recursive: true, force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the real tree lists its names (the new library items among them) and none is reserved", () => {
  const names = itemNames(FLOWS_DIR).map((n) => n.name);
  for (const n of ["bearings", "progress-check", "adopt-repo", "spend-guard"]) assert.ok(names.includes(n), `${n} is listed`);
  assert.deepEqual(names.filter((n) => RESERVED.includes(n) && !NAMESPACED_OK.includes(n)), []);
});
