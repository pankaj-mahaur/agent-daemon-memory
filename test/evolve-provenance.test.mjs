// packs-2 E1L: provenance. A skill made from local evidence carries its provenance in its front matter (the cluster it rests on, how many
// items over how many sessions, the date) and a `version`; a change to an existing skill raises `version`. The wrap-up checks require both
// at submit, so what the user reviews and applies has them; apply tells the user what the provenance says. Through the real brief, submit
// and apply: the brief names the cluster and the exact lines, the proposal copies them, the skill file on disk has them.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { evolveWorld } from "../testkit/evolve-fixtures.mjs";
import { realToken } from "../testkit/wrapup-fixtures.mjs";
import { newSkillProblem, parseProvenance, provenanceLines, provenanceNote, updateProblem, citedIds } from "../src/packs/evolve/provenance.mjs";
import { briefTool, submitTool } from "../src/wrapup/tools.mjs";
import { updateSession } from "../src/wrapup/state.mjs";
import { listProposals } from "../src/wrapup/store.mjs";
import { applyProposal } from "../src/wrapup/apply.mjs";
import { writeTranscript, user, assistant } from "../testkit/wrapup-fixtures.mjs";

const worlds = [];
after(async () => {
  for (const w of worlds) await w.cleanup();
});

const C = { id: "ev-1a2b3c4d", size: 3, sessions: 3 };
const body = (o = {}) => `---\nname: db-dry-run\ndescription: Use when applying a database migration\n${o.version === null ? "" : `version: ${o.version ?? 1}\n`}metadata:\n  evolve-cluster: ${o.cluster ?? C.id}\n  evolve-items: ${o.items ?? 3}\n  evolve-sessions: ${o.sessions ?? 3}\n${o.date === null ? "" : `  evolve-date: ${o.date ?? "2026-12-10"}\n`}---\n\n# Dry run\n\nRun the dry run first.\n`;

test("provenanceLines are exactly what parseProvenance reads back", () => {
  const lines = provenanceLines({ cluster: C, version: 2, date: "2026-12-10" });
  assert.deepEqual(lines, ["version: 2", "metadata:", "  evolve-cluster: ev-1a2b3c4d", "  evolve-items: 3", "  evolve-sessions: 3", "  evolve-date: 2026-12-10"]);
  assert.deepEqual(parseProvenance(`---\nname: x\n${lines.join("\n")}\n---\nbody`), { version: 2, cluster: C.id, items: 3, sessions: 3, date: "2026-12-10" });
  assert.deepEqual(parseProvenance("no front matter"), { version: null, cluster: null, items: null, sessions: null, date: null });
});

test("a new skill needs version, the cluster, the counts and a date, exactly as the evidence says", () => {
  assert.equal(newSkillProblem(body(), C), null);
  assert.match(newSkillProblem(body({ version: null }), C), /version/);
  assert.match(newSkillProblem(body({ cluster: "ev-ffffffff" }), C), /name the cluster/);
  assert.match(newSkillProblem(body({ items: 9 }), C), /3 items over 3 sessions/);
  assert.match(newSkillProblem(body({ sessions: 1 }), C), /3 items over 3 sessions/);
  assert.match(newSkillProblem(body({ date: null }), C), /evolve-date/);
  assert.match(newSkillProblem("no front matter at all", C), /version/);
});

test("an edit of a skill that already has metadata merges into it: one version key and one metadata block", () => {
  const base = '---\nname: x\ndescription: "d"\nversion: 4\nmetadata:\n  catalog-id: x\n  catalog-version: 4\n---\n\nbody\n';
  const lines = "  evolve-cluster: ev-1a2b3c4d\n  evolve-items: 3\n  evolve-sessions: 3\n  evolve-date: 2026-12-10\n";
  const merged = base.replace("version: 4\n", "version: 5\n").replace("  catalog-version: 4\n", `  catalog-version: 4\n${lines}`);
  assert.equal(updateProblem(base, merged, C), null);
  assert.match(updateProblem(base, base.replace("\n---\n\nbody", `\nversion: 5\nmetadata:\n${lines}---\n\nbody`), C), /one `version` and one `metadata`/);
  assert.match(updateProblem(base, merged.replace("\n---\n\nbody", "\nmetadata:\n  other: 1\n---\n\nbody"), C), /one `version` and one `metadata`/);
  assert.match(newSkillProblem(body().replace("metadata:", "metadata:\n  a: 1\nmetadata:"), C), /one `version` and one `metadata`/);
});

