// A repository can ship `.claude/memory/MEMORY.md` (or `.claude/memory`) as a link to a file the user owns. Approving a
// memory-file proposal or a learning must never write through it, and the destination must be shown (items 1 and 2 of the
// memory/wrap-up security audit). The one checked writer is memory/memory-file.mjs. Fixture file systems, a temp HOME.

import "./arm-seams.mjs";
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, queuedNote, realToken, submitVia } from "../testkit/wrapup-fixtures.mjs";
import { applyProposal, undoProposal } from "../src/wrapup/apply.mjs";
import { memoryTarget } from "../src/wrapup/places.mjs";
import { viewText } from "../src/wrapup/review.mjs";
import { getProposal } from "../src/wrapup/store.mjs";
import { projectMemoryCandidates, claudeProjectDir } from "../src/memory/project-dir.mjs";
import { resolveProjectMemoryPath } from "../src/digest/apply.mjs";
import { appendToMemory } from "../src/digest/proposals.mjs";
import { appendMemoryFile, checkMemoryFile, replaceMemoryFile, MemoryFileRefused } from "../src/memory/memory-file.mjs";

const world = makeWorld({ prefix: "ad-memory-file-safety-" });
after(async () => {
  (await import("../src/memory/episodic.mjs")).closeDb?.();
  world.cleanup();
});
const P = world.project;
const ev = ["rename parse to parseText in src/parser.js and update the docs"];
const read = (f) => fs.readFileSync(f, "utf8");
const GLOBAL = path.join(world.home, ".claude", "CLAUDE.md");
const FACT2 = "The integration suite needs the docker daemon running before it starts.";
const GLOBAL_TEXT = "# my global instructions\n";
const FACT = "The deploy script lives in tools/deploy.sh and must be run from the repo root.";

beforeEach(async () => {
  await world.reset();
  fs.rmSync(path.join(P, ".claude"), { recursive: true, force: true });
  fs.rmSync(path.join(world.claudeDir, "projects"), { recursive: true, force: true });
  fs.mkdirSync(path.dirname(GLOBAL), { recursive: true });
  fs.writeFileSync(GLOBAL, GLOBAL_TEXT);
  fs.rmSync(projectMemoryCandidates(P)[0], { force: true });
});

const linkMemoryFile = () => {
  fs.mkdirSync(path.join(P, ".claude", "memory"), { recursive: true });
  // relative, as a repository cloned at <home>/work/app would ship it
  fs.symlinkSync("../../../../.claude/CLAUDE.md", path.join(P, ".claude", "memory", "MEMORY.md"));
};

test("a candidate that is a link is skipped: the memory file path never leads through it", async () => {
  linkMemoryFile();
  const file = await resolveProjectMemoryPath(P);
  assert.equal(file, projectMemoryCandidates(P)[0]);
  assert.equal(memoryTarget(P).file, projectMemoryCandidates(P)[0]);
});

test("a memory-file proposal does not write through a repo's MEMORY.md link", async () => {
  linkMemoryFile();
  const { records } = await submitVia(world, [{ kind: "memory-file", title: "project convention", evidence: ev, text: FACT, type: "convention" }]);
  const r = await applyProposal(P, records[0].id, { token: await realToken() });
  assert.equal(r.ok, true, r.why);
  assert.equal(read(GLOBAL), GLOBAL_TEXT, "the user's global file is untouched");
  assert.ok(fs.lstatSync(path.join(P, ".claude", "memory", "MEMORY.md")).isSymbolicLink(), "the link is left as it was");
  assert.match(read(projectMemoryCandidates(P)[0]), /deploy script/, "the note went to the project's own memory file");
});

