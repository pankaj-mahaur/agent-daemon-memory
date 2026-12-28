// L6 P5 (design decision 15): doctor's recall rows.
//   - the token row counts the same brief the hook sends from this folder;
//   - what the host loads itself and other memory are explained, never failures;
//   - doctor writes nothing (the store opened read-only; no job, no marker, no counter).

import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "ad-l6-doctor-"));
const AD = path.join(ROOT, "ad-root");
process.env.HOME = ROOT;
process.env.USERPROFILE = ROOT;
process.env.AD_ROOT = AD;
for (const k of ["AD_MEMORY_DB", "AD_MEMORY_PROJECT", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "CLAUDE_CONFIG_DIR", "CODEX_HOME"]) delete process.env[k];
after(async () => {
  // A context job the hooks started may still run git in a project folder, and a store
  // may be open: both block the delete on Windows (EBUSY). Wait for them, then delete.
  (await import("../src/memory/episodic.mjs")).closeDb();
  assert.ok(await waitForRecallJobs(AD), "the context jobs ended");
  assert.deepEqual(cwdsUnder(ROOT), [], "no process works inside the temp folder");
  assert.deepEqual(await openFilesUnder(ROOT), [], "no file under the temp folder is still open");
  fs.rmSync(ROOT, { recursive: true, force: true });
});

const H = await import("../testkit/recall-hook.mjs");
const { waitForRecallJobs, cwdsUnder } = await import("../testkit/recall-jobs.mjs");
const { openFilesUnder } = await import("../testkit/open-files.mjs");

const { recallChecks } = await import("../src/memory/recall-doctor.mjs");
const { estimateTokens } = await import("../src/memory/recall-render.mjs");
const { writeContext } = await import("../src/memory/recall-context.mjs");

let P;
let keys;
before(async () => {
  if (!H.hasGit) return;
  P = fs.realpathSync.native(H.gitProject(path.join(ROOT, "work", "shop"), "feat/checkout-refunds"));
  writeContext(P, { branch: "feat/checkout-refunds", paths: ["app/services/refunds/bulk_issuer.rb"], commits: ["queue bulk refunds"] }, { root: AD });
  const S = await H.projectStore(P);
  keys = S.keys;
  const at = new Date(Date.now() - 20 * 86_400_000).toISOString();
  S.add({ text: "Bulk refunds go through Refunds::BulkIssuer in BulkRefundJob", created_at: at, accepted_at: at });
  S.add({ text: "Admin dashboards use Chartkick", created_at: at, accepted_at: at });
  S.close();
  fs.writeFileSync(path.join(P, "CLAUDE.md"), "# Shop\n\n<!-- agent-daemon:learnings:start -->\n- use pnpm\n<!-- agent-daemon:learnings:end -->\n");
  fs.mkdirSync(path.join(ROOT, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "claude-mem@thedotmack": true } }));
});

const snap = (dir) => {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      // A WAL store's -shm index is touched by any reader, read-only ones included: not a write.
      else if (!p.endsWith("-shm")) out.push(`${p}:${fs.statSync(p).size}:${fs.statSync(p).mtimeMs}`);
    }
  };
  walk(dir);
  return out.sort().join("\n");
};

test("the token row counts the brief the hook sends; host files and other memory are explained", { skip: !H.hasGit }, async () => {
  const rows = await recallChecks({ cwd: P, home: ROOT, env: process.env, keys });
  const tokensRow = rows.find((r) => r.code === "recall.tokens");
  const m = /≈ ([\d,]+) tokens of your learnings/.exec(tokensRow.note);
  assert.ok(m, tokensRow.note);
  const hook = H.runHook("session.start", H.sessionStart(P, "doc-1"), { host: "claude", project: P });
  // (the packs' short block is a tail after the brief, never part of it: a repo with no project map gets its one-time hint there)
  const brief = hook.context.split("\n\n---\n\n")[0].split("\nNotes from earlier sessions")[0];
  assert.ok(brief.startsWith("<!-- memory brief -->"));
  assert.equal(Number(m[1].replace(/,/g, "")), estimateTokens(brief));
  assert.match(tokensRow.note, /sent to its model like the rest of the chat/);
  assert.ok(rows.every((r) => r.ok), "information, never a failure");
  assert.ok(rows.some((r) => r.code === "coexist.auto-memory" && /auto memory is on \(default\)/.test(r.note)));
  assert.ok(rows.some((r) => r.code === "coexist.claude-mem" && /claude-mem is on in Claude Code/.test(r.note)));
  assert.ok(rows.some((r) => r.code === "coexist.mirror" && /CLAUDE\.md still holds an agent-daemon:learnings block \(1 line\)/.test(r.note)));
  assert.ok(rows.some((r) => r.code === "recall.host" && /CLAUDE\.md \(\d+ tokens\)/.test(r.note)));
});

test("doctor writes nothing", { skip: !H.hasGit }, async () => {
  const before = snap(ROOT);
  await recallChecks({ cwd: P, home: ROOT, env: process.env, keys });
  assert.equal(snap(ROOT), before);
});

test("a folder that isn't a project: nothing is sent, said plainly", async () => {
  const rows = await recallChecks({ cwd: ROOT, home: ROOT, env: process.env, keys: [] });
  assert.match(rows.find((r) => r.code === "recall.tokens").note, /isn't a project/);
});

test("nothing in use in this project names its scope, so another project's accepted learnings don't contradict it", { skip: !H.hasGit }, async () => {
  const Q = fs.realpathSync.native(H.gitProject(path.join(ROOT, "work", "blog"), "main"));
  const S = await H.projectStore(Q);
  S.add({ text: "Posts are drafted in Markdown first", status: "pending", accepted_by: null });
  S.add({ text: "Drafts live in the content folder", status: "pending", accepted_by: null });
  for (let i = 0; i < 250; i++) S.add({ text: `Waiting note ${i}`, status: "pending", accepted_by: null });
  const { setReviewStrict } = await import("../src/memory/review-mode.mjs");
  S.close();
  const tokens = async () => (await recallChecks({ cwd: Q, home: ROOT, env: process.env, keys: S.keys })).find((r) => r.code === "recall.tokens").note;
  assert.match(await tokens(), /tokens of your learnings enter your agent's context/, "notes nobody reviewed are in use");
  const again = await H.projectStore(Q);
  setReviewStrict(again.handle);
  again.close();
  // The shop project (other tests in this file) has accepted learnings in the same store.
  assert.match(await tokens(), /nothing in use yet in this project: you chose review-first, and 252 learnings are not reviewed/);
});
