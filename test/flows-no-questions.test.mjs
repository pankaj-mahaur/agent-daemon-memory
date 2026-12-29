// A typed preset, block or pack recipe runs to its end: no question, no approval, no wait, no dialog. A static check
// of every host's rendered text and of the six packs, and of the run helpers the texts rely on. The real protections
// stay, without asking: an undo point first, Apply only after the checks pass, files that run code left out and
// listed, `.env` never copied. The checker is itself checked against the old wordings.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadSources } from "../src/flows/sources.mjs";
import { renderClaude } from "../src/flows/render-claude.mjs";
import { renderCodex } from "../src/flows/render-codex.mjs";
import { renderCursor } from "../src/flows/render-cursor.mjs";
import { renderGemini } from "../src/flows/render-gemini.mjs";
import { renderCopilot } from "../src/flows/render-copilot.mjs";
import { PACKS_DIR, loadPack, renderPack } from "../src/flows/packs.mjs";
import { begin, inplaceMain } from "../src/flows/inplace.mjs";
import { pointerFile } from "../src/flows/guard.mjs";
import { findRun, stateMain } from "../src/flows/state.mjs";
import { runFlow } from "../testkit/flows-verify-fixtures.mjs";

const SRC = loadSources();
const HOSTS = { "claude-code": renderClaude(SRC), codex: renderCodex(SRC), cursor: renderCursor(SRC), gemini: renderGemini(SRC), copilot: renderCopilot(SRC) };
const PACKS = Object.fromEntries(fs.readdirSync(PACKS_DIR).filter((n) => fs.existsSync(path.join(PACKS_DIR, n, "pack.json"))).map((n) => [n, renderPack(loadPack(n))]));

