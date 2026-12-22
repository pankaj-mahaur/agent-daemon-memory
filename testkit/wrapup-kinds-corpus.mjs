// A corpus of proposals for every wrap-up kind, run through the pure parts of the kind-specific code (validation, the content
// screen, the review lines, target resolution against a temp project, the target's base and diff). `snapshot(srcRoot)` loads
// the modules from `<srcRoot>/src` and returns plain JSON. test/wrapup-kind-differential.test.mjs compares the current tree with
// test/fixtures/wrapup/kinds-golden.json, which was generated from the tree BEFORE the kind registry (commit 2740b57), so a
// refactor of the kind switches that changes any answer fails it. Regenerate only for a change that is meant to move an answer:
//   node testkit/wrapup-kinds-corpus.mjs <srcRoot> > test/fixtures/wrapup/kinds-golden.json   (inside the real-home sandbox)
// Left out on purpose: anything that registers the project (memory-file's target, the view with a cwd), so no store is touched.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const fm = (extra = "") => `---\nname: nsk\ndescription: does things\n${extra}---\nbody\n`;
const base = { title: "A title here", why: "because", confidence: 0.8, evidence: ["a literal quote from the session", "x"] };
export const CORPUS = [
  { kind: "skill-new", target: "nsk", body: fm() },
  { kind: "skill-new", target: "nsk", body: fm("allowed-tools: Bash\nhooks:\n  PreToolUse:\n") },
  { kind: "skill-new", target: "Bad Name", body: fm() },
  { kind: "skill-new", target: "nsk" },
  { kind: "skill-update", target: "alpha", edits: [{ old: "body text", new: "changed text" }] },
  { kind: "skill-update", target: "alpha", edits: [{ old: "body text", new: "allowed-tools: Bash" }] },
  { kind: "skill-update", target: "alpha", append: "more" },
  { kind: "skill-update", target: "missing", append: "more" },
  { kind: "skill-update", target: "alpha" },
  { kind: "skill-lesson", target: "alpha", append: "- a lesson learned" },
  { kind: "skill-lesson", target: "alpha", append: "a", edits: [{ old: "a", new: "b" }] },
  { kind: "doc-update", target: "docs/guide.md", edits: [{ old: "hello", new: "bye" }] },
  { kind: "doc-update", target: "docs/guide.md", append: "tail" },
  { kind: "doc-update", target: "docs/none.md", append: "tail" },
  { kind: "doc-new", target: "docs/fresh.md", body: "# fresh\n\ntext\n" },
  { kind: "doc-new", target: "docs/guide.md", body: "# Guide\n\nmore\n" },
  { kind: "doc-new", target: "src/x.md", body: "x" },
  { kind: "learning", text: "a lasting sentence here", type: "gotcha" },
  { kind: "learning", text: "a lasting sentence here", type: "nonsense" },
  { kind: "learning", text: "short" },
  // The handoff kind is the v2 notes body (packs/handoff/kind.mjs); a free-text body is refused (the next two cases).
  { kind: "handoff", body: '{"next_action":"state, next, files"}' },
  { kind: "handoff", body: "state, next, files" },
  { kind: "handoff" },
  { kind: "handoff", body: "x".repeat(300000) },
  { kind: "handoff", body: '{"next_action":"state"}', target: "ignored" },
  { kind: "test-gap", text: "the parser is untested" },
  { kind: "skill-retire", target: "alpha" },
  { kind: "skill-retire", target: "ghost" },
  { kind: "rule-suggest", target: "CLAUDE.md", text: "Always run the tests first" },
  { kind: "rule-suggest", target: "nowhere", text: "Always run the tests first" },
  { kind: "rule-suggest", text: "line one\nline two ok" },
  { kind: "rule-suggest", text: "# heading rule" },
  { kind: "memory-file", text: "the build needs node 22", type: "constraint" },
  { kind: "memory-file", text: "the build needs node 22", type: "x" },
  { kind: "recurring-mistake", target: "12", text: "forgetting to rebuild" },
  { kind: "recurring-mistake", target: "#x", text: "forgetting to rebuild" },
  { kind: "memory-stale", target: 7, text: "no longer true after the change" },
  { kind: "backlog-item", text: "later:   add   a thing" },
  { kind: "eval-case", target: "case-one", input: "ask", expected: "answer" },
  { kind: "eval-case", target: "Bad", input: "ask", expected: "answer" },
  { kind: "eval-case", target: "case-one", input: "ask" },
  { kind: "setup-hint", text: "add node_modules to ignore" },
  { kind: "guard-rule", text: "hello there world" },
  { kind: "correction", text: "hello there world" },
  { kind: "nope", text: "hello there world" },
  { kind: "learning" },
].map((c) => ({ ...base, ...c }));
CORPUS.push(null, [], "x");

