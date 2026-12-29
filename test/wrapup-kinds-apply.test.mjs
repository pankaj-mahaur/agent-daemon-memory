// Phase 2 apply engines and review (13 W4/W5): skill-retire, rule-suggest, memory-file, recurring-mistake, memory-stale,
// backlog-item, eval-case and setup-hint. Each kind: apply with the token, undo, and the refusals (a changed target, a
// link, a path outside, an opt-in switched off, a forged token). Fixture file systems, a temp HOME.

import "./arm-seams.mjs";
import { test, after, beforeEach } from "node:test";
import { dropAugmentsForTest } from "../src/wrapup/kinds.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, realToken, submitVia, hoBody, seedHandoffDraft, queuedNote } from "../testkit/wrapup-fixtures.mjs";
import { applyProposal, rejectProposal, undoProposal } from "../src/wrapup/apply.mjs";
import { getProposal, listProposals } from "../src/wrapup/store.mjs";
import { runWrapupReview, queueRows, viewText, editProposal } from "../src/wrapup/review.mjs";
import { configPath, projectKey, readConfig, setBacklog } from "../src/wrapup/config.mjs";
import { configWrapupMain } from "../src/wrapup/cli.mjs";
import { resolveRetire, archiveRoot, memoryTarget } from "../src/wrapup/places.mjs";
import { projectMemoryCandidates } from "../src/memory/project-dir.mjs";
import { managedTexts } from "../src/wrapup/instr.mjs";
import { wrapupDir } from "../src/wrapup/util.mjs";

// (these tests are about the wrap-up engine's own mechanics for a retire; the evolve pack's rule for WHEN a retire may be proposed has its own tests, evolve-retire-votes)
dropAugmentsForTest("evolve", "skill-retire");

const world = makeWorld({ prefix: "ad-wrapup-kinds-apply-" });
after(async () => {
  (await import("../src/memory/episodic.mjs")).closeDb?.();
  world.cleanup();
});
const P = world.project;
const ev = ["rename parse to parseText in src/parser.js and update the docs"];
const BLOCK = "<!-- agent-daemon:start -->\nmanaged by ad\n<!-- agent-daemon:end -->\n";
const CLAUDE = path.join(P, "CLAUDE.md");
const AGENTS = path.join(P, "AGENTS.md");
const BACKLOG = path.join(P, "BACKLOG.md");
const README = path.join(P, "README.md");
const read = (f) => fs.readFileSync(f, "utf8");
const status = (id) => getProposal(P, id).status;

beforeEach(async () => {
  await world.reset();
  await seedHandoffDraft(world);
  for (const f of ["CLAUDE.md", "AGENTS.md", "BACKLOG.md", "TODO.md", "settings.json"]) fs.rmSync(path.join(P, f), { force: true });
  fs.writeFileSync(path.join(P, "README.md"), "# App\n\nRun `app serve` to start. The parser lives in src/parser.js.\n");
  for (const d of ["evals", ".claude"]) fs.rmSync(path.join(P, d), { recursive: true, force: true });
  fs.rmSync(world.claudeDir, { recursive: true, force: true });
  for (const c of projectMemoryCandidates(P)) fs.rmSync(c, { force: true });
});

const chooseBacklog = async (rel) => {
  const r = await setBacklog(P, rel, { token: await realToken() });
  assert.equal(r.ok, true, r.why);
};
const skill = (name, { scope = "project", extra = "" } = {}) => {
  const dir = scope === "user" ? path.join(world.claudeDir, "skills", name) : path.join(P, ".claude", "skills", name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: Use when pinning the zebra crossing timetable ${name}\n---\nSteps: one.\n${extra}`);
  fs.writeFileSync(path.join(dir, "helper.sh"), "echo helper\n");
  return dir;
};
const rule = (text, over = {}) => ({ kind: "rule-suggest", title: "a rule", evidence: ev, target: "both", text, ...over });
const treeOf = (dir) => resolveRetire(path.dirname(path.dirname(path.dirname(dir))), path.basename(dir), "project").tree;

function session(answers, { token = true } = {}) {
  const out = [];
  const asked = [];
  const q = [...answers];
  return {
    out,
    asked,
    io: {
      out: (l) => out.push(l),
      ask: async (p) => (asked.push(p), q.length ? q.shift() : "q"),
      gate: async () => (token ? { token: await realToken() } : { refused: "accepting needs your own terminal." }),
    },
    text: () => out.join("\n"),
  };
}
const review = (s, opts = {}, extra = {}) => runWrapupReview({ cwd: P, ...s.io, isTTY: true, command: (v) => `review ${v}`, opts, ...extra });

// the gate ---------------------------------------------------------------------------------------------------

test("no token, a forged token or a made-up object: nothing is applied or undone, for every new kind", async () => {
  fs.writeFileSync(CLAUDE, `# C\n\n${BLOCK}`);
  fs.mkdirSync(path.join(P, "evals"));
  const dir = skill("old-skill");
  await chooseBacklog("BACKLOG.md");
  const { records } = await submitVia(world, [
    { kind: "skill-retire", title: "retire", evidence: ev, target: "old-skill" },
    rule("Always use pnpm, never npm."),
    { kind: "memory-file", title: "m", evidence: ev, text: "The parser is pure and lives in src/parser.js" },
    { kind: "backlog-item", title: "b", evidence: ev, text: "Add a test for empty input to parseText" },
    { kind: "eval-case", title: "e", evidence: ev, target: "parse-empty", input: "parse an empty string", expected: "empty string" },
    { kind: "setup-hint", title: "h", text: "Add dist/ to .gitignore by hand" },
  ]);
  assert.equal(records.length, 6);
  const before = { claude: read(CLAUDE), tree: treeOf(dir) };
  for (const forged of [undefined, null, {}, Object.freeze({ issuedAt: Date.now() }), "token"]) {
    for (const r of records) await assert.rejects(() => applyProposal(P, r.id, { token: forged }), /review token/);
    assert.throws(() => rejectProposal(P, records[0].id, { token: forged }), /review token/);
    await assert.rejects(() => undoProposal(P, records[0].id, { token: forged }), /review token/);
  }
  assert.equal(read(CLAUDE), before.claude);
  assert.equal(treeOf(dir), before.tree);
  assert.ok(!fs.existsSync(BACKLOG));
  assert.deepEqual(fs.readdirSync(path.join(P, "evals")), []);
  assert.ok(records.every((r) => status(r.id) === "pending"));
});

// skill-retire -----------------------------------------------------------------------------------------------

