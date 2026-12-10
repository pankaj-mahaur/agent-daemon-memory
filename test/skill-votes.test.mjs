// packs-2 E1: votes, computed at read time. A fire with no correction within 3 turns and a green verify run after it is +1; a correction
// within 3 turns or a red run is -1; no verify run is 0. Nothing is stored.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { computeVotes, readVerifyRuns } from "../src/packs/evolve/votes.mjs";
import { sha12 } from "../src/packs/evolve/log.mjs";

const S = sha12("sess-a");
const T = 1_800_000_000;
const fire = (skill, n, t = T + n * 60, session = S, src = "tool") => ({ k: "fire", skill, session, n, t, src });
const corr = (skill, n, session = S) => ({ k: "corr", skill, session, n, t: T + n * 60 });
const run = (ok, atSec, session = S) => ({ session, at: atSec * 1000, ok });

test("green verify after a fire and no correction is +1", () => {
  const v = computeVotes([fire("a", 1)], [run(true, T + 120)]).get("a");
  assert.deepEqual([v.fires, v.up, v.down, v.net, v.green, v.red], [1, 1, 0, 1, 1, 0]);
});

test("a correction within 3 turns is -1, even with a green run; after 3 turns it is not counted", () => {
  const within = computeVotes([fire("a", 1), corr("a", 3)], [run(true, T + 300)]).get("a");
  assert.deepEqual([within.net, within.corrections, within.down], [-1, 1, 1]);
  const late = computeVotes([fire("a", 1), corr("a", 5)], [run(true, T + 300)]).get("a");
  assert.equal(late.net, 1, "the correction is 4 turns on: counted as a correction, not against this fire");
  assert.equal(late.corrections, 1);
});

test("a red run is -1; no run is 0; a run before the fire, in another session or long after does not count", () => {
  assert.equal(computeVotes([fire("a", 1)], [run(false, T + 100)]).get("a").net, -1);
  assert.equal(computeVotes([fire("a", 1)], []).get("a").net, 0);
  assert.equal(computeVotes([fire("a", 1)], [run(true, T - 4000)]).get("a").net, 0, "before");
  assert.equal(computeVotes([fire("a", 1)], [run(true, T + 100, sha12("other"))]).get("a").net, 0, "another session");
  assert.equal(computeVotes([fire("a", 1)], [run(true, T + 7 * 3600)]).get("a").net, 0, "long after");
  assert.equal(computeVotes([fire("a", 1)], [run(null, T + 100)]).get("a").net, 0, "a run that says nothing");
});

test("counts: sources, misses, and the same fire twice is one", () => {
  const ev = [fire("a", 1), fire("a", 1), fire("a", 2, T + 200, S, "slash"), fire("a", 3, T + 300, S, "read"), { k: "miss", skill: "a", session: S, n: 4, t: T + 400, score: 0.8 }, { k: "miss", skill: "b", session: S, n: 4, t: T + 400, score: 0.7 }];
  const m = computeVotes(ev, []);
  const a = m.get("a");
  assert.deepEqual([a.fires, a.tool, a.slash, a.read, a.misses], [3, 1, 1, 1, 1]);
  assert.equal(m.get("b").misses, 1);
  assert.equal(m.get("b").fires, 0);
});

test("readVerifyRuns: verify's evidence files become hashed-session runs; a failing technique makes the run red", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ad-votes-"));
  try {
    fs.writeFileSync(path.join(dir, "1.json"), JSON.stringify({ format: 1, at: 1000, session: "sess-a", results: [{ status: "pass" }, { status: "pass" }] }));
    fs.writeFileSync(path.join(dir, "2.json"), JSON.stringify({ format: 1, at: 2000, session: "sess-a", results: [{ status: "pass" }, { status: "fail" }] }));
    fs.writeFileSync(path.join(dir, "3.json"), JSON.stringify({ format: 1, at: 3000, session: "sess-a", results: [{ status: "skipped" }] }));
    fs.writeFileSync(path.join(dir, "4.json"), "not json");
    fs.writeFileSync(path.join(dir, "5.json"), JSON.stringify({ at: 1, results: [] }));
    const runs = readVerifyRuns({ evidenceDir: dir });
    assert.deepEqual(runs.map((r) => [r.session, r.at, r.ok]), [[sha12("sess-a"), 1000, true], [sha12("sess-a"), 2000, false], [sha12("sess-a"), 3000, null]]);
    assert.deepEqual(readVerifyRuns({ evidenceDir: path.join(dir, "nope") }), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
