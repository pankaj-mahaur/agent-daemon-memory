// H1: expiry (record.mjs ageState/sweep, expiry.mjs): shown at start for 3 days, readable for 7, deleted after 30, at most 5 per key, pinned
// survives, early expiry when the branch is gone or the checkout diverged. Cleanup is lazy: a read or a write, never SessionEnd.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cleanup, draftFor, git, newRepo, newRoot } from "../testkit/handoff-fixtures.mjs";
import { DELETE_MS, EXPIRE_MS, FRESH_MS, HANDOFF_STORE, SOFT_HIDE_MS, ageState, ageWord, latestFor, namesFor, parseName, saveRecord, newId, buildRecord, repoKeyOf, sweep } from "../src/packs/handoff/record.mjs";
import { hiddenByDrift, sweepGoneBranches } from "../src/packs/handoff/expiry.mjs";
import { handoffLine } from "../src/packs/handoff/session-line.mjs";
import fs from "node:fs";
import path from "node:path";
import { listRecords, recordPath } from "../src/packs/store.mjs";

after(cleanup);
const HOUR = 3_600_000;

test("age states: fresh, live, hidden at 3 days, expired at 7, gone at 30; pinned stays live", () => {
  const now = Date.now();
  const at = (ms, pinned = false) => ageState({ capturedAt: now - ms, pinned }, now);
  assert.equal(at(HOUR), "fresh");
  assert.equal(at(FRESH_MS + 1), "live");
  assert.equal(at(SOFT_HIDE_MS + 1), "hidden");
  assert.equal(at(EXPIRE_MS + 1), "expired");
  assert.equal(at(DELETE_MS + 1), "gone");
  assert.equal(at(DELETE_MS + 1, true), "live");
  assert.equal(ageWord(35 * 60_000), "35m");
  assert.equal(ageWord(2 * HOUR), "2h");
  assert.equal(ageWord(3 * 24 * HOUR), "3d");
});

test("the session-start line is gone after 3 days, the record stays readable for 7 and is deleted after 30 (lazily, on a write)", async () => {
  const dir = newRepo();
  const { root } = newRoot();
  const now = Date.now();
  const ctx = (projectKey) => ({ cwd: dir, env: process.env, root, projectKey, now, deadline: now + 3000, source: "startup" });
  const old = draftFor(dir, root, { projectKey: "prj_X", now: now - 31 * 24 * HOUR });
  assert.equal(namesFor(root, "prj_X", old.key).length, 1);
  // the next write sweeps the 31-day-old one
  const young = draftFor(dir, root, { projectKey: "prj_X", now: now - 2 * HOUR });
  assert.deepEqual(namesFor(root, "prj_X", young.key).map((n) => parseName(n).id), [young.rec.id]);
  assert.ok((await handoffLine(ctx("prj_X")))?.full.startsWith("handoff 2h:"));
  // 4 days old: no line at start, the latest still reads (handoff_get shows it)
  const four = draftFor(dir, root, { projectKey: "prj_Y", now: now - 4 * 24 * HOUR });
  assert.equal(await handoffLine(ctx("prj_Y")), null);
  assert.equal(latestFor(root, "prj_Y", four.key, { now }).ok, true);
  // 8 days old: still on disk (expired is not deleted), still readable
  const eight = draftFor(dir, root, { projectKey: "prj_W", now: now - 8 * 24 * HOUR });
  assert.equal(await handoffLine(ctx("prj_W")), null);
  assert.equal(namesFor(root, "prj_W", eight.key).length, 1);
});

test("pinned survives the 30-day delete and the cap", () => {
  const dir = newRepo();
  const { root } = newRoot();
  const now = Date.now();
  const pinned = draftFor(dir, root, { now: now - 40 * 24 * HOUR, pinned: true });
  for (let i = 0; i < 7; i++) draftFor(dir, root, { now: now - (10 - i) * HOUR });
  sweep(root, "prj_TEST", pinned.key, { now });
  const names = namesFor(root, "prj_TEST", pinned.key);
  assert.ok(names.some((n) => parseName(n).id === pinned.rec.id), "the pinned record is still there");
  assert.equal(names.length, 6, "5 unpinned plus the pinned one");
});

test("early expiry: a record whose branch is gone is removed (pinned and the current branch stay)", () => {
  const dir = newRepo();
  const { root } = newRoot();
  git(dir, ["checkout", "-q", "-b", "feat/done"]);
  const gone = draftFor(dir, root);
  git(dir, ["checkout", "-q", "main"]);
  const own = draftFor(dir, root);
  git(dir, ["checkout", "-q", "-b", "feat/pinned"]);
  const pin = draftFor(dir, root, { pinned: true });
  git(dir, ["checkout", "-q", "main"]);
  git(dir, ["branch", "-q", "-D", "feat/done"]);
  git(dir, ["branch", "-q", "-D", "feat/pinned"]);
  assert.equal(sweepGoneBranches(root, "prj_TEST", dir, { ownKey: own.key }), 1);
  assert.equal(listRecords(root, HANDOFF_STORE, "prj_TEST").some((n) => parseName(n).key === gone.key), false);
  assert.equal(listRecords(root, HANDOFF_STORE, "prj_TEST").some((n) => parseName(n).key === pin.key), true);
  assert.equal(listRecords(root, HANDOFF_STORE, "prj_TEST").some((n) => parseName(n).key === own.key), true);
});

test("early expiry: a diverged checkout hides an old record at start, not a fresh one", () => {
  const now = Date.now();
  const diverged = { verdict: "diverged" };
  assert.equal(hiddenByDrift({ capturedAt: now - 13 * HOUR }, diverged, now), true);
  assert.equal(hiddenByDrift({ capturedAt: now - HOUR }, diverged, now), false);
  assert.equal(hiddenByDrift({ capturedAt: now - 13 * HOUR, pinned: true }, diverged, now), false);
  assert.equal(hiddenByDrift({ capturedAt: now - 13 * HOUR }, { verdict: "fresh" }, now), false);
});

test("a record whose seal no longer matches is junk to the sweep (a write removes it); one in a newer format is left alone", () => {
  const { root } = newRoot();
  const key = repoKeyOf({ commonDir: "/c", worktree: "/w", branch: "main" });
  const { name, rec } = saveRecord(root, "prj_Z", key, buildRecord({ facts: { branch: "main" }, now: Date.now() }));
  const file = recordPath(root, HANDOFF_STORE, "prj_Z", name);
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  raw.capturedAt = Date.now() - 31 * 24 * HOUR; // an edit: the seal no longer matches
  fs.writeFileSync(file, JSON.stringify(raw) + "\n", { mode: 0o600 });
  fs.writeFileSync(path.join(path.dirname(file), `${key}-${newId(Date.now() - 1000)}.json`), JSON.stringify({ format: 2, id: "x" }));
  assert.equal(sweep(root, "prj_Z", key), 1);
  assert.equal(namesFor(root, "prj_Z", key).length, 1, "only the newer version's file is left");
  assert.equal(rec.id.length > 0, true);
});
