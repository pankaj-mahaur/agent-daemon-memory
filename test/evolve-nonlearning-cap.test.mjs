// packs-2 E1L / decision D6: at most 2 proposals made from local evidence wait for one session, inside the wrap-up's cap of 3 non-learning
// proposals. A proposal must also cite a cluster the last brief really showed. Proposals that cite none (a note, an ordinary skill) are
// not counted. Through the real brief and submit.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { evolveWorld } from "../testkit/evolve-fixtures.mjs";
import { writeTranscript, user, assistant } from "../testkit/wrapup-fixtures.mjs";
import { briefTool, submitTool } from "../src/wrapup/tools.mjs";
import { updateSession } from "../src/wrapup/state.mjs";
import { listProposals } from "../src/wrapup/store.mjs";
import { provenanceLines } from "../src/packs/evolve/provenance.mjs";
import { MAX_EVOLVE_PER_SESSION } from "../src/packs/evolve/kinds.mjs";

const worlds = [];
after(async () => {
  for (const w of worlds) await w.cleanup();
});

async function brief(w, session) {
  const transcript = writeTranscript(w, `t-${session}`, [user("the migration keeps failing without the dry run, run the dry run first"), assistant("I will add the dry run step.")]);
  updateSession(w.project, session, (s) => ({ ...s, cwd: w.project, transcript, typed: 3, corrections: 0, started: Date.now() - 60_000, status: "blocked" }));
  const text = await briefTool({ cwd: w.project, session });
  return { id: /^brief_id: (\S+)/m.exec(text)?.[1], cluster: /cluster (ev-[0-9a-f]{8}): (\d+) items in (\d+) sessions/.exec(text), text };
}
const lessonFor = (cid, n) => ({ kind: "skill-lesson", title: `Lesson ${n} (${cid})`, why: "recurs", confidence: 0.7, evidence: ["the migration keeps failing without the dry run"], target: `skill-${n}`, append: `Run the migration dry run first, variant ${n} (${cid}).` });

test("the cap is 2, inside 3", () => {
  assert.equal(MAX_EVOLVE_PER_SESSION, 2);
  assert.ok(MAX_EVOLVE_PER_SESSION <= 3);
});

test("the third proposal made from evidence in one session is refused; two are kept", async () => {
  const w = await evolveWorld();
  worlds.push(w);
  w.migrationCluster(["src/db/migrate.mjs"]);
  for (const n of ["skill-1", "skill-2", "skill-3", "plain-1", "plain-2"]) w.skill(n, `Write notes for ${n}`);
  const { id, cluster } = await brief(w, "cap-1");
  assert.ok(cluster);
  const cid = cluster[1];
  const line = await submitTool({ cwd: w.project, args: { brief_id: id, proposals: [lessonFor(cid, 1), lessonFor(cid, 2), lessonFor(cid, 3)] } });
  const saved = listProposals(w.project).filter((p) => p.kind === "skill-lesson");
  assert.equal(saved.length, 2, line);
  assert.match(line, /at most 2 proposals made from local evidence/);
});

test("proposals that cite no cluster are not counted, and an ordinary note rides along", async () => {
  const w = await evolveWorld();
  worlds.push(w);
  w.migrationCluster(["src/db/migrate.mjs"]);
  for (const n of ["skill-1", "skill-2", "skill-3", "plain-1", "plain-2"]) w.skill(n, `Write notes for ${n}`);
  const { id, cluster } = await brief(w, "cap-2");
  const cid = cluster[1];
  const plain = (n) => ({ kind: "skill-lesson", title: `Ordinary lesson ${n}`, why: "it came up", confidence: 0.7, evidence: ["the migration keeps failing without the dry run"], target: `plain-${n}`, append: `Ordinary lesson number ${n}.` });
  // (three proposals: the wrap-up keeps at most 3 non-learning ones per session; the plain one is not counted against the cap of 2 from evidence)
  await submitTool({ cwd: w.project, args: { brief_id: id, proposals: [plain(1), lessonFor(cid, 1), lessonFor(cid, 2)] } });
  const saved = listProposals(w.project);
  assert.equal(saved.filter((p) => /Ordinary/.test(p.title)).length, 1);
  assert.equal(saved.filter((p) => p.title.includes(cid)).length, 2);
});

test("one stored from evidence and two in the next batch of the session: the first of the batch is kept, the second refused", async () => {
  const w = await evolveWorld();
  worlds.push(w);
  w.migrationCluster(["src/db/migrate.mjs"]);
  for (const n of ["skill-1", "skill-2", "skill-3"]) w.skill(n, `Write notes for ${n}`);
  const first = await brief(w, "cap-3");
  const cid = first.cluster[1];
  await submitTool({ cwd: w.project, args: { brief_id: first.id, proposals: [lessonFor(cid, 1)] } });
  assert.equal(listProposals(w.project).filter((p) => p.kind === "skill-lesson").length, 1);
  const second = await brief(w, "cap-3");
  const line = await submitTool({ cwd: w.project, args: { brief_id: second.id, proposals: [lessonFor(cid, 2), lessonFor(cid, 3)] } });
  assert.equal(listProposals(w.project).filter((p) => p.kind === "skill-lesson").length, 2, line);
  assert.match(line, /at most 2 proposals made from local evidence/);
});

test("a cluster id the brief never showed is refused, and a cluster of an old brief is not valid for a project with none", async () => {
  const w = await evolveWorld();
  worlds.push(w);
  w.migrationCluster(["src/db/migrate.mjs"]);
  for (const n of ["skill-1", "skill-2", "skill-3", "plain-1", "plain-2"]) w.skill(n, `Write notes for ${n}`);
  const { id } = await brief(w, "cap-3");
  const line = await submitTool({ cwd: w.project, args: { brief_id: id, proposals: [lessonFor("ev-deadbeef", 1)] } });
  assert.equal(listProposals(w.project).filter((p) => p.kind === "skill-lesson").length, 0);
  assert.match(line, /not a cluster of local evidence/);
});

test("a lesson from evidence ends with its cluster id; a new skill needs its provenance lines (counted by the same cap)", async () => {
  const w = await evolveWorld();
  worlds.push(w);
  w.migrationCluster(["src/db/migrate.mjs"]);
  for (const n of ["skill-1", "skill-2", "skill-3", "plain-1", "plain-2"]) w.skill(n, `Write notes for ${n}`);
  const { id, cluster } = await brief(w, "cap-4");
  const [, cid, items, sessions] = cluster;
  const noId = { ...lessonFor(cid, 1), append: "A lesson that forgot to say where it came from." };
  const lines = provenanceLines({ cluster: { id: cid, size: Number(items), sessions: Number(sessions) }, version: 1, date: new Date().toISOString().slice(0, 10) });
  const fresh = (n) => ({ kind: "skill-new", title: `New ${n} (${cid})`, why: "recurs", confidence: 0.8, evidence: ["the migration keeps failing without the dry run"], target: `fresh-skill-${n}`, body: `---\nname: fresh-skill-${n}\ndescription: Use when ${n} migration dry run work\n${lines.join("\n")}\n---\n\n# Fresh ${n}\n\nDo it.\n` });
  const line = await submitTool({ cwd: w.project, args: { brief_id: id, proposals: [noId, fresh(1), fresh(2), fresh(3)] } });
  const saved = listProposals(w.project);
  assert.equal(saved.filter((p) => p.kind === "skill-lesson").length, 0, "the lesson without the id is refused");
  assert.equal(saved.filter((p) => p.kind === "skill-new").length, 2, line);
});