test("skill-retire: the folder goes to an archive under the ad root (not deleted, not in the repository); undo puts it back byte for byte", async () => {
  const dir = skill("old-skill");
  fs.mkdirSync(path.join(dir, "refs"));
  fs.writeFileSync(path.join(dir, "refs", "a.md"), "# a\n");
  const before = treeOf(dir);
  const { records: [r] } = await submitVia(world, [{ kind: "skill-retire", title: "retire", evidence: ev, target: "old-skill" }]);
  const head = fs.readFileSync(path.join(P, ".git", "HEAD"), "utf8");
  const token = await realToken();
  const a = await applyProposal(P, r.id, { token });
  assert.equal(a.ok, true, a.why);
  assert.ok(!fs.existsSync(dir), "the skill is no longer where the host looks for it");
  const archived = fs.readdirSync(archiveRoot(P));
  assert.equal(archived.length, 1);
  assert.match(archived[0], /^project-old-skill-/);
  assert.ok(fs.existsSync(path.join(archiveRoot(P), archived[0], "refs", "a.md")), "the whole folder moved");
  assert.ok(!path.relative(world.root, archiveRoot(P)).startsWith(".."), "the archive is under the ad root");
  assert.ok(path.relative(P, archiveRoot(P)).startsWith(".."), "and never in the repository");
  assert.equal(fs.readFileSync(path.join(P, ".git", "HEAD"), "utf8"), head, "nothing staged or committed");
  assert.equal(status(r.id), "applied");
  const u = await undoProposal(P, r.id, { token });
  assert.equal(u.ok, true, u.why);
  assert.equal(treeOf(dir), before);
  assert.equal(fs.readdirSync(archiveRoot(P)).length, 0);
  assert.equal(status(r.id), "undone");
});

test("skill-retire: a user skill; a skill changed since the proposal is outdated and stays; undo refuses when the name is taken or the archive changed", async () => {
  const u = skill("user-skill", { scope: "user" });
  const { records: [r] } = await submitVia(world, [{ kind: "skill-retire", title: "retire", evidence: ev, target: "user-skill" }]);
  assert.equal(r.scope, "user");
  const token = await realToken();
  assert.equal((await applyProposal(P, r.id, { token })).ok, true);
  assert.ok(!fs.existsSync(u));
  // the name is taken again
  skill("user-skill", { scope: "user" });
  const taken = await undoProposal(P, r.id, { token });
  assert.equal(taken.ok, false);
  assert.match(taken.why, /has a skill of that name again/);
  fs.rmSync(u, { recursive: true });
  // the archived copy was changed
  const arch = path.join(archiveRoot(P), fs.readdirSync(archiveRoot(P))[0], "SKILL.md");
  fs.appendFileSync(arch, "changed in the archive\n");
  const changed = await undoProposal(P, r.id, { token });
  assert.equal(changed.ok, false);
  assert.match(changed.why, /gone or changed in the archive/);
  assert.ok(!fs.existsSync(u));
  // a skill the user edited after the proposal
  const dir = skill("edited-skill");
  const { records: [r2] } = await submitVia(world, [{ kind: "skill-retire", title: "retire", evidence: ev, target: "edited-skill" }]);
  fs.appendFileSync(path.join(dir, "helper.sh"), "echo mine\n");
  const out = await applyProposal(P, r2.id, { token });
  assert.equal(out.ok, false);
  assert.equal(out.outdated, true);
  assert.match(out.why, /skill changed since the proposal/);
  assert.equal(status(r2.id), "outdated");
  assert.ok(fs.existsSync(dir), "nothing moved");
});

test("skill-retire: a skill that became a link, or gone, is not moved; the queue marks a changed skill outdated at once", async () => {
  const dir = skill("old-skill");
  const { records: [r] } = await submitVia(world, [{ kind: "skill-retire", title: "retire", evidence: ev, target: "old-skill" }]);
  fs.appendFileSync(path.join(dir, "SKILL.md"), "the user's line\n");
  const rows = queueRows(P);
  assert.equal(rows.pending.length, 0);
  assert.equal(rows.outdated.length, 1);
  assert.equal(status(r.id), "outdated");
  // a link in place of the folder
  const d2 = skill("other-skill");
  const { records: [r2] } = await submitVia(world, [{ kind: "skill-retire", title: "retire", evidence: ev, target: "other-skill" }]);
  fs.mkdirSync(path.join(world.home, "elsewhere"));
  fs.writeFileSync(path.join(world.home, "elsewhere", "SKILL.md"), "---\nname: other-skill\ndescription: x\n---\n");
  fs.rmSync(d2, { recursive: true });
  fs.symlinkSync(path.join(world.home, "elsewhere"), d2);
  const a = await applyProposal(P, r2.id, { token: await realToken() });
  assert.equal(a.ok, false);
  assert.ok(fs.lstatSync(d2).isSymbolicLink(), "the link stays where it was");
  assert.ok(fs.existsSync(path.join(world.home, "elsewhere", "SKILL.md")));
});

// rule-suggest -----------------------------------------------------------------------------------------------

