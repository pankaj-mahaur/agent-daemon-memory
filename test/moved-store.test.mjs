// A store that moved between Windows and Linux (WSL, or one disk with two systems): the same folder is D:\work\shop there and /mnt/d/work/shop
// here. Its notes stay readable (memory/project-lookup.mjs otherSystemSlugs), and a recorded folder of the other system never becomes a
// folder inside the one the process runs in.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, db, insertLearning, searchLearnings } from "../src/memory/episodic.mjs";
import { backfillProjectIds } from "../src/memory/project-db.mjs";
import { localPath, otherSystemPaths, otherSystemSlugs, readRegistry } from "../src/memory/project-lookup.mjs";
import { idOfKeys, resolveProject, slugOfKeys, withProjectId } from "../src/memory/projects.mjs";
import { isFragment, recallRows } from "../src/memory/recall.mjs";
import { assertFakeHome } from "../testkit/real-home-guard.mjs";

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "moved-store-")));
after(() => {
  closeDb();
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
Object.assign(process.env, { HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") });
beforeEach(() => assertFakeHome("moved-store"));
const linuxOnly = { skip: process.platform !== "linux" && "a path of Linux" };

test("the same folder as the other system writes it", () => {
  assert.deepEqual(otherSystemPaths("/mnt/d/Program Files/shop", { platform: "linux" }), ["D:\\Program Files\\shop", "d:\\Program Files\\shop"]);
  assert.deepEqual(otherSystemPaths("D:\\Program Files\\shop", { platform: "win32" }), ["/mnt/d/Program Files/shop"]);
  for (const p of ["/mnt/d", "/mnt/d/", "/mnt/data/shop", "/home/me/shop", "/media/d/shop"]) assert.deepEqual(otherSystemPaths(p, { platform: "linux" }), [], p);
  assert.deepEqual(otherSystemPaths("/mnt/d/shop", { platform: "darwin" }), []);
  assert.deepEqual(otherSystemPaths("\\\\server\\share\\shop", { platform: "win32" }), []);
});

test("a recorded folder as a path of this system", () => {
  const all = { exists: () => true };
  assert.equal(localPath("D:\\work\\shop", { platform: "linux", ...all }), "/mnt/d/work/shop");
  assert.equal(localPath("/mnt/d/work/shop", { platform: "win32", ...all }), "D:\\work\\shop");
  assert.equal(localPath("/work/shop", { platform: "linux" }), "/work/shop", "its own paths as they are, there or not");
  assert.equal(localPath("C:\\work", { platform: "win32" }), "C:\\work");
  assert.equal(localPath("D:\\work\\shop", { platform: "linux", exists: () => false }), null, "not here: no path, never one inside the current folder");
  for (const p of ["C:\\work", "\\\\server\\x"]) assert.equal(localPath(p, { platform: "darwin", ...all }), null);
  for (const p of [null, undefined, "", 5]) assert.equal(localPath(p), null);
});

test("a slug that also fits another folder that is here is left out", linuxOnly, () => {
  const reg = (p) => ({ projects: [{ id: "x", paths: [{ path: p }], aliases: { episodic: [] } }] });
  const slugs = (r) => otherSystemSlugs("/mnt/d/work/red-web", r, { platform: "linux" });
  assert.deepEqual(slugs(null), ["D--work-red-web", "d--work-red-web"]);
  assert.deepEqual(slugs(reg("D:\\work\\red\\web")), ["D--work-red-web", "d--work-red-web"], "one that is gone claims nothing");
  assert.deepEqual(slugs(reg("/home/me/Assistant/D:\\work\\red-web")), ["D--work-red-web", "d--work-red-web"], "the folder itself, as an earlier version recorded it");
});

test("the notes of the other system come back; new ones go under this folder's own name", linuxOnly, async () => {
  const handle = await db();
  const add = (text, slug) => insertLearning({ projectSlug: slug, category: "correction", text, provenance: "user-prompt" });
  const old = await add("The checkout uses port 5433.", "D--work-shop");
  const small = await add("Coupons apply before shipping.", "d--work-shop");
  const other = await add("Another project's note.", "D--work-shop-2");
  const dir = "/mnt/d/work/shop";
  const scope = withProjectId({ kind: "project", dir, keys: ["-mnt-d-work-shop"] });
  assert.equal(slugOfKeys(scope.keys), "-mnt-d-work-shop", "what a writer stores");
  assert.equal(idOfKeys(scope.keys), resolveProject(dir, { create: false }).id);
  const ids = recallRows(handle, scope.keys).map((r) => r.id);
  assert.ok(ids.includes(old) && ids.includes(small) && !ids.includes(other), String(ids));
  assert.deepEqual((await searchLearnings("checkout port", { projectKeys: scope.keys, includePending: true })).map((r) => r.id), [old]);
  const plain = withProjectId({ kind: "project", dir: path.join(home, "own"), keys: ["own"] });
  assert.ok(!plain.keys.some((k) => /^[A-Za-z]--/.test(k)), "a folder that is on no shared drive has no such name");
});

test("the upgrade of an old store makes no project of a Windows folder", linuxOnly, async () => {
  const handle = await db();
  const session = (id, folder, slug) => handle.run("INSERT INTO sessions (id, project_path, project_slug, agent_type, started_at) VALUES (?, ?, ?, 'claude-code', '2026-01-02T10:00:00Z')", [id, folder, slug]);
  session("w1", "D:\\gone\\app", "D--gone-app");
  session("l1", path.join(home, "here"), "here");
  fs.mkdirSync(path.join(home, "here"), { recursive: true });
  backfillProjectIds(handle);
  const paths = readRegistry().projects.flatMap((p) => p.paths.map((x) => x.path));
  assert.ok(paths.includes(path.join(home, "here")));
  assert.ok(!paths.some((p) => /[A-Za-z]:\\/.test(p)), String(paths));
  assert.equal(handle.get("SELECT project_id FROM sessions WHERE id = 'w1'").project_id, null);
  assert.equal(resolveProject("D:\\gone\\app"), null);
});

test("pieces of sentences that an early version stored are kept but not pushed", async () => {
  for (const s of ["on typing", "being a query", "don't Commit", "don't `npm test` was red", "the port lives in `config", "the three cards stack with an **8px gap", "not ours, use it", "the button and the", "a stale position after layout"]) assert.ok(isFragment(s), s);
  for (const s of ["use pnpm, not npm", "never commit to main", "don't push to main without asking", "The staging port is 5433, not 5432.", "Run `npm ci` before the tests.", "the build needs Node 22 because of the sqlite driver it uses", "**Coupons** apply before shipping"]) assert.ok(!isFragment(s), s);
  const handle = await db();
  const dir = path.join(home, "frag");
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  const put = async (text, by) => {
    const id = await insertLearning({ projectSlug: "frag", category: "pattern", text });
    handle.run("UPDATE learnings SET status = 'active', provenance = 'legacy', accepted_by = ? WHERE id = ?", [by, id]);
    return id;
  };
  const old = await put("on typing fast", "legacy");
  const fresh = await put("on typing slow", "review");
  const whole = await put("The search box waits 200 ms after typing.", "legacy");
  const ids = recallRows(handle, ["frag"]).map((r) => r.id);
  assert.ok(!ids.includes(old) && ids.includes(whole) && ids.includes(fresh), "a note a person accepted stays, however short");
  assert.ok((await searchLearnings("typing", { projectKeys: ["frag"], includePending: true })).some((r) => r.id === old), "still found when asked for");
});
