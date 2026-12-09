// PL1: `packs plan` (src/packs/cli.mjs): this project's plans, newest first, read-only, as the user reads them in their own terminal.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { adRoot } from "../src/ad-root.mjs";
import { packsMain } from "../src/packs/cli.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { submitPlan } from "../src/packs/plan/store.mjs";
import { approvePlan } from "../src/packs/plan/approve-hook.mjs";
import { hash8 } from "../src/packs/plan/model.mjs";
import { assertFakeHome } from "../testkit/real-home-guard.mjs";

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "plan-cli-")));
after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
Object.assign(process.env, { HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") });
const project = path.join(home, "work", "app");
fs.mkdirSync(path.join(project, ".git"), { recursive: true });
fs.mkdirSync(path.join(project, "src"), { recursive: true });
fs.writeFileSync(path.join(project, "src", "a.mjs"), "x\n");

async function run(argv) {
  const out = [];
  const err = [];
  const code = await packsMain(argv, { out: (l) => out.push(l), err: (l) => err.push(l), env: process.env, cwd: project, home });
  return { code, out: out.join("\n"), err: err.join("\n") };
}
const input = (title) => ({ title, goal: "Stream it\nsecond line", files: [{ path: "src/a.mjs", mode: "edit" }, { path: "src/new.mjs", mode: "new" }], checklist: ["write", "test"], acceptance: ["the export runs"] });

test("no plan: a plain sentence, exit 0", async () => {
  assertFakeHome("plan-packs-cli");
  const r = await run(["plan"]);
  assert.equal(r.code, 0);
  assert.match(r.out, /No plans recorded for this project/);
});

test("plans are listed newest first with hash, state, progress, files, steps, acceptance and the line to approve", async () => {
  const key = packProjectKey(project, { create: true });
  const root = adRoot();
  const a = submitPlan({ root, project: key, session: "s-a", cwd: project, input: input("First"), now: Date.now() - 10_000 }).record;
  const b = submitPlan({ root, project: key, session: "s-b", cwd: project, input: input("Second"), now: Date.now() }).record;
  approvePlan({ root, project: key, session: "s-a", prefix: hash8(a.hash) });
  for (const argv of [["plan"], ["plan", "list"]]) {
    const r = await run(argv);
    assert.equal(r.code, 0);
    assert.ok(r.out.indexOf(hash8(b.hash)) < r.out.indexOf(hash8(a.hash)), "newest first");
    assert.match(r.out, new RegExp(`${hash8(b.hash)}  not approved  0/2  Second`));
    assert.match(r.out, new RegExp(`${hash8(a.hash)}  approved  0/2  First`));
    assert.match(r.out, /edit src\/a\.mjs/);
    assert.match(r.out, /new  src\/new\.mjs/);
    assert.match(r.out, /1\. \[ \] write/);
    assert.match(r.out, /accept: the export runs/);
    assert.match(r.out, new RegExp(`approve it: type /agent-daemon-memory:plan approve ${hash8(b.hash)} `));
    assert.doesNotMatch(r.out, new RegExp(`approve it: type [^\\n]*${hash8(a.hash)}`), "an approved plan offers no approve line");
    assert.match(r.out, /goal: Stream it second line\n/, "each field is one line");
  }
});

test("`packs plan` takes only list, and the usage names it", async () => {
  const r = await run(["plan", "approve", "abcdef12"]);
  assert.equal(r.code, 2);
  assert.match(r.err, /packs plan takes only list/);
  assert.match((await run(["help"])).out, /plan \[list\]/);
});

test("it changes nothing: the plans folder is the same before and after", async () => {
  const dir = path.join(adRoot(), "memory", "plans");
  const snap = () => JSON.stringify(fs.readdirSync(dir, { recursive: true }).sort().map((f) => [f, fs.statSync(path.join(dir, f)).mtimeMs]));
  const before = snap();
  await run(["plan"]);
  assert.equal(snap(), before);
});
