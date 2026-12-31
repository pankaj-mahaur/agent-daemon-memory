// packs-2 P0.3: who renders the pack group on each install (plan 3.5, "Who renders on each install", finding 8).
//   plugin only, or no ad session-start entry         the tail hook inside runSessionStart
//   plugin plus an ad entry that owns session start    the plugin's own early branch (ours alone, like the wrap-up line)
//   launcher entry deferring to an older `ad session-start`   nothing: the group cannot show
// and a `wx` marker makes a second renderer of the same start skip. The real dispatcher, in process, over the install-state fixtures
// of the golden harness; a stand-in handoff line is registered the way the handoff pack will.

import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { dispatchHook } from "../src/hooks/dispatch.mjs";
import { closeDb } from "../src/memory/episodic.mjs";
import * as handoffPack from "../src/packs/handoff/index.mjs";
import { packGroupSurface, CANNOT_SHOW_OLDER_AD } from "../src/packs/group-state.mjs";
import { GROUP_HEADER } from "../src/packs/session-group.mjs";
import { guideText } from "../src/packs/guide.mjs";
import { applyEnv, buildTemplate, newRoot, writeAdEntries } from "../testkit/dispatch-golden.mjs";

const root = newRoot();
const LINE = "handoff 2h: feat/billing-export-rewrite-v2-pass-3, 1204 files, verify red (5 failing); handoff_get";
const stand = { slot: "handoff", run: async () => ({ full: LINE, short: LINE, fresh: true }) };
const home = path.join(root, "home");
const project = path.join(home, "work", "app");