export async function snapshot(root) {
  const imp = (p) => import(pathToFileURL(path.join(root, "src", p)).href);
  const [schema, kinds, screen, review, submit, targets] = await Promise.all(["wrapup/schema.mjs", "wrapup/kinds.mjs", "wrapup/screen.mjs", "wrapup/review.mjs", "wrapup/submit.mjs", "wrapup/targets.mjs"].map(imp));
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "kinds-corpus-")));
  try {
    const proj = path.join(tmp, "proj");
    fs.mkdirSync(path.join(proj, ".claude/skills/alpha"), { recursive: true });
    fs.mkdirSync(path.join(proj, "docs"), { recursive: true });
    fs.writeFileSync(path.join(proj, ".claude/skills/alpha/SKILL.md"), "---\nname: alpha\ndescription: Use when alpha things happen and betas appear\n---\n# Alpha\nbody text here\n");
    fs.writeFileSync(path.join(proj, "docs/guide.md"), "# Guide\n\nhello\n");
    fs.writeFileSync(path.join(proj, "CLAUDE.md"), "# rules\n\n- one rule\n");
    // (a later part's pack policy on a kind is not an answer of the kind's own code: the evolve pack's retire rule is left out of this snapshot)
    if (typeof kinds.dropAugmentsForTest === "function" && process.env.NODE_TEST_CONTEXT) kinds.dropAugmentsForTest("evolve", "skill-retire");
    const env = { ...process.env, HOME: tmp, USERPROFILE: tmp, CLAUDE_CONFIG_DIR: path.join(tmp, ".claude") };
    const OLD = ["tier", "family", "needs", "label", "appendOnly", "noSupersede", "refTarget"];
    const out = {
      names: [...kinds.KIND_NAMES],
      notBuilt: [...kinds.NOT_BUILT],
      rows: Object.fromEntries(Object.entries(kinds.KINDS).map(([k, v]) => [k, Object.fromEntries(OLD.filter((o) => o in v).map((o) => [o, v[o]]))])),
      schemaText: schema.SCHEMA_TEXT,
    };
    out.validate = CORPUS.map((c) => schema.validateProposal(c));
    const valid = out.validate.filter((v) => v.ok).map((v) => v.p);
    const inv = [{ name: "alpha", scope: "project", file: path.join(proj, ".claude/skills/alpha/SKILL.md") }];
    const notes = new Map([[12, { id: 12, count: 3, text: "note text", sha: "abc" }], [7, { id: 7, count: 1, text: "stale note", sha: "def" }]]);
    const settle = (fn) => {
      try {
        return fn();
      } catch (e) {
        return `ERR ${String(e.message).slice(0, 100)}`;
      }
    };
    out.flags = valid.map((p) => screen.contentFlags(p));
    out.risks = valid.map((p) => screen.skillRisks(p));
    out.detail = valid.map((p) => review.detail(p));
    out.view = valid.map((p) => settle(() => review.viewText(p)));
    // memory-file resolves through the project registry (a store write): not in the corpus of this snapshot.
    const files = valid.filter((p) => p.kind !== "memory-file");
    // (a pack's trigger gate stamps its report into a skill change as `gate`: additive data of a later part, not an answer of the kind's own code)
    const unstamped = (r) => (r && r.ok && r.p && "gate" in r.p ? { ...r, p: Object.fromEntries(Object.entries(r.p).filter(([k]) => k !== "gate")) } : r);
    out.resolve = files.map((p) => settle(() => unstamped(submit.resolveTarget({ cwd: proj, p, inv, env, cfg: undefined, notes }))));
    out.base = files.map((p) => settle(() => targets.currentBase(proj, p, env)));
    out.expDiff = files.map((p) => settle(() => targets.expectedDiff(proj, p, env)));
    out.preview = files.map((p) => settle(() => targets.previewAppend(proj, p)));
    out.tier = kinds.KIND_NAMES.map((k) => [kinds.tierOf(k), kinds.batchable(k), kinds.textOnly(k)]);
    out.words = ["notes", "skills", "docs", "rule", "retire", "mistake", "hint", "handoff", "zzz"].map((w) => kinds.kindsOfWord(w));
    // Kinds and fields added after the snapshot are not an answer of the old kinds' code: they are left out, so the rest must still match byte for byte.
    const later = ["rule-retire", "catalog-adopt"];
    out.tier = out.tier.filter((_, i) => !later.includes(out.names[i]));
    out.names = out.names.filter((k) => !later.includes(k));
    for (const k of later) delete out.rows[k];
    out.words = out.words.map((list) => list.filter((k) => !later.includes(k)));
    out.schemaText = out.schemaText
      .replace(later.map((k) => ` | ${k}`).join(""), "")
      .replace(/, "template": "<catalog template id>" \([^)]*\)/, "")
      .split("\n")
      .filter((l) => !later.some((k) => l.startsWith(` ${k}:`)))
      .join("\n")
      .replace(/(\(shown only, never applied\))(?!\})/, "$1}");
    return JSON.parse(JSON.stringify(out).split(tmp).join("<TMP>"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(JSON.stringify(await snapshot(path.resolve(process.argv[2])), null, 1) + "\n");
}