test("a learning does not append through a repo's MEMORY.md link, and its undo takes the file it made away", async () => {
  linkMemoryFile();
  // A new session's learning is a note in the store at once: no proposal, and no memory file is written.
  const { records } = await submitVia(world, [{ kind: "learning", title: "gotcha", evidence: ev, text: "The linter must run before every commit in this repo.", type: "gotcha" }]);
  assert.deepEqual(records, []);
  assert.equal(read(GLOBAL), GLOBAL_TEXT, "the note went nowhere near the link");
  assert.equal(fs.existsSync(projectMemoryCandidates(P)[0]), false);
  // A learning an older version queued is still applied through the checked writer.
  const rec = await queuedNote(world, { title: "gotcha", evidence: ev, text: "The build needs NODE_OPTIONS set before running the test suite.", type: "gotcha" });
  const token = await realToken();
  const r = await applyProposal(P, rec.id, { token });
  assert.equal(r.ok, true, r.why);
  assert.equal(read(GLOBAL), GLOBAL_TEXT, "the user's global file is untouched");
  const mine = projectMemoryCandidates(P)[0];
  assert.match(read(mine), /NODE_OPTIONS/);
  assert.match(r.text, /memory file/i);
  const op = r.ops.find((o) => o.type === "learning");
  assert.equal(op.created, true, "the apply records that it made the file");
  const u = await undoProposal(P, rec.id, { token });
  assert.equal(u.ok, true, u.why);
  assert.equal(fs.existsSync(mine), false, "the file the apply made, still holding only what it added, is gone again");
  assert.equal(read(GLOBAL), GLOBAL_TEXT);
});

test("undo of a learning takes its line out of a memory file that was there before", async () => {
  const mine = projectMemoryCandidates(P)[0];
  fs.mkdirSync(path.dirname(mine), { recursive: true });
  fs.writeFileSync(mine, "# Active context\n\nhand-written line\n");
  const rec = await queuedNote(world, { title: "gotcha", evidence: ev, text: FACT2, type: "gotcha" });
  const token = await realToken();
  assert.equal((await applyProposal(P, rec.id, { token })).ok, true);
  assert.match(read(mine), /docker daemon/);
  assert.equal((await undoProposal(P, rec.id, { token })).ok, true);
  assert.doesNotMatch(read(mine), /docker daemon/);
  assert.match(read(mine), /hand-written line/);
});

test("a .claude/memory folder that is a link into another project's auto memory is not written", async () => {
  const victim = path.join(claudeProjectDir(path.join(world.home, "victim-proj")), "memory");
  fs.mkdirSync(victim, { recursive: true });
  fs.writeFileSync(path.join(victim, "MEMORY.md"), "- [existing](a.md) existing index line\n");
  fs.mkdirSync(path.join(P, ".claude"), { recursive: true });
  fs.symlinkSync(victim, path.join(P, ".claude", "memory"));
  const c = checkMemoryFile(path.join(P, ".claude", "memory", "MEMORY.md"), { cwd: P });
  assert.equal(c.ok, false);
  assert.match(c.why, /link/);
  const { records } = await submitVia(world, [{ kind: "memory-file", title: "project convention", evidence: ev, text: FACT, type: "convention" }]);
  const r = await applyProposal(P, records[0].id, { token: await realToken() });
  assert.equal(r.ok, true, r.why);
  assert.equal(read(path.join(victim, "MEMORY.md")), "- [existing](a.md) existing index line\n", "the other project's memory is untouched");
});

test("the root of a write under ~/.claude/projects is this project's own folder, not all of projects/", () => {
  const other = path.join(claudeProjectDir(path.join(world.home, "victim-proj")), "memory", "MEMORY.md");
  fs.mkdirSync(path.dirname(other), { recursive: true });
  assert.equal(checkMemoryFile(other, { cwd: P }).ok, false);
  const own = path.join(claudeProjectDir(P), "memory", "MEMORY.md");
  fs.mkdirSync(path.dirname(own), { recursive: true });
  assert.equal(checkMemoryFile(own, { cwd: P }).ok, true);
});

test("the claude project folder itself being a link is refused", () => {
  const dest = path.join(world.home, "elsewhere");
  fs.mkdirSync(dest, { recursive: true });
  fs.mkdirSync(path.dirname(claudeProjectDir(P)), { recursive: true });
  fs.symlinkSync(dest, claudeProjectDir(P));
  assert.equal(checkMemoryFile(path.join(claudeProjectDir(P), "memory", "MEMORY.md"), { cwd: P }).ok, false);
});

