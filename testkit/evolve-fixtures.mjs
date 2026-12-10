// Fixtures for the evolve pack's local-evidence tests (packs-2 E1L): a wrap-up world (testkit/wrapup-fixtures: a temp home, a project folder,
// an ad root), an episodic database with accepted learnings, saved briefs with their `touched` lists, verify evidence files and a skills folder.
// Nothing here reaches the real home: makeWorld points HOME and AD_ROOT at the temp folder.
import fs from "node:fs";
import path from "node:path";
import { makeWorld } from "./wrapup-fixtures.mjs";

export const DAY = 86_400_000;
export const NOW = Date.now();

/** Three phrasings of one lesson per topic: close enough to cluster, different enough to be real. */
export const MIGRATION_TEXTS = [
  "always run the database migration dry run before applying the migration to production",
  "run the migration dry run first: the migration to production failed without the database check",
  "the database migration needs a dry run before production, check the migration order",
];

export async function evolveWorld({ prefix = "ad-evolve-" } = {}) {
  const world = makeWorld({ prefix });
  const ep = await import("../src/memory/episodic.mjs");
  ep.closeDb?.(); // the shared handle belongs to the previous world (its AD_ROOT): the next db() opens this one's
  const { open } = await import("../src/memory/sqlite.mjs");
  const handle = await open({ dbPath: path.join(world.root, "episodic.db") });
  const slug = ep.projectSlug(world.project);
  let n = 0;
  const sqlTime = (ms) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
  /** One accepted learning: text, session id, days ago, tags (an array: the file tags live here), category. */
  const known = new Set();
  const learning = (text, session, daysAgo = 1, tags = null, category = "pattern") => {
    // learnings.session_id is a foreign key into sessions
    if (session && !known.has(session)) {
      handle.run("INSERT INTO sessions (id, project_path, project_slug, started_at) VALUES (?, ?, ?, ?)", [session, world.project, slug, new Date(NOW - daysAgo * DAY).toISOString()]);
      known.add(session);
    }
    const id = Number(
      handle.run(
        "INSERT INTO learnings (project_slug, session_id, category, text, confidence, status, content_hash, accepted_by, accepted_at, tags, created_at) VALUES (?, ?, ?, ?, 0.8, 'active', ?, 'review', ?, ?, ?)",
        [slug, session, category, text, `h-${++n}-${text.slice(0, 20)}`, sqlTime(NOW), tags ? JSON.stringify(tags) : null, sqlTime(NOW - daysAgo * DAY)],
      ).lastInsertRowid,
    );
    return id;
  };
  /** The three migration learnings over three sessions; `tags` (an array or null) on the first. */
  const migrationCluster = (tags = null) => MIGRATION_TEXTS.map((t, i) => learning(t, `sess-${i + 1}`, 2 + i * 3, i === 0 ? tags : null));
  /** A saved wrap-up brief with its `touched` list (what `saveBrief` keeps), as the loop leaves it. */
  const savedBrief = async (session, touched) => {
    const { saveBrief } = await import("../src/wrapup/brief.mjs");
    saveBrief(world.project, { id: `b-${session}`, corpus: "", userCorpus: "", touched, others: [] }, { session });
  };
  /** A verify evidence file (verify/evidence.mjs's layout) for a session. */
  const verifyEvidence = async (session, statuses, atMs = NOW - DAY) => {
    const { evidenceDir } = await import("../src/verify/evidence.mjs");
    const dir = evidenceDir(world.project, { env: process.env });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${atMs}-${session}.json`), JSON.stringify({ format: 1, at: atMs, session, results: statuses.map((s) => ({ status: s, counts: s === "fail" ? { failed: 3, passed: 1, total: 4 } : null })) }));
  };
  const skill = (name, description, body = "Body.") => {
    const dir = path.join(world.project, ".claude", "skills", name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`);
  };
  return {
    ...world,
    handle,
    slug,
    keys: [slug],
    learning,
    migrationCluster,
    savedBrief,
    verifyEvidence,
    skill,
    cleanup: async () => {
      try {
        handle.close?.();
      } catch {}
      ep.closeDb?.();
      world.cleanup();
    },
  };
}