test("a change to a skill is judged on the front matter of the file it leaves: version up, the cluster, the counts, a date", () => {
  const file = (o = {}) => `---\nname: x\ndescription: d\n${o.version === null ? "" : `version: ${o.version ?? 2}\n`}metadata:\n  evolve-cluster: ${o.cluster ?? C.id}\n  evolve-items: ${o.items ?? 3}\n  evolve-sessions: ${o.sessions ?? 3}\n${o.date === null ? "" : `  evolve-date: ${o.date ?? "2026-12-10"}\n`}---\n\n${o.body ?? "body"}\n`;
  const base = "---\nname: x\ndescription: d\nversion: 1\n---\n\nbody\n";
  assert.equal(updateProblem(base, file(), C), null);
  assert.equal(updateProblem("---\nname: x\n---\nbody\n", file({ version: 1 }), C), null, "a skill with no version yet starts at 1");
  assert.match(updateProblem(base, file({ version: 1 }), C), /go up/);
  assert.match(updateProblem(file({ version: 3 }), file({ version: 2 }), C), /go up/);
  assert.match(updateProblem(base, file({ version: null }), C), /raises `version`/);
  assert.match(updateProblem(base, file({ cluster: "ev-00000000" }), C), /name the cluster/);
  assert.match(updateProblem(base, file({ items: 9 }), C), /3 items over 3 sessions/);
  assert.match(updateProblem(base, file({ sessions: 1 }), C), /3 items over 3 sessions/);
  assert.match(updateProblem(base, file({ date: null }), C), /evolve-date/);
  // a version line in the body or a comment is not the front matter's
  assert.match(updateProblem(base, "---\nname: x\n---\nversion: 5\nmetadata:\n  evolve-cluster: ev-1a2b3c4d\n", C), /raises `version`/);
});

test("citedIds finds the ids in a title, reason, body, append and edits, once each", () => {
  assert.deepEqual(citedIds({ title: "from ev-1a2b3c4d", why: "ev-1a2b3c4d and ev-00000001", edits: [{ new: "x ev-0000000a" }], append: "ev-1a2b3c4d" }), ["ev-1a2b3c4d", "ev-00000001", "ev-0000000a"]);
  assert.deepEqual(citedIds({ title: "ev-123 is too short, EV-1A2B3C4D is upper case, ev-1a2b3c4dd is too long" }), []);
  assert.deepEqual(citedIds(null), []);
  assert.match(provenanceNote(C), /ev-1a2b3c4d, 3 items over 3 sessions \(local evidence only\)/);
});

test("end to end: the brief names the cluster and the lines; a proposal that copies them is saved; apply writes the skill with its provenance", async (t) => {
  const w = await evolveWorld();
  worlds.push(w);
  w.migrationCluster(["src/db/migrate.mjs"]);
  const session = "now-1";
  const transcript = writeTranscript(w, "t-now", [user("the migration keeps failing without the dry run, run the dry run first"), assistant("I will add the dry run step.")]);
  updateSession(w.project, session, (s) => ({ ...s, cwd: w.project, transcript, typed: 3, corrections: 0, started: Date.now() - 60_000, status: "blocked" }));
  const text = await briefTool({ cwd: w.project, session });
  const id = /^brief_id: (\S+)/m.exec(text)?.[1];
  const cluster = /cluster (ev-[0-9a-f]{8}): (\d+) items in (\d+) sessions/.exec(text);
  assert.ok(id && cluster, "the brief carries the evolve block");
  assert.match(text, /src\/db\/migrate\.mjs/);
  const [, cid, items, sessions] = cluster;
  const lines = provenanceLines({ cluster: { id: cid, size: Number(items), sessions: Number(sessions) }, version: 1, date: new Date().toISOString().slice(0, 10) });
  const good = { kind: "skill-new", title: `Migration dry run (${cid})`, why: "the migration dry run recurs", confidence: 0.8, evidence: ["the migration keeps failing without the dry run"], target: "migration-dry-run", body: `---\nname: migration-dry-run\ndescription: Use when applying a database migration to production\n${lines.join("\n")}\n---\n\n# Migration dry run\n\nRun the dry run before applying a migration.\n` };
  const bad = { ...good, title: `Migration dry run too (${cid})`, target: "migration-dry-run-two", body: good.body.replace(/version: 1\n/, "").replace("migration-dry-run", "migration-dry-run-two") };
  const line = await submitTool({ cwd: w.project, args: { brief_id: id, proposals: [good, bad] } });
  const saved = listProposals(w.project).filter((p) => p.kind === "skill-new");
  assert.equal(saved.length, 1, line);
  assert.match(line, /version/, "the one without the front matter is skipped with the reason");
  // Apply needs the user's review token, which only the seams give (not inside an agent's shell): the rest runs where it can.
  const token = await realToken().catch(() => null);
  if (!token) return t.skip("no review token here (agent shell): the matrix runs the apply");
  const r = await applyProposal(w.project, saved[0].id, { token, scope: "project" });
  assert.ok(r.ok, JSON.stringify(r));
  assert.match(r.text, new RegExp(`Provenance: ${cid}, ${items} items over ${sessions} sessions \\(local evidence only\\)`));
  const file = path.join(w.project, ".claude", "skills", "migration-dry-run", "SKILL.md");
  const written = fs.readFileSync(file, "utf8");
  assert.deepEqual(parseProvenance(written), { version: 1, cluster: cid, items: Number(items), sessions: Number(sessions), date: new Date().toISOString().slice(0, 10) });
});

