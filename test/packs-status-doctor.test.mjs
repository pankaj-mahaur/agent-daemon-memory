// packs-2 P0.3: doctor's packs rows (src/memory-install/doctor-packs.mjs): the switches, the data's integrity, and whether the
// session-start pack lines can show: an older `ad session-start` entry owns session start, or Codex's hooks are not trusted yet.

import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { packsChecks } from "../src/memory-install/doctor-packs.mjs";
import { PRODUCT } from "../src/product.mjs";
import { writeRecord } from "../src/packs/store.mjs";
import { CANNOT_SHOW_OLDER_AD, CODEX_LIMITS } from "../src/packs/group-state.mjs";
import { closeDb } from "../src/memory/episodic.mjs";
import { applyEnv, buildTemplate, newRoot, writeAdEntries } from "../testkit/dispatch-golden.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";

const base = newRoot();
const home = path.join(base, "home");
const project = path.join(home, "work", "app");
before(async () => {
  await buildTemplate(base);
});
after(() => {
  closeDb();
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function setup(state) {
  closeDb();
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  fs.cpSync(path.join(base, "stash"), home, { recursive: true });
  writeAdEntries(home, state);
  applyEnv(home, state);
  const root = path.join(home, ".agent-daemon");
  return { root, home, env: process.env };
}
const rowOf = (rows, code, host) => rows.find((r) => r.code === code && (host === undefined || r.host === host));
const LEGACY = { plugin: false, ad: "legacy", launched: true, host: "claude" };
const NONE = { plugin: false, ad: "none", launched: false, host: "claude" };

test("doctor packs rows: switches, integrity and lines on a plain install", async () => {
  const ctx = setup(NONE);
  const rows = await packsChecks(ctx, { cwd: project });
  assert.match(rowOf(rows, "packs.switches").note, /packs on; every switch at its default/);
  assert.equal(rowOf(rows, "packs.integrity").ok, true);
  assert.equal(rowOf(rows, "packs.settings"), undefined);
  assert.ok(rowOf(rows, "packs.lines"));
  assert.equal(rowOf(rows, "packs.codex"), undefined, "no Codex rows without Codex");
});

test("doctor: switches not at the default are named; packs off is said plainly", async () => {
  const ctx = setup(NONE);
  writeSealedPackSettings(ctx.root, { "packs.enabled": "off", "evolve.log": "off", "evolve.research": "web" });
  const rows = await packsChecks(ctx, { cwd: project });
  assert.match(rowOf(rows, "packs.switches").note, /packs OFF/);
  assert.match(rowOf(rows, "packs.switches").note, /evolve\.log=off, evolve\.research=web/);
  assert.equal(rowOf(rows, "packs.lines"), undefined, "off: nothing to show, nothing to report");
});

test("doctor: a swapped key is 'integrity failed, key changed'; an unsealed loosening file is reported", async () => {
  const ctx = setup(NONE);
  writeRecord(ctx.root, "handoffs", "proj-1", "h-1", { format: 1, id: "h-1" });
  fs.writeFileSync(path.join(ctx.root, "memory", "pack-agent.key"), Buffer.alloc(32, 9), { mode: 0o600 });
  fs.writeFileSync(path.join(ctx.root, "memory", "pack-settings.json"), JSON.stringify({ "evolve.log": "snippets" }));
  const rows = await packsChecks(ctx, { cwd: project });
  const i = rowOf(rows, "packs.integrity");
  assert.equal(i.ok, false);
  assert.equal(i.advice, true);
  assert.match(i.note, /integrity failed, key changed/);
  assert.match(rowOf(rows, "packs.settings").note, /not sealed.*loosening values are ignored/);
});

test("doctor: an older `ad session-start` entry owns session start: the pack lines cannot show, and it says so", async () => {
  const ctx = setup(LEGACY);
  const rows = await packsChecks(ctx, { cwd: project });
  const lines = rowOf(rows, "packs.lines");
  assert.equal(lines.ok, false);
  assert.equal(lines.advice, true, "advice: it never fails the doctor's exit code");
  assert.equal(lines.host, "claude-code");
  assert.ok(lines.note.includes(CANNOT_SHOW_OLDER_AD));
});

test("doctor: Codex's hooks not trusted yet: the pack lines cannot show there; trusted, they can; the limits are listed", async () => {
  const ctx = setup(NONE);
  const pending = [{ state: "pending", item: { locator: { event: "SessionStart" } } }, { state: "trusted", item: { locator: { event: "Stop" } } }];
  const rows = await packsChecks(ctx, { cwd: project, codexTrust: pending });
  const c = rowOf(rows, "packs.codex");
  assert.equal(c.ok, false);
  assert.equal(c.advice, true);
  assert.equal(c.host, "codex");
  assert.match(c.note, /cannot show on Codex yet.*\/hooks/);
  assert.equal(rowOf(rows, "packs.codex.limits").note, CODEX_LIMITS.join(" "));
  const trusted = await packsChecks(ctx, { cwd: project, codexTrust: [{ state: "trusted", item: { locator: { event: "SessionStart" } } }] });
  assert.equal(rowOf(trusted, "packs.codex").ok, true);
  // a modified or disabled SessionStart hook is not trusted either; an untrusted Stop hook does not matter for the lines
  for (const state of ["modified", "unknown", "disabled"]) assert.equal(rowOf(await packsChecks(ctx, { cwd: project, codexTrust: [{ state, item: { locator: { event: "SessionStart" } } }] }), "packs.codex").ok, false, state);
  assert.equal(rowOf(await packsChecks(ctx, { cwd: project, codexTrust: [{ state: "pending", item: { locator: { event: "Stop" } } }] }), "packs.codex").ok, true);
});

test("doctor: a legacy `ad session-start` entry in Codex's hooks file cannot show there either", async () => {
  const ctx = setup({ plugin: false, ad: "legacy", launched: true, host: "codex" });
  const rows = await packsChecks(ctx, { cwd: project, codexSet: true });
  assert.equal(rowOf(rows, "packs.codex").ok, false);
  assert.ok(rowOf(rows, "packs.codex").note.includes(CANNOT_SHOW_OLDER_AD));
});

test("doctor: the project setup block's state is one information row", async () => {
  const { projectSetupMain } = await import("../src/packs/project-setup.mjs");
  const ctx = setup(NONE);
  assert.equal(rowOf(await packsChecks(ctx, { cwd: project }), "project.block"), undefined, "no row when neither host has the product");
  fs.writeFileSync(path.join(home, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { [`${PRODUCT.plugin}@${PRODUCT.marketplace}`]: true } }));
  fs.mkdirSync(path.join(project, ".git"), { recursive: true });
  const row = async () => rowOf(await packsChecks(ctx, { cwd: project }), "project.block");
  assert.match((await row()).note, /not set up in this project: tell your agent/);
  const opts = { out: () => {}, err: () => {}, env: ctx.env, cwd: project, home: ctx.home };
  const lines = [];
  await projectSetupMain("project-setup", [], { ...opts, out: (l) => lines.push(l) });
  await projectSetupMain("project-apply", ["--expect", /--expect ([0-9a-f]+)/.exec(lines.join("\n"))[1]], opts);
  assert.match((await row()).note, /up to date in CLAUDE\.md/);
  const file = path.join(project, "CLAUDE.md");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("project fact", "thing"));
  const edited = await row();
  assert.equal(edited.ok, true, "never a failure");
  assert.match(edited.note, /edited by hand/);
});
