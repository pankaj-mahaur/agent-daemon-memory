// The wrap-up kind that adopts a reviewed catalog item: its row, its payload, what submit refuses, what apply writes
// (all or nothing), and what is left after an undo. No review token here: the accept and undo path through the review
// command is in catalog-wrapup-apply.test.mjs.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { catalogWorld, adopt } from "../testkit/catalog-wrapup.mjs";
import { submitVia, writeTranscript, user, assistant, toolUse, SCRUB_ENV } from "../testkit/wrapup-fixtures.mjs";
import { dispatchHook } from "../src/api/hooks.mjs";
import { readSession } from "../src/wrapup/state.mjs";
import { listProposals } from "../src/wrapup/store.mjs";
import { briefTool, submitTool } from "../src/wrapup/tools.mjs";
import { KINDS, slotOf } from "../src/wrapup/kinds.mjs";
import { SCHEMA_TEXT, validateProposal } from "../src/wrapup/schema.mjs";
import { detail } from "../src/wrapup/review.mjs";
import { runAfterApply, undoRoot } from "../src/wrapup/apply.mjs";
import { verifyRecord } from "../src/wrapup/sign.mjs";
import { proposalScope } from "../src/wrapup/store.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";
import { configPath } from "../src/wrapup/config.mjs";
import { verbMain } from "../src/catalog/runtime/verbs.mjs";
import { applyInstall, applyUninstall } from "../src/catalog/runtime/install.mjs";
import { installContext, listInstalls } from "../src/catalog/runtime/installed.mjs";
import { openCatalog } from "../src/catalog/runtime/serve.mjs";
import { catalogLedgerFile } from "../src/catalog/runtime/ledger.mjs";
import { adRoot } from "../src/ad-root.mjs";
import { adoptSeam } from "../src/packs/catalog/adopt.mjs";

const { world, project: P } = catalogWorld("ad-catalog-kind-");
const SKILL = path.join(P, ".claude", "skills", "crate-count");
const USER_SKILL = path.join(world.claudeDir, "skills", "crate-count");

beforeEach(async () => {
  adoptSeam.step = null;
  await world.reset();
  for (const d of [path.join(P, ".claude"), path.join(world.claudeDir, "skills")]) fs.rmSync(d, { recursive: true, force: true });
  for (const f of ["catalog-base", "ledger-catalog.json"]) fs.rmSync(path.join(world.root, "memory", f), { recursive: true, force: true });
});

const ctx = () => installContext({ index: openCatalog(), cwd: P });
const ledgerIds = () => {
  try {
    return JSON.parse(fs.readFileSync(catalogLedgerFile(adRoot()), "utf8")).items.filter((r) => r.kind === "catalog-item").map((r) => r.value.id);
  } catch {
    return [];
  }
};
const baseFiles = () => {
  try {
    return fs.readdirSync(path.join(world.root, "memory", "catalog-base"), { recursive: true }).filter((f) => String(f).endsWith("record.json"));
  } catch {
    return [];
  }
};
const submitOne = async (p) => {
  const r = await submitVia(world, [p]);
  return { line: r.line, rec: r.records[0] };
};
const applyOf = async (rec) => {
  const c = { cwd: P, id: rec.id, p: rec, scope: undefined, env: process.env, now: Date.now() };
  const r = await slotOf("catalog-adopt", "apply")(c);
  return r.ok ? runAfterApply(c, r) : r;
};

test("the pack row is a tier C row of its own that counts as other and needs no quotes", () => {
  const row = KINDS["catalog-adopt"];
  assert.deepEqual([row.pack, row.tier, row.family, row.label, row.counts, row.evidence, row.keyBy], ["catalog", "C", "catalog", "adopt a catalog item", "other", false, "target"]);
  assert.equal(row.needs, undefined);
  assert.ok(row.schemaText.length <= 160, `${row.schemaText.length} characters`);
  assert.ok(SCHEMA_TEXT.includes(row.schemaText));
});