test("afterApply: the review line gains the provenance sentence for an evolve-origin skill, and nothing for another", async () => {
  const w = await evolveWorld();
  worlds.push(w);
  const { packProjectKey } = await import("../src/packs/project-key.mjs");
  const { writeEvidence } = await import("../src/packs/evolve/evidence-store.mjs");
  const { runAfterApply } = await import("../src/wrapup/apply.mjs");
  packProjectKey(w.project, { create: true });
  assert.equal(writeEvidence(w.project, { session: "s", clusters: [{ id: "ev-0a0b0c0d", size: 4, sessions: 2, files: [], filesFrom: "none" }] }), true);
  const ctx = (p) => ({ cwd: w.project, env: process.env, p });
  const a = await runAfterApply(ctx({ kind: "skill-new", title: "From ev-0a0b0c0d", why: "", body: "x" }), { ok: true, text: "Applied." });
  assert.match(a.text, /^Applied\. Provenance: ev-0a0b0c0d, 4 items over 2 sessions \(local evidence only\)\.$/);
  const b = await runAfterApply(ctx({ kind: "skill-new", title: "Ordinary", why: "", body: "x" }), { ok: true, text: "Applied." });
  assert.equal(b.text, "Applied.");
  const c = await runAfterApply(ctx({ kind: "learning", title: "ev-0a0b0c0d", why: "", text: "x" }), { ok: true, text: "Applied." });
  assert.equal(c.text, "Applied.", "only the skill kinds");
});

test("a change to an existing skill through the real submit: it must raise version and carry the cluster", async () => {
  const w = await evolveWorld();
  worlds.push(w);
  w.migrationCluster(["src/db/migrate.mjs"]);
  const dir = path.join(w.project, ".claude", "skills", "release-notes");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), "---\nname: release-notes\ndescription: Write release notes\nversion: 1\n---\n\n# Notes\n\nWrite them.\n");
  const transcript = writeTranscript(w, "t-upd", [user("the migration keeps failing without the dry run, run the dry run first"), assistant("ok")]);
  updateSession(w.project, "upd-1", (s) => ({ ...s, cwd: w.project, transcript, typed: 3, corrections: 0, started: Date.now() - 60_000, status: "blocked" }));
  const text = await briefTool({ cwd: w.project, session: "upd-1" });
  const id = /^brief_id: (\S+)/m.exec(text)[1];
  const [, cid, items, sessions] = /cluster (ev-[0-9a-f]{8}): (\d+) items in (\d+) sessions/.exec(text);
  const upd = (n, neu) => ({ kind: "skill-update", title: `Notes ${n} (${cid})`, why: "recurs", confidence: 0.7, evidence: ["the migration keeps failing without the dry run"], target: "release-notes", edits: [{ old: "version: 1\n", new: neu }] });
  const goodNew = `version: 2\nmetadata:\n  evolve-cluster: ${cid}\n  evolve-items: ${items}\n  evolve-sessions: ${sessions}\n  evolve-date: 2026-12-10\n`;
  const line = await submitTool({ cwd: w.project, args: { brief_id: id, proposals: [upd(1, "version: 1\n"), upd(2, goodNew)] } });
  const saved = listProposals(w.project).filter((p) => p.kind === "skill-update" && p.status !== "superseded");
  assert.equal(saved.length, 1, line);
  assert.match(saved[0].title, /Notes 2/);
  assert.match(line, /raises `version`|go up/);
});