test("rule-suggest: both files, under one heading, ad's block untouched; the next rule joins it; undo in any order takes out only its own line and restores both byte for byte", async () => {
  const claude = `# C\n\nMine.\n\n${BLOCK}`;
  const agents = "# A\n\nMine too.\n";
  fs.writeFileSync(CLAUDE, claude);
  fs.writeFileSync(AGENTS, agents);
  const { records: [r1, r2] } = await submitVia(world, [rule("Always use pnpm, never npm."), rule("Never commit dist/ to the repository.", { title: "second" })]);
  const token = await realToken();
  const head = fs.readFileSync(path.join(P, ".git", "HEAD"), "utf8");
  const a1 = await applyProposal(P, r1.id, { token });
  assert.equal(a1.ok, true, a1.why);
  assert.match(a1.text, /CLAUDE\.md and AGENTS\.md \(left uncommitted\)/);
  assert.deepEqual(managedTexts(read(CLAUDE)), managedTexts(claude), "ad's block is byte for byte what it was");
  assert.match(read(CLAUDE), /## Rules from sessions \(accepted in review\)\n\n- Always use pnpm, never npm\.\n$/);
  assert.ok(read(AGENTS).endsWith("- Always use pnpm, never npm.\n"));
  // the second proposal was made against the same files: it still applies (no base hash to go stale) and joins the section
  const a2 = await applyProposal(P, r2.id, { token });
  assert.equal(a2.ok, true, a2.why);
  assert.equal((read(CLAUDE).match(/## Rules from sessions/g) ?? []).length, 1);
  assert.ok(read(CLAUDE).endsWith("- Always use pnpm, never npm.\n- Never commit dist/ to the repository.\n"));
  assert.equal(fs.readFileSync(path.join(P, ".git", "HEAD"), "utf8"), head, "nothing staged or committed");
  // The first rule is undone with the second still on top of it: only its own line comes out (the exact line, once, outside ad's block).
  const mid = await undoProposal(P, r1.id, { token });
  assert.equal(mid.ok, true, mid.why);
  assert.ok(!read(CLAUDE).includes("Always use pnpm"));
  assert.ok(read(CLAUDE).includes("Never commit dist/ to the repository."));
  assert.deepEqual(managedTexts(read(CLAUDE)), managedTexts(claude));
  // the last one out takes the heading with it, and the files are as they were
  assert.equal((await undoProposal(P, r2.id, { token })).ok, true);
  assert.equal(read(CLAUDE), claude);
  assert.equal(read(AGENTS), agents);
});

test("rule-suggest: a line the user added to the file meanwhile is kept; the same rule twice is one; CRLF and a BOM survive", async () => {
  fs.writeFileSync(CLAUDE, "﻿# C\r\n\r\nMine.\r\n");
  const { records: [r1, r2] } = await submitVia(world, [rule("Always use pnpm, never npm.", { target: "CLAUDE.md" }), rule("Never commit dist/.", { target: "CLAUDE.md", title: "x" })]);
  fs.appendFileSync(CLAUDE, "A line the user added after the proposal.\r\n");
  const token = await realToken();
  assert.equal((await applyProposal(P, r1.id, { token })).ok, true);
  const out = read(CLAUDE);
  assert.ok(out.startsWith("﻿# C\r\n"));
  assert.ok(!/[^\r]\n/.test(out), "every newline is still CRLF");
  assert.match(out, /A line the user added after the proposal\./);
  // the same rule written by hand since: applying it again changes nothing and says so
  fs.writeFileSync(CLAUDE, `${out.replace(/\r\n$/, "")}\r\n- Never commit dist/.\r\n`);
  const again = await applyProposal(P, r2.id, { token });
  assert.equal(again.ok, true, again.why);
  assert.match(again.text, /already there/);
  assert.equal((read(CLAUDE).match(/Never commit dist\//g) ?? []).length, 1);
});

test("rule-suggest: refused when a managed block is never closed now, when the file became a link or a folder, or the file is gone", async () => {
  fs.writeFileSync(CLAUDE, "# C\n");
  const { records: [r1, r2, r3] } = await submitVia(world, [rule("Always use pnpm.", { target: "CLAUDE.md" }), rule("Never commit dist/.", { target: "CLAUDE.md", title: "b" }), rule("Run the tests first.", { target: "CLAUDE.md", title: "c" })]);
  const token = await realToken();
  fs.writeFileSync(CLAUDE, "# C\n\n<!-- agent-daemon:start -->\nnever closed\n");
  const a = await applyProposal(P, r1.id, { token });
  assert.equal(a.ok, false);
  assert.match(a.why, /never closed/);
  assert.equal(read(CLAUDE), "# C\n\n<!-- agent-daemon:start -->\nnever closed\n");
  fs.rmSync(CLAUDE);
  fs.writeFileSync(path.join(world.home, "elsewhere.md"), "# elsewhere\n");
  fs.symlinkSync(path.join(world.home, "elsewhere.md"), CLAUDE);
  const b = await applyProposal(P, r2.id, { token });
  assert.equal(b.ok, false);
  assert.match(b.why, /not a plain file/);
  assert.equal(read(path.join(world.home, "elsewhere.md")), "# elsewhere\n");
  fs.rmSync(CLAUDE);
  const c = await applyProposal(P, r3.id, { token });
  assert.equal(c.ok, false);
  assert.match(c.why, /doesn't exist/);
  assert.ok(!fs.existsSync(CLAUDE), "no instruction file is created by a rule");
});

test("rule-suggest: a forged record that names settings.json, or holds a block marker, never writes it", async () => {
  fs.writeFileSync(path.join(P, "settings.json"), "{}\n");
  fs.writeFileSync(CLAUDE, "# C\n");
  const { addProposal } = await import("../src/wrapup/store.mjs");
  const base = { title: "t", why: "", evidence: [], flagged: false, flags: [], confidence: 0.5, session: "forged" };
  const aimed = addProposal(P, { ...base, kind: "rule-suggest", target: "settings.json", text: "Always use pnpm, never npm.", base_sha256: null });
  const marker = addProposal(P, { ...base, kind: "rule-suggest", target: "CLAUDE.md", text: "x <!-- agent-daemon:end --> y more text", base_sha256: null });
  const token = await realToken();
  const a = await applyProposal(P, aimed.id, { token });
  assert.equal(a.ok, false);
  assert.match(a.why, /malformed/);
  const m = await applyProposal(P, marker.id, { token });
  assert.equal(m.ok, false);
  assert.equal(read(path.join(P, "settings.json")), "{}\n");
  assert.equal(read(CLAUDE), "# C\n");
});

test("rule-suggest: an excluded file is left out; the review shows what would be added, from the file as it is now", async () => {
  fs.writeFileSync(CLAUDE, `# C\n\n${BLOCK}`);
  fs.writeFileSync(AGENTS, "# A\n");
  const { records: [r] } = await submitVia(world, [rule("Always use pnpm, never npm.")]);
  const v = viewText(r, { cwd: P });
  assert.match(v, /^--- a\/CLAUDE\.md/m);
  assert.match(v, /^\+- Always use pnpm, never npm\./m);
  assert.match(v, /^--- a\/AGENTS\.md/m);
  // AGENTS.md was written by hand with the rule since: the preview follows the file
  fs.appendFileSync(AGENTS, "\n- Always use pnpm, never npm.\n");
  assert.doesNotMatch(viewText(getProposal(P, r.id), { cwd: P }), /^--- a\/AGENTS\.md/m);
  fs.writeFileSync(configPath(), JSON.stringify({ mode: "auto", off: [], exclude: ["CLAUDE.md"], backlog: {} }));
  const a = await applyProposal(P, r.id, { token: await realToken() });
  assert.equal(a.ok, true, a.why);
  assert.match(a.text, /already there/, "with CLAUDE.md excluded and AGENTS.md already holding it, there is nothing to add");
  assert.equal(read(CLAUDE), `# C\n\n${BLOCK}`, "the excluded file is not written");
});

// memory-file ------------------------------------------------------------------------------------------------

test("memory-file: appended to the project's memory file in the digest's format; the same note twice is one; undo restores the file or removes it", async () => {
  const { records: [r1, r2] } = await submitVia(world, [
    { kind: "memory-file", title: "a", evidence: ev, text: "The parser is pure and lives in src/parser.js", type: "convention" },
    { kind: "memory-file", title: "b", evidence: ev, text: "Releases are cut from the main branch only", type: "constraint" },
  ]);
  const token = await realToken();
  const t = memoryTarget(P);
  assert.ok(!fs.existsSync(t.file));
  const a1 = await applyProposal(P, r1.id, { token });
  assert.equal(a1.ok, true, a1.why);
  assert.match(read(t.file), /^# Memory\n/);
  assert.match(read(t.file), /^- \*\*convention\*\* \(conf 0\.50\): The parser is pure and lives in src\/parser\.js$/m);
  const a2 = await applyProposal(P, r2.id, { token });
  assert.equal(a2.ok, true, a2.why);
  assert.match(read(t.file), /\*\*constraint\*\*/);
  // the same note once more (a duplicate that got past submit): nothing is written
  const { addProposal } = await import("../src/wrapup/store.mjs");
  const dup = addProposal(P, { kind: "memory-file", title: "dup", text: "The parser is pure and lives in src/parser.js", type: "convention", confidence: 0.5, why: "", evidence: [], flagged: false, flags: [], base_sha256: null, session: "dup" });
  const d = await applyProposal(P, dup.id, { token });
  assert.equal(d.ok, true);
  assert.match(d.text, /already in the memory file/);
  assert.equal((read(t.file).match(/The parser is pure/g) ?? []).length, 1);
  // undo in reverse: the second note goes, then the file is removed with the first
  assert.equal((await undoProposal(P, r2.id, { token })).ok, true);
  assert.doesNotMatch(read(t.file), /constraint/);
  assert.equal((await undoProposal(P, r1.id, { token })).ok, true);
  assert.ok(!fs.existsSync(t.file));
});

test("memory-file: an existing memory file is appended to; a change since the apply blocks the undo; a link out is refused", async () => {
  const t = memoryTarget(P);
  fs.mkdirSync(path.dirname(t.file), { recursive: true });
  fs.writeFileSync(t.file, "# Memory\n\n- **decision** (conf 0.90): Use SQLite for the store\n");
  const { records: [r] } = await submitVia(world, [{ kind: "memory-file", title: "a", evidence: ev, text: "The parser is pure and lives in src/parser.js" }]);
  const token = await realToken();
  assert.equal((await applyProposal(P, r.id, { token })).ok, true);
  assert.match(read(t.file), /Use SQLite for the store/);
  fs.appendFileSync(t.file, "a hand-written line\n");
  const bad = await undoProposal(P, r.id, { token });
  assert.equal(bad.ok, false);
  assert.match(bad.why, /changed since/);
  // the memory file is a link to a file outside everything
  const { records: [r2] } = await submitVia(world, [{ kind: "memory-file", title: "b", evidence: ev, text: "Another lasting fact of the project here" }]);
  fs.rmSync(t.file);
  fs.writeFileSync(path.join(world.base, "outside.md"), "# outside\n");
  fs.symlinkSync(path.join(world.base, "outside.md"), t.file);
  const l = await applyProposal(P, r2.id, { token });
  assert.equal(l.ok, false);
  assert.equal(read(path.join(world.base, "outside.md")), "# outside\n");
});

// backlog-item -----------------------------------------------------------------------------------------------

test("backlog: choosing a file needs the token and a path the apply would accept; every item then applies, one after the other; undo in reverse", async () => {
  assert.equal((await setBacklog(P, "BACKLOG.md", { token: null })).ok, false, "no token, no choice");
  assert.match((await setBacklog(P, "BACKLOG.md", { token: {} })).why, /own terminal/);
  for (const bad of ["CLAUDE.md", "../x.md", ".github/workflows/x.md", "package.json", "notes.sh"]) assert.equal((await setBacklog(P, bad, { token: await realToken() })).ok, false, bad);
  assert.deepEqual(readConfig().backlog, {});
  await chooseBacklog("BACKLOG.md");
  assert.equal(readConfig().backlog[projectKey(P)], "BACKLOG.md");
  fs.writeFileSync(BACKLOG, "# Backlog\n\n- [ ] Something older\n");
  const { records: [r1, r2] } = await submitVia(world, [
    { kind: "backlog-item", title: "one", evidence: ev, text: "Add a test for empty input to parseText" },
    { kind: "backlog-item", title: "two", evidence: ev, text: "Document the parseText rename in the guide" },
  ]);
  fs.appendFileSync(BACKLOG, "- [ ] Something the user added after the proposals\n");
  const token = await realToken();
  assert.equal((await applyProposal(P, r1.id, { token })).ok, true);
  assert.equal((await applyProposal(P, r2.id, { token })).ok, true, "the second item applies although the file changed under it");
  const text = read(BACKLOG);
  assert.match(text, /- \[ \] Something older\n- \[ \] Something the user added after the proposals\n- \[ \] Add a test for empty input to parseText _\(session /);
  assert.match(text, /- \[ \] Document the parseText rename in the guide/);
  assert.equal((await undoProposal(P, r2.id, { token })).ok, true);
  assert.equal((await undoProposal(P, r1.id, { token })).ok, true);
  assert.equal(read(BACKLOG), "# Backlog\n\n- [ ] Something older\n- [ ] Something the user added after the proposals\n");
});

test("backlog: a new backlog file is created under its heading and removed by undo; switching the choice off or elsewhere blocks the apply", async () => {
  await chooseBacklog("BACKLOG.md");
  const { records: [r1, r2, r3] } = await submitVia(world, [
    { kind: "backlog-item", title: "one", evidence: ev, text: "Add a test for empty input to parseText" },
    { kind: "backlog-item", title: "two", evidence: ev, text: "Document the parseText rename in the guide" },
    { kind: "backlog-item", title: "three", evidence: ev, text: "Look at the parser's error messages later" },
  ]);
  const token = await realToken();
  assert.equal((await applyProposal(P, r1.id, { token })).ok, true);
  assert.match(read(BACKLOG), /^# Backlog\n\n- \[ \] Add a test/);
  assert.equal((await undoProposal(P, r1.id, { token })).ok, true);
  assert.ok(!fs.existsSync(BACKLOG), "the file the apply made is removed");
  // switched off: nothing is written, whatever the record says
  assert.equal((await setBacklog(P, null)).ok, true, "switching it off needs nothing");
  const off = await applyProposal(P, r2.id, { token });
  assert.equal(off.ok, false);
  assert.match(off.why, /changed \(or was switched off\)/);
  // moved to another file
  await chooseBacklog("TODO.md");
  const moved = await applyProposal(P, r3.id, { token });
  assert.equal(moved.ok, false);
  assert.ok(!fs.existsSync(BACKLOG) && !fs.existsSync(path.join(P, "TODO.md")));
});

test("backlog: `config wrapup backlog <path>` asks for the token only when it opens a file; `off` needs nothing", async () => {
  const lines = [];
  const out = (l) => lines.push(l);
  let asked = 0;
  const token = async () => (asked++, { token: await realToken() });
  assert.equal(await configWrapupMain(["backlog", "BACKLOG.md"], { out, cwd: P, token: async () => ({ refused: "needs your own terminal" }) }), 2);
  assert.deepEqual(readConfig().backlog, {});
  assert.equal(await configWrapupMain(["backlog", "BACKLOG.md"], { out, cwd: P, token }), 0);
  assert.equal(asked, 1);
  assert.match(lines.join("\n"), /Backlog items will be proposed for BACKLOG\.md/);
  assert.equal(await configWrapupMain(["backlog"], { out, cwd: P, token }), 0);
  assert.match(lines.at(-1), /backlog file: BACKLOG\.md/);
  assert.equal(await configWrapupMain(["backlog", "off"], { out, cwd: P, token }), 0);
  assert.equal(asked, 1, "closing needs no token");
  assert.deepEqual(readConfig().backlog, {});
  assert.equal(await configWrapupMain(["backlog", "CLAUDE.md"], { out, cwd: P, token }), 1);
  assert.match(lines.at(-1), /can't be the backlog/);
});

// eval-case --------------------------------------------------------------------------------------------------

test("eval-case: a data file under the existing evals folder, as the review showed it; undo removes it; a file there meanwhile is outdated; a link is refused", async () => {
  fs.mkdirSync(path.join(P, "evals"));
  const { records: [r1, r2, r3] } = await submitVia(world, [
    { kind: "eval-case", title: "e1", evidence: ev, target: "parse-empty", input: "parse an empty string", expected: "returns the empty string" },
    { kind: "eval-case", title: "e2", evidence: ev, target: "parse-null", input: "parse null", expected: "throws a TypeError" },
    { kind: "eval-case", title: "e3", evidence: ev, target: "parse-big", input: "parse a very long string", expected: "stays fast" },
  ]);
  const token = await realToken();
  const a = await applyProposal(P, r1.id, { token });
  assert.equal(a.ok, true, a.why);
  const file = path.join(P, "evals", "parse-empty.draft.json");
  assert.deepEqual(JSON.parse(read(file)), { draft: true, name: "parse-empty", input: "parse an empty string", expected: "returns the empty string", source: { origin: "wrapup" } });
  assert.ok(viewText(getProposal(P, r1.id), { cwd: P }).includes("parse-empty.draft.json"));
  assert.equal((await undoProposal(P, r1.id, { token })).ok, true);
  assert.ok(!fs.existsSync(file));
  assert.ok(fs.existsSync(path.join(P, "evals")), "the folder was the user's: it stays");
  // a file with that name appeared
  fs.writeFileSync(path.join(P, "evals", "parse-null.draft.json"), "{}");
  const out = await applyProposal(P, r2.id, { token });
  assert.equal(out.ok, false);
  assert.equal(read(path.join(P, "evals", "parse-null.draft.json")), "{}", "an existing file is never overwritten");
  // evals became a link to .claude/commands
  fs.rmSync(path.join(P, "evals"), { recursive: true });
  fs.mkdirSync(path.join(P, ".claude", "commands"), { recursive: true });
  fs.symlinkSync(path.join(P, ".claude", "commands"), path.join(P, "evals"));
  const l = await applyProposal(P, r3.id, { token });
  assert.equal(l.ok, false);
  assert.deepEqual(fs.readdirSync(path.join(P, ".claude", "commands")), []);
});

test("exclude: a path the user put out of bounds is not written by an eval case or a backlog item, even one proposed before", async () => {
  fs.mkdirSync(path.join(P, "evals"));
  await chooseBacklog("docs/todo.md");
  fs.writeFileSync(path.join(P, "docs", "todo.md"), "# Todo\n");
  const { records: [e, b] } = await submitVia(world, [
    { kind: "eval-case", title: "e", evidence: ev, target: "parse-empty", input: "parse an empty string", expected: "empty" },
    { kind: "backlog-item", title: "b", evidence: ev, text: "Add a test for empty input to parseText" },
  ]);
  fs.writeFileSync(configPath(), JSON.stringify({ mode: "auto", off: [], exclude: ["evals", "docs/todo.md"], backlog: { [projectKey(P)]: "docs/todo.md" } }));
  const token = await realToken();
  for (const r of [e, b]) {
    const a = await applyProposal(P, r.id, { token });
    assert.equal(a.ok, false, r.kind);
    assert.match(a.why, /excluded/);
  }
  assert.deepEqual(fs.readdirSync(path.join(P, "evals")), []);
  assert.equal(read(path.join(P, "docs", "todo.md")), "# Todo\n");
  // and a new proposal for an excluded place is dropped at submit
  const more = await submitVia(world, [{ kind: "eval-case", title: "e2", evidence: ev, target: "parse-two", input: "parse two", expected: "two" }]);
  assert.equal(more.records.length, 0);
  assert.match(more.line, /excluded/);
});

// setup-hint -------------------------------------------------------------------------------------------------

test("setup-hint: never applied, never picked, never in a batch; the user clears it by rejecting it", async () => {
  const { records: [r, other] } = await submitVia(world, [{ kind: "setup-hint", title: "h", text: "Add dist/ to .gitignore so builds are not committed" }, { kind: "handoff", title: "h2", body: hoBody("state") }]);
  const a = await applyProposal(P, r.id, { token: await realToken() });
  assert.equal(a.ok, false);
  assert.match(a.why, /text only/);
  assert.equal(status(r.id), "pending");
  const s = session(["2", "a", "y"]);
  await review(s);
  assert.match(s.text(), /Row 2 is a setup hint/);
  assert.match(s.text(), /Picked 1 \(tier A and B/);
  assert.equal(status(r.id), "pending");
  assert.equal(status(other.id), "applied");
  assert.match(viewText(getProposal(P, r.id)), /nothing here is ever applied/);
  const batch = session([]);
  assert.equal(await review(batch, { acceptAll: true, kind: "hints" }), 0);
  assert.match(batch.text(), /Nothing to accept in a batch/);
  const rej = session(["x 1"]);
  await review(rej);
  assert.equal(status(r.id), "rejected");
});

// recurring-mistake and memory-stale -------------------------------------------------------------------------

async function notes() {
  const ep = await import("../src/memory/episodic.mjs");
  const { projectIdOf } = await import("../src/memory/projects.mjs");
  const slug = ep.projectSlug(P);
  const mk = async (text, count) => {
    const id = await ep.insertLearning({ sessionId: null, projectSlug: slug, projectPath: P, projectId: projectIdOf(P), category: "gotcha", text, evidence: null, confidence: 0.6, tags: [], origin: "agent", captureRef: `kinds-apply:${text.slice(0, 14)}` });
    (await ep.db()).run("UPDATE learnings SET status = 'active', accepted_by = 'review', observed_count = ? WHERE id = ?", [count, id]);
    return id;
  };
  const row = async (id) => (await ep.db()).get("SELECT status, text, tags FROM learnings WHERE id = ?", [id]);
  return { mk, row, ep };
}

test("recurring-mistake: a note naming the mistake and its count, tagged; undo archives it; a reworded note it names makes it outdated", async () => {
  const n = await notes();
  const id = await n.mk("Use pnpm and never npm in this repository", 4);
  const r = await queuedNote(world, { kind: "recurring-mistake", title: "npm again", evidence: ev, target: String(id), text: "Used npm instead of pnpm again" });
  const token = await realToken();
  const a = await applyProposal(P, r.id, { token });
  assert.equal(a.ok, true, a.why);
  const made = getProposal(P, r.id).applied_to[0];
  const newId = Number(/note #(\d+)/.exec(made)[1]);
  const row = await n.row(newId);
  assert.equal(row.status, "active");
  assert.match(row.text, /Used npm instead of pnpm again \(a recurring mistake: seen 4 times; see the mistakes report\)/);
  assert.match(String(row.tags), /recurring-mistake/);
  assert.equal((await undoProposal(P, r.id, { token })).ok, true);
  assert.equal((await n.row(newId)).status, "archived");
  // the note it names was reworded since
  const id2 = await n.mk("The release script is scripts/release.sh always", 3);
  const r2 = await queuedNote(world, { kind: "recurring-mistake", title: "release", evidence: ev, target: String(id2), text: "Ran the wrong release script again" });
  (await n.ep.db()).run("UPDATE learnings SET text = ? WHERE id = ?", ["The release script is scripts/ship.sh always", id2]);
  const out = await applyProposal(P, r2.id, { token });
  assert.equal(out.ok, false);
  assert.equal(out.outdated, true);
});

test("memory-stale: the note is archived (no longer served), undo brings it back; a reworded or already archived note is outdated", async () => {
  const n = await notes();
  const id = await n.mk("The parser lives in src/old.js for now", 1);
  const { records: [r] } = await submitVia(world, [{ kind: "memory-stale", title: "stale", evidence: ev, target: String(id), text: "The parser no longer lives in src/old.js" }]);
  const token = await realToken();
  const a = await applyProposal(P, r.id, { token });
  assert.equal(a.ok, true, a.why);
  assert.equal((await n.row(id)).status, "archived");
  assert.equal((await undoProposal(P, r.id, { token })).ok, true);
  assert.equal((await n.row(id)).status, "active");
  // reworded after the proposal
  const id2 = await n.mk("Builds run with make build in this repository", 1);
  const { records: [r2] } = await submitVia(world, [{ kind: "memory-stale", title: "stale2", evidence: ev, target: String(id2), text: "Builds run with npm run build now" }]);
  (await n.ep.db()).run("UPDATE learnings SET text = ? WHERE id = ?", ["Builds run with ninja in this repository", id2]);
  const out = await applyProposal(P, r2.id, { token });
  assert.equal(out.ok, false);
  assert.equal(out.outdated, true);
  assert.equal((await n.row(id2)).status, "active");
  // a note archived since the proposal can't be marked stale again
  const id3 = await n.mk("Never run rm -rf on the build folder here", 1);
  const { records: [r3] } = await submitVia(world, [{ kind: "memory-stale", title: "stale3", evidence: ev, target: String(id3), text: "The build folder is safe to wipe now" }]);
  (await n.ep.db()).run("UPDATE learnings SET status = 'archived' WHERE id = ?", [id3]);
  const gone = await applyProposal(P, r3.id, { token });
  assert.equal(gone.ok, false);
  assert.equal(gone.outdated, true);
});

// // review: words, order, tiers ----------------------------------------------------------------------------------

test("review: --kind words pick the new kinds; rows sort handoff, notes, memory, test gaps, backlog, hints, docs, evals, skills, rules; `a` picks tier A and B only", async () => {
  fs.writeFileSync(CLAUDE, "# C\n");
  fs.mkdirSync(path.join(P, "evals"));
  skill("old-skill");
  await chooseBacklog("BACKLOG.md");
  const n = await notes();
  const nid = await n.mk("The parser lives in src/legacy.js for the review test", 1);
  // two passes: a session saves at most 8 proposals
  await submitVia(world, [
    rule("Always use pnpm, never npm.", { target: "CLAUDE.md" }),
    { kind: "skill-retire", title: "retire", evidence: ev, target: "old-skill" },
    { kind: "eval-case", title: "e", evidence: ev, target: "parse-empty", input: "parse an empty string", expected: "empty" },
    { kind: "setup-hint", title: "h", text: "Add dist/ to .gitignore so builds are not committed" },
    { kind: "backlog-item", title: "b", evidence: ev, text: "Add a test for empty input to parseText" },
  ]);
  await submitVia(world, [
    { kind: "memory-file", title: "m", evidence: ev, text: "The parser is pure and lives in src/parser.js" },
    { kind: "memory-stale", title: "ms", evidence: ev, target: String(nid), text: "The parser no longer lives in src/old.js" },
    { kind: "handoff", title: "ho", body: hoBody("state") },
    { kind: "test-gap", title: "tg", text: "the parser has no test for empty input" },
  ]);
  const list = session([]);
  assert.equal(await review(list, { list: true }), 0);
  const order = list.out.filter((l) => /^\[ \]/.test(l)).map((l) => /\d+\. (\S) (.{12})/.exec(l).slice(1, 3).join(" ").trim());
  assert.deepEqual(order, ["A handoff", "C memory file", "A stale note", "A test gap", "A backlog item", "- setup hint", "B eval case", "C skill retire", "C rule"]);
  assert.match(list.text(), /TEXT ONLY/);
  for (const [word, kinds] of [["rules", ["rule-suggest"]], ["retire", ["skill-retire"]], ["evals", ["eval-case"]], ["hints", ["setup-hint"]], ["backlog", ["backlog-item"]], ["memory", ["memory-file", "memory-stale"]], ["skills", ["skill-retire"]]]) {
    const s = session([]);
    await review(s, { list: true, kind: word });
    assert.equal(s.out.filter((l) => /^\[ \]/.test(l)).length, kinds.length, word);
  }
  const bad = session([]);
  assert.equal(await review(bad, { list: true, kind: "nonsense" }), 1);
  // the first key: tier A and B rows only, including the eval case; then y applies them with one token
  const s = session(["a", "y"]);
  await review(s);
  assert.match(s.text(), /Picked 5 \(tier A and B; skills and rules stay unpicked/);
  assert.ok(!s.asked.some((p) => /Apply them\?/.test(p)), "no tier C row, no question for it");
  const done = Object.fromEntries(listProposals(P).map((p) => [p.kind, p.status]));
  for (const k of ["handoff", "test-gap", "memory-stale", "backlog-item", "eval-case"]) assert.equal(done[k], "applied", k);
  for (const k of ["rule-suggest", "skill-retire", "setup-hint", "memory-file"]) assert.equal(done[k], "pending", k);
  assert.equal(read(CLAUDE), "# C\n", "the rule was not applied by the batch key");
  assert.ok(fs.existsSync(path.join(P, ".claude", "skills", "old-skill")));
});

test("review: a rule and a retired skill are applied one by one, after a yes to a list of what they change; a wrong answer applies nothing", async () => {
  fs.writeFileSync(CLAUDE, "# C\n");
  skill("old-skill");
  await submitVia(world, [rule("Always use pnpm, never npm.", { target: "CLAUDE.md" }), { kind: "skill-retire", title: "retire", evidence: ev, target: "old-skill" }]);
  const wrong = session(["1", "2", "y", "no"]);
  await review(wrong);
  assert.match(wrong.text(), /These change what your agents do \(2\):/);
  assert.match(wrong.text(), /CLAUDE\.md: Always use pnpm, never npm\./);
  assert.match(wrong.text(), /moved to an archive, not deleted/);
  assert.match(wrong.text(), /Skills and rules not applied\./);
  assert.equal(read(CLAUDE), "# C\n");
  const ok = session(["1", "2", "y", "yes"]);
  await review(ok);
  assert.match(read(CLAUDE), /- Always use pnpm, never npm\./);
  assert.ok(!fs.existsSync(path.join(P, ".claude", "skills", "old-skill")));
  assert.match(ok.text(), /undo: review undo /);
  const all = session(["1"]);
  await submitVia(world, [rule("Another rule that is new.", { target: "CLAUDE.md", title: "n" })]);
  assert.equal(await review(all, { acceptAll: true, kind: "rules" }), 1);
  assert.match(all.text(), /never accepted in a batch/);
});

test("review: editing a rule re-validates it (no comment, no second line, no heading); a clean edit is what is applied", async () => {
  fs.writeFileSync(CLAUDE, "# C\n");
  const { records: [r] } = await submitVia(world, [rule("Always use pnpm, never npm.", { target: "CLAUDE.md" })]);
  const tryEdit = (text) => editProposal(P, getProposal(P, r.id), { editText: async () => text });
  for (const bad of ["a rule <!-- agent-daemon:end --> sneaks in", "two\nlines of rule text", "# a heading of a rule"]) {
    const e = await tryEdit(bad);
    assert.equal(e.ok, false, bad);
    assert.equal(getProposal(P, r.id).text, "Always use pnpm, never npm.");
  }
  assert.equal((await tryEdit("Always use pnpm; never npm or yarn.")).ok, true);
  assert.equal((await applyProposal(P, r.id, { token: await realToken() })).ok, true);
  assert.match(read(CLAUDE), /- Always use pnpm; never npm or yarn\./);
});

test("the queue marks an eval case outdated when its file appears, and a retire when its skill goes", async () => {
  fs.mkdirSync(path.join(P, "evals"));
  const dir = skill("old-skill");
  const { records } = await submitVia(world, [
    { kind: "eval-case", title: "e", evidence: ev, target: "parse-empty", input: "parse an empty string", expected: "empty" },
    { kind: "skill-retire", title: "retire", evidence: ev, target: "old-skill" },
  ]);
  assert.equal(queueRows(P).pending.length, 2);
  fs.writeFileSync(path.join(P, "evals", "parse-empty.draft.json"), "{}");
  fs.rmSync(dir, { recursive: true });
  const rows = queueRows(P);
  assert.equal(rows.pending.length, 0);
  assert.deepEqual(rows.outdated.map((p) => p.kind).sort(), ["eval-case", "skill-retire"]);
  assert.ok(records.every((r) => status(r.id) === "outdated"));
});

// phase 2 review fixes -----------------------------------------------------------------------------------------

test("a record with an invisible or control character is never applied, and the review shows a mark where it would write one", async () => {
  await chooseBacklog("BACKLOG.md");
  fs.writeFileSync(CLAUDE, "# C\n");
  const { addProposal } = await import("../src/wrapup/store.mjs");
  const base = { title: "t\u001b[31m", why: "", evidence: [], flagged: false, flags: [], confidence: 0.5, session: "forged" };
  const bl = addProposal(P, { ...base, kind: "backlog-item", target: "BACKLOG.md", text: "Add a test\u001b[2K for empty input", base_sha256: null });
  const rule = addProposal(P, { ...base, kind: "rule-suggest", target: "CLAUDE.md", text: "Always use pnpm\u001b[2J here", base_sha256: null });
  const mem = addProposal(P, { ...base, kind: "memory-file", text: "The parser\u0007 lives in src/parser.js", type: "decision", base_sha256: null });
  const token = await realToken();
  for (const r of [bl, rule, mem]) {
    const a = await applyProposal(P, r.id, { token });
    assert.equal(a.ok, false, r.kind);
    assert.match(a.why, /malformed|invisible or control/, r.kind);
    const v = viewText(getProposal(P, r.id), { cwd: P });
    assert.doesNotMatch(v, /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/, "nothing is printed raw");
  }
  assert.match(viewText(getProposal(P, bl.id), { cwd: P }), /\u27e6U\+001B\u27e7/);
  assert.match(viewText(getProposal(P, mem.id), { cwd: P }), /\u27e6U\+0007\u27e7/);
  assert.ok(!fs.existsSync(BACKLOG));
  assert.equal(read(CLAUDE), "# C\n");
});

test("the typed yes lists a rule and a memory line in full (never cut), with the file it goes to", async () => {
  fs.writeFileSync(CLAUDE, "# C\n");
  const long = `Always run the whole test suite with pnpm test before you say a change is done, and never mark a task finished while any test is failing or skipped silently`;
  assert.ok(long.length > 120 && long.length <= 300);
  await submitVia(world, [rule(long, { target: "CLAUDE.md" }), { kind: "memory-file", title: "m", evidence: ev, text: "Releases are cut from main only, never from a feature branch, and always after the full suite is green on all three systems" }]);
  const s = session(["1", "2", "y", "no"]);
  await review(s);
  assert.ok(s.text().includes(`CLAUDE.md: ${long}`), "the whole rule is in the summary");
  assert.ok(s.text().includes("Releases are cut from main only, never from a feature branch, and always after the full suite is green on all three systems"));
  assert.match(s.text(), /These change what your agents do \(2\)/);
});

test("a stale or recurring-mistake row shows the note it names, in the list and in the view", async () => {
  const n = await notes();
  const id = await n.mk("The release script is scripts/release.sh for apply-test one", 3);
  const id2 = await n.mk("Builds run with ninja in this repository for apply-test two", 1);
  const old = await queuedNote(world, { kind: "recurring-mistake", title: "rm", evidence: ev, target: String(id), text: "Ran the wrong release script again" });
  const { records } = await submitVia(world, [
    { kind: "memory-stale", title: "ms", evidence: ev, target: String(id2), text: "Builds run with make now" },
  ]);
  const list = session([]);
  await review(list, { list: true });
  assert.ok(list.text().includes(`note #${id} "The release script is scripts/release.sh for apply-test one"`));
  assert.ok(list.text().includes(`note #${id2} "Builds run with ninja in this repository for apply-test two"`));
  for (const r of [old, ...records]) assert.match(viewText(getProposal(P, r.id), { cwd: P }), /the note it names \(#\d+\): "/);
});

test("a file that isn't valid UTF-8 is left alone at apply: a backlog, a doc edit, a rule", async () => {
  const token = await realToken();
  await chooseBacklog("BACKLOG.md");
  fs.writeFileSync(BACKLOG, "# Backlog\n");
  fs.writeFileSync(CLAUDE, "# C\n");
  const { records: [bl, rl, doc] } = await submitVia(world, [
    { kind: "backlog-item", title: "b", evidence: ev, text: "Add a test for empty input to parseText" },
    rule("Always use pnpm, never npm.", { target: "CLAUDE.md" }),
    { kind: "doc-update", title: "d", evidence: ev, target: "README.md", append: "The parser was renamed." },
  ]);
  const bad = Buffer.from([0x23, 0x20, 0xe9, 0xff, 0x0a]);
  for (const f of [BACKLOG, CLAUDE, README]) fs.writeFileSync(f, bad);
  for (const r of [bl, rl, doc]) {
    const a = await applyProposal(P, r.id, { token });
    assert.equal(a.ok, false, r.kind);
    assert.match(a.why, /valid UTF-8|gone|can't be read/, r.kind);
  }
  for (const f of [BACKLOG, CLAUDE, README]) assert.ok(fs.readFileSync(f).equals(bad), `${path.basename(f)} is byte for byte as it was`);
});

test("rule-suggest with both and AGENTS.md linked to CLAUDE.md: the file is written once; an open code fence or comment refuses at apply", async () => {
  fs.writeFileSync(CLAUDE, "# C\n");
  fs.symlinkSync(CLAUDE, AGENTS);
  const { records: [r] } = await submitVia(world, [rule("Always use pnpm, never npm.")]);
  assert.equal((await applyProposal(P, r.id, { token: await realToken() })).ok, true);
  assert.equal((read(CLAUDE).match(/Always use pnpm/g) ?? []).length, 1);
  assert.ok(fs.lstatSync(AGENTS).isSymbolicLink(), "the link is as it was");
  // a fence opened after the proposal
  const { records: [r2] } = await submitVia(world, [rule("Never commit dist/.", { target: "CLAUDE.md", title: "n" })]);
  fs.appendFileSync(CLAUDE, "\n```sh\npnpm install\n");
  const open = await applyProposal(P, r2.id, { token: await realToken() });
  assert.equal(open.ok, false);
  assert.match(open.why, /code fence is still open/);
  assert.ok(!read(CLAUDE).includes("Never commit dist"));
});

test("backlog undo in any order takes out only its own line; an open comment refuses an item; rule undo removes the exact line", async () => {
  await chooseBacklog("BACKLOG.md");
  fs.writeFileSync(BACKLOG, "# Backlog\n\n- [ ] Older\n");
  const { records: [b1, b2] } = await submitVia(world, [
    { kind: "backlog-item", title: "one", evidence: ev, text: "Add a test for empty input to parseText" },
    { kind: "backlog-item", title: "two", evidence: ev, text: "Document the parseText rename in the guide" },
  ]);
  const token = await realToken();
  assert.equal((await applyProposal(P, b1.id, { token })).ok, true);
  assert.equal((await applyProposal(P, b2.id, { token })).ok, true);
  assert.equal((await undoProposal(P, b1.id, { token })).ok, true, "the first item out, the second stays");
  assert.ok(!read(BACKLOG).includes("Add a test for empty input"));
  assert.ok(read(BACKLOG).includes("Document the parseText rename"));
  assert.equal((await undoProposal(P, b2.id, { token })).ok, true);
  assert.equal(read(BACKLOG), "# Backlog\n\n- [ ] Older\n");
  // an item whose line was edited by hand isn't found exactly: nothing is touched
  const { records: [b3] } = await submitVia(world, [{ kind: "backlog-item", title: "three", evidence: ev, text: "Look at the parser error messages later" }]);
  assert.equal((await applyProposal(P, b3.id, { token })).ok, true);
  fs.writeFileSync(BACKLOG, read(BACKLOG).replace("Look at the parser error messages later", "Look at the parser messages (edited)"));
  const edited = await undoProposal(P, b3.id, { token });
  assert.equal(edited.ok, false);
  assert.match(edited.why, /isn't there exactly once/);
  // a comment left open
  fs.writeFileSync(BACKLOG, "# Backlog\n\n<!-- later\n");
  const { records: [b4] } = await submitVia(world, [{ kind: "backlog-item", title: "four", evidence: ev, text: "Add a test for the empty comment case" }]).catch(() => ({ records: [] }));
  assert.equal(b4, undefined, "submit already refuses it");
});

test("an undo record whose kind was changed is refused; the stale mark is made only on a note of this project", async () => {
  fs.writeFileSync(CLAUDE, "# C\n");
  const { records: [r] } = await submitVia(world, [rule("Always use pnpm, never npm.", { target: "CLAUDE.md" })]);
  const token = await realToken();
  assert.equal((await applyProposal(P, r.id, { token })).ok, true);
  const f = path.join(wrapupDir(P), "undo", `${r.id}.json`);
  const rec = JSON.parse(read(f));
  fs.writeFileSync(f, JSON.stringify({ ...rec, kind: "doc-update" }));
  const bad = await undoProposal(P, r.id, { token });
  assert.equal(bad.ok, false);
  assert.match(bad.why, /wasn't made by this install/);
  fs.writeFileSync(f, JSON.stringify(rec));
  assert.equal((await undoProposal(P, r.id, { token })).ok, true);
  // archiveStale with a project: another project's note is not touched, whatever id is named
  const n = await notes();
  const handle = await n.ep.db();
  const rs = await import("../src/memory/review-service.mjs");
  const mine = await n.mk("A note of this project about the archive slug check", 1);
  handle.run("UPDATE learnings SET project_slug = 'some-other-project' WHERE id = ?", [mine]);
  assert.equal(rs.archiveStale(handle, token, [mine], { projectSlug: n.ep.projectSlug(P) }), 0);
  assert.equal((await n.row(mine)).status, "active");
  assert.equal(rs.archiveStale(handle, token, [mine], { projectSlug: "some-other-project" }), 1);
});