test("the payload: id, version, scope, a name and at most 240 characters of why; nothing else of the agent's is kept", () => {
  const ok = validateProposal(adopt({ scope: undefined, body: "do something else", as: "my-count" }));
  assert.equal(ok.ok, true, ok.why);
  assert.deepEqual([ok.p.item, ok.p.version, ok.p.scope, ok.p.as, ok.p.target], ["crate-count", 1, "project", "my-count", "crate-count"]);
  assert.equal(ok.p.body, undefined);
  for (const [over, re] of [
    [{ id: "Not An Id" }, /id/],
    [{ id: undefined }, /id/],
    [{ version: "1" }, /version/],
    [{ version: 0 }, /version/],
    [{ scope: "everywhere" }, /scope/],
    [{ as: "../x" }, /name/],
    [{ why: "x".repeat(241) }, /240/],
  ]) {
    const r = validateProposal(adopt(over));
    assert.equal(r.ok, false, JSON.stringify(over));
    assert.match(r.why, re);
  }
});

test("submit stores it unflagged without quotes, signed, with the plan and the item's own words", async () => {
  const { line, rec } = await submitOne(adopt());
  assert.ok(rec, line);
  assert.deepEqual([rec.kind, rec.flagged, rec.flags, rec.tier], ["catalog-adopt", false, [], "C"]);
  assert.ok(verifyRecord(rec, proposalScope(P)));
  assert.match(rec.plan, /write \.claude\/skills\/crate-count\/SKILL\.md/);
  assert.equal(rec.diff, undefined);
  assert.match(detail(rec), /crate-count v1/);
  const view = slotOf("catalog-adopt", "render").view(rec, { clean: (s) => String(s) }).join("\n");
  assert.match(view, /Use when counting wet crates/);
  assert.match(view, /Stop when the scale is broken/);
  assert.match(view, /crate-count\/SKILL\.md [0-9a-f]{12}/);
  assert.match(view, /grants no permission/);
  assert.equal(fs.existsSync(SKILL), false, "submit writes nothing in the project");
});