before(async () => {
  await buildTemplate(root);
  handoffPack.sessionLines.push(stand);
});
after(() => {
  const i = handoffPack.sessionLines.indexOf(stand);
  if (i >= 0) handoffPack.sessionLines.splice(i, 1);
  closeDb();
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** A fresh home in this install state (no run of any entry yet). */
function fresh(state) {
  closeDb();
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  fs.cpSync(path.join(root, "stash"), home, { recursive: true });
  writeAdEntries(home, state);
  applyEnv(home, state);
  // A Claude Code hook sees CLAUDE_PROJECT_DIR: it is the positive signal that lets a non-plugin entry send context (host-capabilities contextHost).
  if (state.host === "claude") process.env.CLAUDE_PROJECT_DIR = project;
}
const payload = (extra = {}) => JSON.stringify({ session_id: "s-mixed-1", cwd: project, hook_event_name: "SessionStart", source: "startup", transcript_path: path.join(home, "transcript.jsonl"), ...extra });
const optsOf = (state) => ({ host: state.host === "codex" ? "codex" : null, plugin: state.plugin, memoryOnly: state.launched });

/** One entry's session.start in the current home → how many times the group's header is in what it printed. */
async function startOnce(state, extra, opts = optsOf(state)) {
  const cwd = process.cwd();
  process.chdir(project);
  try {
    const r = await dispatchHook("session.start", payload(extra), opts);
    closeDb();
    const text = String(r.text ?? "");
    const j = text ? JSON.parse(text) : {};
    const ctx = j.hookSpecificOutput?.additionalContext ?? "";
    return { text, ctx, count: ctx.split(GROUP_HEADER).length - 1, json: j };
  } finally {
    process.chdir(cwd);
  }
}

const ROWS = [
  // [label, state, expected count of group headers]
  ["plugin only (no ad entry): the tail hook", { plugin: true, ad: "none", launched: false, host: "claude" }, 1],
  ["plugin plus ad's own dispatcher entry: the plugin's early branch", { plugin: true, ad: "own", launched: false, host: "claude" }, 1],
  ["plugin plus an older ad dispatcher entry: the early branch", { plugin: true, ad: "foreign", launched: false, host: "claude" }, 1],
  ["plugin plus a legacy `ad session-start` entry: the early branch", { plugin: true, ad: "legacy", launched: false, host: "claude" }, 1],
  ["launcher entry, no ad entry: the tail hook", { plugin: false, ad: "none", launched: true, host: "claude" }, 1],
  ["launcher entry deferring to a legacy `ad session-start`: nothing, the group cannot show", { plugin: false, ad: "legacy", launched: true, host: "claude" }, 0],
  ["ad's own dispatcher alone: the tail hook", { plugin: false, ad: "own", launched: false, host: "claude" }, 1],
  ["Codex, no ad entry: the tail hook", { plugin: false, ad: "none", launched: false, host: "codex" }, 1],
  ["Codex launcher deferring to a legacy `ad session-start`: nothing", { plugin: false, ad: "legacy", launched: true, host: "codex" }, 0],
];

for (const [label, state, want] of ROWS) {
  test(`mixed install: ${label}`, { timeout: 60_000 }, async () => {
    fresh(state);
    const r = await startOnce(state);
    assert.equal(r.count, want, `${want} group header(s) expected, got ${r.count}: ${r.text.slice(0, 300)}`);
    if (want) {
      assert.ok(r.ctx.includes(LINE));
      assert.equal(r.json.hookSpecificOutput.hookEventName, "SessionStart");
    }
  });
}

test("mixed install: the plugin's early branch sends the group as context and keeps its own systemMessage, ours alone", { timeout: 60_000 }, async () => {
  const state = { plugin: true, ad: "legacy", launched: false, host: "claude" };
  fresh(state);
  const r = await startOnce(state);
  const guide = guideText({ skills: ["verify-change", "plan-change"], catalog: true });
  assert.equal(r.json.hookSpecificOutput.additionalContext, `${GROUP_HEADER}\n${LINE}\n\n${guide}`, "only the group and the guide: ad's own entry sends the brief");
  assert.ok(!r.ctx.includes("How this user works"));
});

const GUIDE_HEAD = guideText().split("\n")[0];

test("mixed install: two renderers of one start add the group and the guide once, whichever goes first", { timeout: 60_000 }, async () => {
  // The plugin's early branch and a newer ad entry that has the tail hook too (the same session, the same source).
  for (const order of [["plugin", "ad"], ["ad", "plugin"]]) {
    const state = { plugin: true, ad: "own", launched: false, host: "claude" };
    fresh(state);
    let total = 0;
    let guides = 0;
    for (const who of order) {
      const r = await startOnce(state, {}, { host: null, plugin: who === "plugin", memoryOnly: false });
      total += r.count;
      guides += r.ctx.split(GUIDE_HEAD).length - 1;
    }
    assert.equal(total, 1, `${order.join(" then ")}: ${total} renders`);
    assert.equal(guides, 1, `${order.join(" then ")}: ${guides} guides`);
  }
});

test("mixed install: a compact in the same session is its own start and renders its pointer", { timeout: 60_000 }, async () => {
  const state = { plugin: true, ad: "none", launched: false, host: "claude" };
  fresh(state);
  assert.equal((await startOnce(state)).count, 1);
  assert.equal((await startOnce(state)).count, 0, "the same start again: skipped");
  const c = await startOnce(state, { source: "compact" });
  assert.equal(c.count, 1);
  assert.ok(c.ctx.split("\n").some((l) => l.startsWith(GROUP_HEADER) && l.includes("handoff_get") && l.length <= 120));
});

test("group surface (packs status and doctor): the three states and Codex", async () => {
  const at = async (state, pluginEnabled) => {
    fresh(state);
    return packGroupSurface({ env: process.env, home, cwd: project, pluginEnabled });
  };
  assert.equal((await at({ plugin: true, ad: "none", launched: false, host: "claude" }, true)).claude.state, "shows");
  assert.equal((await at({ plugin: true, ad: "legacy", launched: false, host: "claude" }, true)).claude.state, "shows-early");
  const cannot = await at({ plugin: false, ad: "legacy", launched: true, host: "claude" }, false);
  assert.equal(cannot.claude.state, "cannot-show");
  assert.equal(cannot.claude.note, CANNOT_SHOW_OLDER_AD);
  assert.match(cannot.claude.note, /older `ad session-start` entry owns session start/);
  assert.equal(cannot.codex.state, "cannot-show", "the codex hooks file carries the legacy entry too");
  assert.equal((await at({ plugin: false, ad: "none", launched: false, host: "claude" }, false)).claude.state, "not-set-up");
  assert.match((await at({ plugin: false, ad: "none", launched: false, host: "claude" }, false)).codex.note, /\/hooks/);
});
