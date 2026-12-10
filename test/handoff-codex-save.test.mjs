// H2, decision D10: Codex has no Stop hook, so a typed `$<package>-handoff save` writes the draft (the prompt hook sees the raw typed text);
// the same command works on Claude Code, and `pin` keeps the latest.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PRODUCT } from "../src/product.mjs";
import { hookWorld } from "../testkit/handoff-hook-world.mjs";

const w = hookWorld("handoff-codex-save-");
after(() => w.cleanup());
const codex = (prompt, id = "cx-1") => w.run("prompt.submit", { session_id: id, hook_event_name: "UserPromptSubmit", prompt, turn_id: "t1" }, { host: "codex" });
const claude = (prompt, id = "cl-1") => w.run("prompt.submit", { session_id: id, hook_event_name: "UserPromptSubmit", prompt }, { host: "claude-code" });

test("Codex: the typed save command writes the draft and says so", () => {
  const { out, r } = codex(`$${PRODUCT.package}-handoff save`);
  assert.equal(r.status, 0, r.stderr);
  assert.match(out.systemMessage ?? "", /handoff saved: feat\/hook-world/);
  const files = w.handoffFiles();
  assert.equal(files.length, 1);
  const rec = JSON.parse(fs.readFileSync(files[0], "utf8"));
  assert.equal(rec.host, "codex");
  assert.equal(rec.source, "typed");
  assert.deepEqual(rec.resume, [{ host: "codex", cmd: "codex resume cx-1" }]);
  assert.equal(rec.notes, null);
});

test("Claude Code: the same command, and pin; a free sentence about handoffs is not claimed", () => {
  const a = claude(`/${PRODUCT.plugin}:handoff save`);
  assert.match(a.out.systemMessage ?? "", /handoff saved/);
  const p = claude(`/${PRODUCT.plugin}:handoff pin`);
  assert.match(p.out.systemMessage ?? "", /handoff pinned/);
  const files = w.handoffFiles();
  assert.ok(files.some((f) => JSON.parse(fs.readFileSync(f, "utf8")).pinned === true));
  const before = w.handoffFiles().length;
  const free = claude("please write a handoff for me");
  assert.equal(free.out.systemMessage === undefined || !/handoff saved/.test(free.out.systemMessage), true);
  assert.equal(w.handoffFiles().length, before);
});