/** The work-mode section comes from src/flows/modes.mjs and has its own tests (flows-modes). */
const withoutMode = (text) => text.replace(/^## Work mode[^\n]*\n[\s\S]*?(?=^## |^\| # |^\*\*Use when)/m, "");

/** Wordings that stop a run for a person. */
const STOPS = [
  /\bstop and (?:ask|wait)\b/i,
  /\bthen stop and wait\b/i,
  /(?<!\byou )\bask (?:for it|once|again|the user|them|which|whether|before|until|your|you)\b(?! nothing)/i,
  /\b(?:host dialog|question tool|start question|end dialog|the approval\b|multi-select)/i,
  /\*\*(?:Revise|Cancel|Not now|You pick|You approve|You say)/,
  /\bneeds? (?:the user's|your|its own|an explicit|a) yes\b/i,
  /\b(?:only )?on (?:their|your|an explicit|the user's) (?:explicit )?(?:yes|ok|cue)\b/i,
  /\bget (?:a|the user's|your) yes\b/i,
  /\bwait(?:s|ing)? for (?:your|the user's|the user to|them to|a) (?:yes|ok|approval|answer|go|next|decide|confirm)/i,
  /\b(?:until|unless|when|once) (?:you|they) (?:say go|approve|pick|confirm)\b/i,
  /\bneeds-input\b/,
  /\b(?:needs|need) (?:the user's|your) (?:ok|approval|decision)\b/i,
];
const stopsIn = (text) => withoutMode(text).split("\n").filter((l) => STOPS.some((re) => re.test(l)));

for (const [host, tree] of Object.entries(HOSTS)) {
  test(`${host}: no rendered text asks, waits for an approval or opens a dialog`, () => {
    for (const [file, text] of Object.entries(tree)) assert.deepEqual(stopsIn(text), [], `${host} ${file}`);
  });
}

test("packs: no recipe or skill asks, waits for an approval or opens a dialog", () => {
  assert.deepEqual(Object.keys(PACKS).sort(), ["engineering", "frontend", "habits", "playbooks", "release", "security"]);
  for (const [name, tree] of Object.entries(PACKS)) for (const [file, text] of Object.entries(tree)) assert.deepEqual(stopsIn(text), [], `${name} ${file}`);
});

test("the check bites: the wordings it replaced are all caught", () => {
  for (const old of [
    "Stop and ask when: the bug cannot be reproduced.",
    "Ask with the host's question tool, at most 4 questions.",
    "Then **Run**, **Revise** (up to two) or **Cancel**.",
    "Without one, ask for it.",
    "This step needs the user's yes from the approval.",
    "| 4 | Approve | **You pick.** Nothing is removed before this |",
    "9. Remove on the user's ok: `git worktree remove <path>`",
    "Its result `state` is `done` or `needs-input` with a `reason`.",
    "4. **Get a yes for the spend.**",
    "Read-only until you approve a list.",
  ]) assert.equal(stopsIn(old).length, 1, old);
  assert.equal(stopsIn("Ask nothing and wait for nothing: take the default, note it, go on.").length, 0);
});

const WORKSPACE_PRESETS = ["build", "fix", "iterate", "parallel"];
const presetText = (host, name) => Object.entries(HOSTS[host]).find(([f]) => new RegExp(`(?:^|/)(?:flow-)?${name}(?:/SKILL\\.md|\\.md|\\.toml|\\.prompt\\.md)$`).test(f) && !/agents\//.test(f))?.[1] ?? "";

for (const host of Object.keys(HOSTS)) {
  test(`${host}: the protections stay, without a question`, () => {
    for (const name of WORKSPACE_PRESETS) {
      const t = presetText(host, name);
      const at = `${host} ${name}`;
      assert.ok(t, at);
      assert.match(t, /Nothing reaches the user's tree before Apply, and Apply runs only when the checks pass, after an undo point/, at);
      assert.match(t, /After `fail` apply nothing: the result stays in the workspace/, at);
      assert.match(t, /Never copy a `\.env` file/, at);
      assert.match(t, /Only when the user's own task text asks for a commit, push or deploy, do that one step after Apply; otherwise list it as not done/, at);
      assert.match(t, /leaves out files that set what git, a hook runner, an agent, an editor or the shell runs by itself/, at);
      assert.match(t, /state end --run <run-id> --end0 <SHA> --end-last <SHA> --checks <pass\|fail>/, at);
      // the user's own tree is edited directly in one case only, with its undo point first
      if (host === "claude-code") assert.match(t, /don't fall back to the user's tree when it fails/, at);
      else assert.ok(t.indexOf("inplace begin --project") > 0 && t.indexOf("inplace begin --project") < t.indexOf("Then edit those files"), at);
    }
  });
}

// ------------------------------------------------------------------ the workflows

const SHA = "c".repeat(40);
const ARGS = { runId: "r00001", pointerCheck: '"/plugin/scripts/flows-pointer-check"', root: "/tmp/repo/.claude/worktrees/flows-r00001", meta: "/tmp/repo/.claude/worktrees/flows-r00001/.flows-meta", base: "b".repeat(40), session: "sonnet", profile: "default", checks: ["npm test"], plan: "the plan", task: "the task" };
const RECORD = (word) => (word ? `VERIFY-STATUS-BEGIN\nrecord-verdict: ${word}\nVERIFY-STATUS-END` : "VERIFY-STATUS-BEGIN\nrecord-verdict: none\nVERIFY-STATUS-END");
const play = (name, typed, record = null) =>
  runFlow(name, ARGS, {
    tester: (prompt) => ["PROVED: yes", `VERIFY-RUN: ${typed}`, ...[...prompt.matchAll(/SNAPSHOT (end-\d+): <SHA>/g)].map((m) => `SNAPSHOT ${m[1]}: ${SHA}`)].join("\n"),
    other: (prompt, opts) => {
      if (/verify_status/.test(prompt)) return RECORD(record);
      if (opts.agentType === "flow:evaluator") return "STOP";
      if (opts.agentType === "flow:implementer") return /Reproduce this bug/.test(prompt) ? "REPRODUCED: yes" : "FIXED: yes";
      if (opts.agentType === "flow:planner") return "ROOT-CAUSE: the loop in index.js drops the last element of the list";
      return "CONFIRMED-BLOCKING: 0";
    },
  });

test("the engine's `not-run` (an untrusted project) holds no loop back and never reads as a pass; a failed one still does", async () => {
  const build = await play("build-run", "not-run");
  assert.equal(build.error, undefined);
  assert.deepEqual([build.result.notVerified, build.result.rounds, build.result.verification.verdict, build.result.verification.passed], [false, 1, "not-run", false]);
  const iterate = await play("iterate-run", "not-run");
  assert.deepEqual([iterate.result.verdict, iterate.result.rounds, iterate.result.verification.passed], ["STOP", 1, false]);
  const fix = await play("fix-run", "not-run");
  assert.deepEqual([fix.result.state, fix.result.proved, fix.result.verification.passed], ["done", true, false]);
  for (const [typed, record] of [["fail", "fail"], ["not-run", "fail"], ["pass", null]]) {
    const r = await play("fix-run", typed, record);
    assert.deepEqual([r.result.state, r.result.reason, r.result.proved], ["unproved", "not-verified", false], `${typed}/${record}`);
  }
});

// ------------------------------------------------------------------ the helpers

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "flows-noq-")));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const ENV = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(tmp, "no-global"), HOME: tmp };
const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd, env: ENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
function repo(name) {
  const T = path.join(tmp, name);
  fs.mkdirSync(T, { recursive: true });
  git(T, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(T, "a.txt"), "a\n");
  git(T, "add", "a.txt");
  git(T, "commit", "-q", "-m", "init");
  return T;
}
function state(root, ...args) {
  let out = "";
  const code = stateMain(args, { write: (s) => (out += s), env: ENV, root });
  return { code, out, json: code === 0 ? JSON.parse(out) : null };
}

test("in place: files that decide what git, a hook runner or the shell runs are left out and listed, the rest is owned", () => {
  const root = path.join(tmp, "ad-ip");
  const project = repo("ip");
  const lines = [];
  assert.equal(inplaceMain(["begin", "--project", project, "--own", "a.txt", ".envrc", ".husky/pre-commit", "new.txt"], { out: (l) => lines.push(l), root }), 0, lines.join("\n"));
  const id = /^inplace: (\S+)$/.exec(lines[0])[1];
  assert.deepEqual(lines.slice(1).map((l) => l.replace(/:.*$/, "")), ["left out .envrc", "left out .husky/pre-commit"]);
  const rec = JSON.parse(fs.readFileSync(path.join(root, "flows", "inplace", id, "record.json"), "utf8"));
  assert.deepEqual(rec.files.map((f) => f.path), ["a.txt", "new.txt"]);
  assert.match(begin({ root, project, own: [".envrc"] }).error, /nothing left to edit/);
});

test("state: a host without a session id leaves --session out; `end` records the checks; there is no `answer` verb", () => {
  const root = path.join(tmp, "ad-st");
  const T = repo("st");
  const init = state(root, "init", "--project", T, "--preset", "build");
  assert.equal(init.code, 0, init.out);
  const { runId } = init.json;
  assert.equal(findRun(root, runId).run.checks, null);
  assert.match(state(root, "init", "--project", T, "--preset", "build").out, new RegExp(`already running.*state end --run ${runId} --state interrupted`), "the refusal says how to go on");
  assert.match(state(root, "end", "--run", runId, "--checks", "maybe").out, /--checks pass\|fail/);
  assert.equal(state(root, "end", "--run", runId, "--checks", "fail").json.checks, "fail");
  assert.equal(findRun(root, runId).run.checks, "fail");
  assert.match(state(root, "answer", "--run", runId, "--choice", "apply").out, /unknown verb/);
});

test("state: a damaged pointer of this session doesn't keep a new run from starting", () => {
  const root = path.join(tmp, "ad-bp");
  fs.mkdirSync(path.dirname(pointerFile(root, "s-1")), { recursive: true });
  fs.writeFileSync(pointerFile(root, "s-1"), "{cut sho");
  const r = state(root, "init", "--project", repo("bp"), "--session", "s-1", "--preset", "build");
  assert.equal(r.code, 0, r.out);
  assert.equal(fs.existsSync(pointerFile(root, "s-1")), false);
});
