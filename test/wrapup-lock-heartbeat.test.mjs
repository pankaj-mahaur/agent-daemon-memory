// The apply lock's stale-takeover (a lock file older than a minute is taken over) must not steal a lock from a long apply: while it is held, the
// file's time is refreshed. A lock that was abandoned (its holder died: nothing refreshes it) is still taken over after a minute.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld } from "../testkit/wrapup-fixtures.mjs";
import { lock } from "../src/wrapup/apply.mjs";
import { wrapupDir } from "../src/wrapup/util.mjs";

const world = makeWorld({ prefix: "ad-lockbeat-" });
after(() => world.cleanup());
const P = world.project;
const file = (id) => path.join(wrapupDir(P), "locks", `${id}.lock`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const old = (f) => {
  const t = new Date(Date.now() - 5 * 60_000);
  fs.utimesSync(f, t, t);
};

test("a held lock refreshes its file's time, so a second taker does not see it as stale", async () => {
  const release = lock(P, "beat-1", { beat: 15 });
  assert.ok(release);
  old(file("beat-1")); // as if the apply had been running for five minutes
  await sleep(150);
  assert.ok(Date.now() - fs.statSync(file("beat-1")).mtimeMs < 10_000, "the heartbeat touched it");
  assert.equal(lock(P, "beat-1"), null, "not taken over");
  release();
  assert.equal(fs.existsSync(file("beat-1")), false);
  const again = lock(P, "beat-1");
  assert.ok(again, "free after release");
  again();
});

test("an abandoned lock (nothing refreshes it) is still taken over after a minute", () => {
  fs.mkdirSync(path.dirname(file("beat-2")), { recursive: true });
  fs.writeFileSync(file("beat-2"), "");
  assert.equal(lock(P, "beat-2"), null, "fresh: held");
  old(file("beat-2"));
  const r = lock(P, "beat-2");
  assert.ok(r, "stale: taken over");
  r();
});

test("the heartbeat stops with the release (no timer left running) and never keeps the process alive", async () => {
  const release = lock(P, "beat-3", { beat: 10 });
  release();
  await sleep(60);
  assert.equal(fs.existsSync(file("beat-3")), false, "a late beat does not bring the file back");
});