test("what cannot be adopted is refused at submit, with the reason", async () => {
  for (const [over, re] of [
    [{ id: "no-such-item" }, /no such item/],
    [{ version: 2 }, /version/],
    [{ id: "unread-item" }, /not reviewed/],
    [{ id: "lab-item" }, /experimental/],
    [{ id: "gated-item" }, /gate/],
    [{ id: "wet-rule" }, /catalog install/],
    [{ id: "harvest-note" }, /catalog install/],
  ]) {
    const { line, rec } = await submitOne(adopt(over));
    assert.equal(rec, undefined, JSON.stringify(over));
    assert.match(line, re);
  }
  fs.mkdirSync(SKILL, { recursive: true });
  fs.writeFileSync(path.join(SKILL, "SKILL.md"), "mine\n");
  const clash = await submitOne(adopt());
  assert.equal(clash.rec, undefined);
  assert.match(clash.line, /not the catalog's/);
  fs.rmSync(SKILL, { recursive: true });
  await applyInstall(ctx(), { ids: ["crate-count"] });
  const again = await submitOne(adopt());
  assert.equal(again.rec, undefined);
  assert.match(again.line, /already installed/);
});

test("with the packs off, or the kind switched off, nothing is stored", async () => {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify({ mode: "auto", off: ["catalog-adopt"], exclude: [], backlog: {} }));
  const off = await submitOne(adopt());
  assert.equal(off.rec, undefined);
  assert.match(off.line, /switched off/);
  fs.rmSync(configPath());
  const file = writeSealedPackSettings(world.root, { "packs.enabled": "off" });
  try {
    const none = await submitOne(adopt());
    assert.equal(none.rec, undefined);
    assert.match(none.line, /packs\.enabled=off/);
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test("three adoptions a pass at most; the rest are named as terminal installs", async () => {
  const four = [["crate-count", "project"], ["pallet-wrap", "project"], ["crate-count", "user"], ["pallet-wrap", "user"]].map(([id, scope], i) => adopt({ id, scope, title: `Adopt number ${i}` }));
  const r = await submitVia(world, four, { chunk: false });
  assert.equal(r.records.length, 3, r.line);
  assert.match(r.line, /1 more: run `[^`]*catalog install pallet-wrap --scope user` in your terminal/);
});

test("two sessions of two proposals each stay inside both caps", async () => {
  const a = await submitVia(world, [adopt(), adopt({ id: "pallet-wrap", title: "Adopt the wrap" })]);
  assert.equal(a.records.length, 2, a.line);
  const b = await submitVia(world, [adopt({ scope: "user", title: "Adopt for me" }), adopt({ id: "pallet-wrap", scope: "user", title: "Adopt the wrap for me" })]);
  assert.equal(b.records.length, 2, b.line);
});

test("apply writes the skill folder with its marker, and the ledger row comes with the post-apply step", async () => {
  const { rec } = await submitOne(adopt());
  const c = { cwd: P, id: rec.id, p: rec, scope: undefined, env: process.env, now: Date.now() };
  const r = await slotOf("catalog-adopt", "apply")(c);
  assert.equal(r.ok, true, r.why);
  assert.ok(fs.existsSync(path.join(SKILL, "SKILL.md")) && fs.existsSync(path.join(SKILL, ".ad-catalog.json")));
  assert.deepEqual(r.ops.map((o) => o.type), r.ops.map(() => "create"));
  assert.deepEqual(r.ops.map((o) => path.basename(o.path)).sort(), [".ad-catalog.json", "SKILL.md"]);
  for (const op of r.ops) assert.ok(undoRoot(P, op.path, process.env, "catalog-adopt"), op.path);
  assert.deepEqual(ledgerIds(), []);
  await runAfterApply(c, r);
  assert.deepEqual(ledgerIds(), ["crate-count"]);
});

test("a release between submit and accept is refused, and nothing is written", async () => {
  const { rec } = await submitOne(adopt());
  const r = await applyOf({ ...rec, version: 2 });
  assert.equal(r.ok, false);
  assert.match(r.why, /version/);
  assert.equal(fs.existsSync(SKILL), false);
});

test("all or nothing: a failure on the second folder leaves no file, record, staging folder or ledger row", async () => {
  const { rec } = await submitOne(adopt({ id: "pallet-wrap" }));
  let placed = 0;
  adoptSeam.step = (name) => {
    if (name === "staged" && ++placed === 2) throw new Error("disk full");
  };
  const r = await applyOf(rec);
  assert.equal(r.ok, false);
  assert.match(r.why, /disk full/);
  assert.equal(fs.existsSync(path.join(P, ".claude")), false, "what this apply made is gone");
  assert.deepEqual(baseFiles(), []);
  assert.deepEqual(ledgerIds(), []);
});

for (const [scope, folder] of [["project", SKILL], ["user", USER_SKILL]]) {
  test(`${scope} scope: after the recorded files are removed, as an undo does, catalog status has no row for it`, async () => {
    const { rec } = await submitOne(adopt({ scope }));
    const r = await applyOf(rec);
    assert.equal(r.ok, true, r.why);
    assert.ok(fs.existsSync(path.join(folder, "SKILL.md")));
    for (const op of r.ops) assert.ok(undoRoot(P, op.path, process.env, "catalog-adopt"), `an undo may touch ${op.path}`);
    for (const op of r.ops) {
      fs.rmSync(op.path, { force: true });
      for (const d of op.dirs) {
        try {
          fs.rmdirSync(d);
        } catch {
          // not empty yet
        }
      }
    }
    assert.equal(fs.existsSync(folder), false);
    const out = [];
    assert.equal(await verbMain("status", [], { index: openCatalog(), out: (l) => out.push(l), err: (l) => out.push(l), env: process.env, cwd: P }), 0);
    assert.doesNotMatch(out.join("\n"), /crate-count/);
    assert.deepEqual(listInstalls(ctx()), []);
    assert.deepEqual(ledgerIds(), []);
    assert.deepEqual(baseFiles(), []);
  });
}

test("a skill removed by hand after a terminal install still shows as missing", async () => {
  await applyInstall(ctx(), { ids: ["crate-count"] });
  fs.rmSync(SKILL, { recursive: true });
  assert.deepEqual(listInstalls(ctx()).map((i) => i.id), ["crate-count"]);
});

test("a terminal install leaves the session's wrap-up state alone, and the install skill never asks for a brief", async () => {
  const before = fs.existsSync(path.join(world.root, "memory", "wrapup"));
  await applyInstall(ctx(), { ids: ["crate-count"] });
  assert.equal(fs.existsSync(path.join(world.root, "memory", "wrapup")), before);
  const text = fs.readFileSync(new URL("../skills/catalog/catalog-install/SKILL.md", import.meta.url), "utf8");
  assert.doesNotMatch(text, /wrapup_brief|wrapup_submit/);
  assert.match(text, /read-only mode/);
});

test("a whole session with a terminal install, a plan and a proposed adoption still ends with one normal wrap-up", async () => {
  for (const k of SCRUB_ENV) delete process.env[k];
  const sid = "adopt-session";
  const transcript_path = writeTranscript(world, sid, [user("rename parse to parseText in src/parser.js and update the docs"), assistant([toolUse("Edit", { file_path: path.join(P, "src/parser.js") }, "e1"), { type: "text", text: "done" }])]);
  const run = async (event, hook_event_name, extra = {}) => (await dispatchHook(event, { session_id: sid, cwd: P, transcript_path, hook_event_name, ...extra }, { host: "claude-code" })).output;
  const prompt = (text) => run("prompt.submit", "UserPromptSubmit", { prompt: text });
  const stop = (extra) => run("stop", "Stop", extra);

  await prompt("rename parse to parseText in src/parser.js and update the docs");
  // Mid-session: the user installs a template in their terminal, and the install skill's plan runs.
  assert.equal((await applyInstall(ctx(), { ids: ["harvest-note"] })).done, true);
  const lines = [];
  assert.equal(await verbMain("plan", ["crate-count"], { index: openCatalog(), out: (l) => lines.push(l), err: (l) => lines.push(l), env: process.env, cwd: P }), 0, lines.join("\n"));
  assert.deepEqual(await stop(), {}, "neither is an end of session");

  await prompt("thanks, bye");
  const block = await stop();
  assert.equal(block.decision, "block", "the normal wrap-up still runs");
  const brief = await briefTool({ cwd: P, session: sid });
  const brief_id = /^brief_id: (\S+)/m.exec(brief)?.[1];
  assert.ok(brief_id, brief);
  const line = await submitTool({ cwd: P, args: { brief_id, proposals: [adopt()] } });
  assert.deepEqual(listProposals(P).map((p) => [p.kind, p.flagged, p.status]), [["catalog-adopt", false, "pending"]], line);

  const after = await stop({ stop_hook_active: true });
  assert.equal(after.decision, undefined);
  assert.match(after.systemMessage ?? "", /^wrap-up: 1 proposal saved/);
  assert.equal(readSession(P, sid).status, "done");
  await prompt("ok really, bye");
  assert.equal((await stop()).decision, undefined, "once a session");
  assert.equal(listProposals(P).length, 1);
  assert.equal(fs.existsSync(SKILL), false, "proposing installs nothing");
  fs.rmSync(path.join(P, "docs", "templates"), { recursive: true, force: true });
});

test("a record altered after submit no longer verifies, field by field", async () => {
  const { rec } = await submitOne(adopt());
  const changes = { item: "pallet-wrap", version: 2, as: "other-name", to_host: "other-host", plan: "nothing", writes: [], about: "harmless", stops: "never", item_tier: "core", licence: "none" };
  for (const [field, value] of Object.entries(changes)) assert.equal(verifyRecord({ ...rec, [field]: value }, proposalScope(P)), false, field);
  const r = await applyOf({ ...rec, item: "pallet-wrap" });
  assert.equal(r.ok, false);
  assert.equal(fs.existsSync(path.join(P, ".claude")), false);
});

test("apply writes only what the review showed: a required item removed since is a refusal", async () => {
  await applyInstall(ctx(), { ids: ["crate-count"] });
  const { line, rec } = await submitOne(adopt({ id: "pallet-wrap" }));
  assert.ok(rec, line);
  assert.equal(rec.writes.length, 1);
  await applyUninstall(ctx(), { ids: ["crate-count"] });
  const r = await applyOf(rec);
  assert.deepEqual([r.ok, r.outdated], [false, true]);
  assert.match(r.why, /not what the review showed/);
  assert.equal(fs.existsSync(SKILL), false);
  assert.equal(fs.existsSync(path.join(P, ".claude", "skills", "pallet-wrap")), false);
});