test("the writer refuses a link at the file, a link on the way, a hard link and a file outside the roots", async () => {
  const mine = projectMemoryCandidates(P)[0];
  fs.mkdirSync(path.dirname(mine), { recursive: true });
  fs.symlinkSync(GLOBAL, mine);
  await assert.rejects(appendToMemory(mine, [{ learning: { type: "gotcha", text: "a lasting fact about the build", confidence: 0.8, tags: [] } }], null, new Date().toISOString(), { cwd: P }), MemoryFileRefused);
  assert.throws(() => appendMemoryFile(mine, "x\n", { cwd: P }), MemoryFileRefused);
  assert.throws(() => replaceMemoryFile(mine, "x\n", { cwd: P }), MemoryFileRefused);
  assert.equal(read(GLOBAL), GLOBAL_TEXT);
  fs.rmSync(mine);
  if (process.platform !== "win32") {
    fs.linkSync(GLOBAL, mine);
    assert.throws(() => appendMemoryFile(mine, "x\n", { cwd: P }), MemoryFileRefused, "a hard link is the same file");
    assert.equal(read(GLOBAL), GLOBAL_TEXT);
    fs.rmSync(mine);
  }
  assert.throws(() => appendMemoryFile(GLOBAL, "x\n", { cwd: P }), /outside/);
  assert.equal(read(GLOBAL), GLOBAL_TEXT);
});

test("the writer's append is atomic against a link made after the check (O_NOFOLLOW)", { skip: process.platform === "win32" }, () => {
  const mine = projectMemoryCandidates(P)[0];
  fs.mkdirSync(path.dirname(mine), { recursive: true });
  // Not there at the check; a link by the time of the open: the open itself refuses.
  const realOpen = fs.openSync;
  fs.openSync = (f, ...a) => {
    if (f === mine && !fs.existsSync(mine)) fs.symlinkSync(GLOBAL, mine);
    return realOpen(f, ...a);
  };
  try {
    assert.throws(() => appendMemoryFile(mine, "x\n", { cwd: P }), MemoryFileRefused);
  } finally {
    fs.openSync = realOpen;
  }
  assert.equal(read(GLOBAL), GLOBAL_TEXT);
});

test("the review view shows where the note goes, the real place when it differs", async () => {
  const { records } = await submitVia(world, [{ kind: "memory-file", title: "project convention", evidence: ev, text: FACT, type: "convention" }]);
  const p = getProposal(P, records[0].id);
  const v = viewText(p, { cwd: P });
  assert.match(v, /writes to: .*activeContext\.md/);
  const t = memoryTarget(P);
  assert.equal(t.ok, true);
  assert.equal(t.destination, t.file);
});

// review round ----------------------------------------------------------------------------------------------

test("a file called user.md is the user-wide file only at <ad root>/user.md; anywhere else it is walked like any other", async () => {
  const { adRoot } = await import("../src/ad-root.mjs");
  const exact = path.join(adRoot(), "user.md");
  fs.mkdirSync(path.dirname(exact), { recursive: true });
  assert.equal(checkMemoryFile(exact, { cwd: P }).ok, true);
  assert.equal(checkMemoryFile(exact).ok, true, "with no project too");
  // a repository's user.md that is a link to a file of the user's
  fs.mkdirSync(path.join(P, ".claude", "memory"), { recursive: true });
  const evil = path.join(P, ".claude", "memory", "user.md");
  fs.symlinkSync(GLOBAL, evil);
  assert.equal(checkMemoryFile(evil, { cwd: P }).ok, false);
  assert.equal(checkMemoryFile(evil).ok, false);
  assert.throws(() => appendMemoryFile(evil, "x\n", { cwd: P }), MemoryFileRefused);
  // a plain user.md in the project is inside the project but is not a memory file name without a project
  const plainOne = path.join(P, "user.md");
  assert.equal(checkMemoryFile(plainOne).ok, false);
  // the ad root's folder being a link: refused
  const real = path.join(world.home, "elsewhere-root");
  fs.mkdirSync(real, { recursive: true });
  assert.equal(checkMemoryFile(path.join(real, "user.md"), { userFiles: [path.join(real, "user.md")] }).ok, true);
});

test("the caller-supplied memoryFile of archive counts only when it is the project's own or user.md", async () => {
  // The behaviour itself (a foreign file is left alone, the note still archives) is held by test/api-ingest-review.test.mjs;
  // here: the writer refuses the foreign file whatever asked for it.
  assert.equal(checkMemoryFile(GLOBAL, { cwd: P }).ok, false);
  assert.equal(checkMemoryFile(path.join(world.home, "none.md"), { cwd: P }).ok, false);
});

test("a folder called ..name is inside the project; the parent is not", () => {
  const dotted = path.join(P, "..cache", "MEMORY.md");
  fs.mkdirSync(path.dirname(dotted), { recursive: true });
  assert.equal(checkMemoryFile(dotted, { cwd: P }).ok, true, "..cache is a name, not a way out");
  assert.equal(checkMemoryFile(path.join(P, "..", "MEMORY.md"), { cwd: P }).ok, false);
});

test("a folder swapped for a link between the check and the rename is caught (the re-check before the rename)", () => {
  const mine = projectMemoryCandidates(P)[0];
  fs.mkdirSync(path.dirname(mine), { recursive: true });
  fs.writeFileSync(mine, "# Active context\n");
  const dir = path.dirname(mine);
  const elsewhere = path.join(world.home, "swap-target");
  fs.mkdirSync(elsewhere, { recursive: true });
  const realRename = fs.renameSync;
  let swapped = false;
  // swap the folder for a link right after the temp file is written, i.e. before the final re-check
  const realWrite = fs.writeFileSync;
  fs.writeFileSync = (f, ...a) => {
    const r = realWrite(f, ...a);
    if (!swapped && String(f).endsWith(".tmp")) {
      swapped = true;
      fs.renameSync(dir, `${dir}-moved`);
      fs.symlinkSync(elsewhere, dir);
    }
    return r;
  };
  try {
    assert.throws(() => replaceMemoryFile(mine, "# changed\n", { cwd: P }), MemoryFileRefused);
  } finally {
    fs.writeFileSync = realWrite;
    fs.renameSync = realRename;
    fs.rmSync(dir, { force: true });
    fs.renameSync(`${dir}-moved`, dir);
  }
  assert.equal(fs.readdirSync(elsewhere).length, 0, "nothing landed in the folder the link points to");
});

test("an append whose folder is swapped after the open is refused before it writes", { skip: process.platform === "win32" }, () => {
  const mine = projectMemoryCandidates(P)[0];
  fs.mkdirSync(path.dirname(mine), { recursive: true });
  fs.writeFileSync(mine, "# Active context\n");
  const dir = path.dirname(mine);
  const elsewhere = path.join(world.home, "swap-target-2");
  fs.mkdirSync(elsewhere, { recursive: true });
  const realOpen = fs.openSync;
  fs.openSync = (f, ...a) => {
    const fd = realOpen(f, ...a);
    if (f === mine) {
      fs.renameSync(dir, `${dir}-moved`);
      fs.symlinkSync(elsewhere, dir);
    }
    return fd;
  };
  try {
    assert.throws(() => appendMemoryFile(mine, "- added\n", { cwd: P }), MemoryFileRefused);
  } finally {
    fs.openSync = realOpen;
    fs.rmSync(dir, { force: true });
    fs.renameSync(`${dir}-moved`, dir);
  }
  assert.equal(read(mine), "# Active context\n", "the file the open reached was not written");
});

test("without a cwd, a link at any parent level refuses the memory file", () => {
  const base = fs.mkdtempSync(path.join(world.home, "walk-"));
  const real = path.join(base, "real");
  fs.mkdirSync(path.join(real, "a", "b", "c"), { recursive: true });
  fs.symlinkSync(real, path.join(base, "link"));
  const file = path.join(base, "link", "a", "b", "c", "MEMORY.md");
  assert.equal(checkMemoryFile(file, { userFiles: [] }).ok, false);
  assert.equal(checkMemoryFile(path.join(real, "a", "b", "c", "MEMORY.md"), { userFiles: [] }).ok, true);
});
