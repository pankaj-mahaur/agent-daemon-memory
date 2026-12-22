#!/usr/bin/env node
// Mutation check for the catalog rules: break one condition of each rule in turn and run that rule's
// test. Every mutant must be killed (the test fails); prints the survivors and exits 1 on any.
//
//   node scripts/catalog-rules-mutation.mjs [CK-41 ...]   only these rules
//   node scripts/catalog-rules-mutation.mjs --check       only that every anchor is found once
// It works on a copy under the temp folder: src/ is never mutated in place.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const F = "lint-files.mjs";
const M = "lint-meta.mjs";
const T = "lint-text.mjs";
const G = "lint-graph.mjs";
const R = "recipe.mjs";
const L = "lint-later.mjs";
const S = "schema.mjs";
const B = "build.mjs";

/** [rule, file under src/catalog/build, text to find, text to put] */
export const MUTANTS = [
  ["CK-01", F, 'i.extra.filter((n) => !n.startsWith("references/"))', "i.extra.filter(() => false)"],
  ["CK-02", F, "text.length > 12000", "text.length > 13000"],
  ["CK-03", F, '...pick(ctx.tree.findings, "CK-03"),', ""],
  ["CK-04", F, 'if (/[ \\t]+$/m.test(text)) add("trailing space");', ""],
  ["CK-05", F, '"CK-05": eachFile((name, bytes, add) => {', '"CK-05": eachFile((name, bytes, add) => { return;'],
  ["CK-06", F, 'meta.toString("utf8").length > 6000', 'meta.toString("utf8").length > 60000'],
  ["CK-10", B, 'if (meta.id !== id) add("CK-10"', 'if (false) add("CK-10"'],
  ["CK-11", F, "if (RESERVED.includes(id) || Object.hasOwn(ctx.tree.shippedNames.names, id))", "if (false)"],
  ["CK-12", F, "v\\d+|old", "old"],
  ["CK-13", B, 'seen.has(id) ? add("CK-13"', 'false ? add("CK-13"'],
  ["CK-20", S, 'add("CK-20", `unknown key ${k}${at ? ` in ${at}` : ""}`);', "undefined;"],
  ["CK-21", S, 'if (v[k] === undefined) add("CK-21"', 'if (false) add("CK-21"'],
  ["CK-22", S, 'if (v.length < min || v.length > max) add("CK-22"', 'if (v.length < min) add("CK-22"'],
  ["CK-23", S, "if (/[^\\x20-\\x7e]/.test(s))", "if (false)"],
  ["CK-24", S, "!deliveriesOf(kind).includes(meta.delivery)", "false"],
  ["CK-25", S, "if (last && last.v !== meta.version)", "if (false)"],
  ["CK-31", B, "else if (!Object.hasOwn(subs, meta.sub))", "else if (false)"],
  ["CK-32", M, "if (!arr(ctx.tree.vocab[key]).includes(v))", "if (false)"],
  ["CK-33", M, "if (c === meta.category)", "if (false)"],
  ["CK-34", "caps.mjs", "n > LIMITS.itemsPerSub)", "n > LIMITS.itemsPerSub + 1)"],
  ["CK-35", M, ".filter((name) => !live.has(name))", ".filter(() => false)"],
  ["CK-36", M, 'if (tags.scope === "generic" && real.length)', "if (false)"],
  ["CK-37", M, 'if (Object.hasOwn(meta, "serve"))', "if (false)"],
  ["CK-40", T, "if (!allowed.includes(key))", "if (false)"],
  ["CK-41", T, "if (!ok(text))", "if (false)"],
  ["CK-42", T, "if (i < 0) add(`## ${title} is missing`);", "if (i < 0) continue;"],
  ["CK-43", T, "item.itemMd?.length > cap", "item.itemMd?.length > cap + 100"],
  ["CK-44", T, "if (fencesOf(text).some((f) => SHELL_FENCE.test(f.info)))", "if (false)"],
  ["CK-45", T, "else if (!arr(item.meta.params).includes(name))", "else if (false)"],
  ["CK-46", T, 'hit.rule !== "allowed-tools"', 'hit.rule !== "allowed-tools" && hit.rule !== "push"'],
  ["CK-47", T, "HIDDEN_CHARS.source", "/(?!)/.source"],
  ["CK-48", T, "all[0].rows > 40", "all[0].rows > 41"],
  ["CK-49", T, "if (!/^.{1,90}?\\. Use when .+\\./.test(summary))", "if (false)"],
  ["CK-50", G, 'if (t.kind === "item" && !declared.has(t.name))', "if (false)"],
  ["CK-51", B, 'if (!ids.has(to)) add("CK-51"', 'if (false) add("CK-51"'],
  ["CK-52", G, "!arr(ctx.byId.get(s.id).meta.siblings).some((x) => obj(x).id === id)", "false"],
  ["CK-53", G, 'if (!(item.itemMd ?? "").includes(', 'if (false && !(item.itemMd ?? "").includes('],
  ["CK-54", G, 'else if (to.status === "retired" ||', 'else if (to.status === "gone" ||'],
  ["CK-55", T, 'if (l.kind !== "fence" || l.info !== "print")', "if (false)"],
  ["CK-60", T, "for (const f of ctx.options.scanText(name, text)) hits.push", "for (const f of []) hits.push"],
  ["CK-61", T, 'if (f.rule === "private-term") hits.set(', 'if (false) hits.set('],
  ["CK-62", T, "OTHER_HOSTS.some(", "[].some("],
  ["CK-63", T, "/^\\s*catalog item /im", "/(?!)/"],
  ["CK-64", T, "for (const key of POWERS)", "for (const key of [])"],
  ["CK-65", T, "else if (!declared.some(", "else if (false && !declared.some("],
  ["CK-66", T, "findSecrets(text).map", "[].map"],
  ["CK-67", T, 'if (!["generic", "stack", "field"].includes(tags.scope))', "if (false)"],
  ["CK-68", T, "if (!arr(obj(meta.links).requires).includes(need))", "if (false)"],
  ["CK-70", M, 'if (p.origin !== "third-party" && !arr(p.lineage).length)', "if (false)"],
  ["CK-72", "notices.mjs", 'else findings.push({ rule: "CK-72"', 'else void ({ rule: "CK-72"'],
  ["CK-73", M, 'if (p.origin === "adapted" && !(', "if (false && !("],
  ["CK-74", M, "!(p.parents >= 2)", "!(p.parents >= 1)"],
  ["CK-75", M, "if (have !== ctx.notices.text)", "if (false)"],
  ["CK-80", M, 'if (ctx.options.release) add("a release build holds no proposed item");', ""],
  ["CK-81", M, "if (seen.has(at)) return add(`replaced_by loops at ${at}`);", "if (seen.has(at)) return undefined;"],
  ["CK-82", M, "days(since, until) < 90", "days(since, until) < 89"],
  ["CK-83", "lock.mjs", "now.sha !== then.sha && now.version <= then.version", "false"],
  ["CK-84", M, '"catalog.lock.json", "INDEX.md"]', '"catalog.lock.json"]'],
  ["CK-85", M, "!again?.get(name)?.equals(bytes)", "false"],
  ["CK-86", M, "if (str(last.date) > ctx.today)", "if (false)"],
  ["CK-87", M, 'return state === "stale" || state === "lapsed"', 'return state === "lapsed"'],
  ["CK-88", M, "(cases !== 20 || !(obj(m.eval).tier_reached >= 1))", "(!(obj(m.eval).tier_reached >= 1))"],
  ["CK-89", M, "while (to !== null && !live(to)) {", "while (false) {"],
  ["CK-90", L, "if (d < 0.45) continue;", "if (d < 0.95) continue;"],
  ["CK-91", L, "got[3] < near", "got[3] < 0"],
  ["CK-92", L, "gate < floor :", "gate < floor - 0.05 :"],
  ["CK-93", "caps.mjs", "files.get(name).length, LIMITS.shardBytes", "files.get(name).length, LIMITS.shardBytes * 2"],
  ["CK-94", G, "for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i)))", "for (const id of [])"],
  ["CK-95", L, "if (!ctx.lock || tree !== ctx.lock.tree_sha)", "if (!ctx.lock)"],
  ["CK-96", L, "arr(ctx.options.flowsHits(", "arr(0 && ctx.options.flowsHits("],
  ["CK-97", L, "return out === golden ?", "return true ?"],
  ["CK-98", T, "!arr(item.meta.needs).includes(need)) add(`the text", "false) add(`the text"],
  ["CK-99", L, "NEEDS.filter((n) => !h.needs?.[n])", "NEEDS.filter(() => false)"],
  ["CK-100", R, "if (!table.stagnation && !/\\bstagnation\\b/i.test(stop))", "if (false)"],
  ["CK-101", R, "if (cost > perRun)", "if (cost > perRun + 1)"],
  ["CK-102", R, "if (!m || !known.roles.has(m[1]))", "if (!m)"],
  ["CK-103", R, "!TIERS.includes(m[3].trim())", "false"],
  ["CK-104", R, 'if (!(has("plan") || has("part")) || !has("per-action"))', "if (false)"],
  ["CK-105", R, 'if (isolation && !["none", "workspace"].includes(isolation))', "if (false)"],
  ["CK-106", R, "!(known.templates.has(id) || known.templates.has(fallback))", "false"],
  ["CK-107", R, '/i.test(body)) add("CK-107"', '/i.test("")) add("CK-107"'],
  ["CK-108", R, 'capOf(caps, "wave") > 3', 'capOf(caps, "wave") > 4'],
  ["CK-110", G, "return path.slice(at).forEach((x) => found.add(x));", "return undefined;"],
  ["CK-111", G, "if (later(to.since, meta.since))", "if (false)"],
  ["CK-112", G, 'ctx.byId.get(hub)?.meta.status !== "accepted"', "false"],
  ["CK-113", G, "journey(b) && phaseOrder(b, add, ctx)", "false && phaseOrder(b, add, ctx)"],
  ["CK-114", G, "!Object.hasOwn(obj(released.items), m.id) && !m.optional", "false"],
  ["CK-115", G, "const bad = (id) => folded(id) || gated(ctx.byId.get(id));", "const bad = (id) => folded(id);"],
  ["CK-116", G, "< Math.min(...own) - 1)", "< Math.min(...own) - 2)"],
  ["CK-117", G, "if (!/wrap-up/.test(", "if (false && !/wrap-up/.test("],
  ["CK-118", G, "if (overlay(id))", "if (false)"],
  ["CK-119", G, "JSON.stringify(want) === JSON.stringify(steps) ?", "true ?"],
  ["CK-120", G, "!/^use\\b.*\\b(when|for)\\b/i.test(str(s.note)) ||", "false ||"],
  ["CK-121", G, '?.meta.status !== "accepted").map(', '?.meta.status === "never").map('],
  // One mutant per further condition of a rule, against its row in MORE.
  ["CK-02", F, "refs.length > 6", "refs.length > 7"],
  ["CK-42", T, "cards.length < 2 ||", "cards.length < 1 ||"],
  ["CK-42", T, "|| cards.length > 3", "|| cards.length > 4"],
  ["CK-43", T, "if (refs > 60000)", "if (refs > 61000)"],
  ["CK-48", T, "note.length > IMPORT_LIMITS.chars", "note.length > 9000"],
  ["CK-48", T, 'else if (screenPrompt(note, { userWords: false }).flags.length || screenLearning({ text: note, evidence_quote: "", tags: [] }).verdict !== "clean")', "else if (false)"],
  ["CK-55", T, "if (count > 3)", "if (count > 4)"],
  ["CK-63", T, "|\\\\.(?=\\\\S)", ""],
  ["CK-63", T, "|(?<![\\\\w-])(?:${INSTRUCTION_FILES})\\\\b", ""],
  ["CK-68", T, 'meta.tier !== "experimental"', "false"],
  ["CK-80", M, 'add("a released item cannot go back to proposed")', "undefined"],
  ["CK-87", M, "behind * 20 > accepted.length", "behind * 19 > accepted.length"],
  ["CK-89", M, 'x && x.status !== "retired"', "x"],
  ["CK-89", B, "ids.has(id) || bundleIds.has(id)", "ids.has(id)"],
  ["CK-94", G, "if (typed > 15)", "if (typed > 16)"],
  ["CK-94", G, "if (members.length > 24)", "if (members.length > 25)"],
  ["CK-94", G, "if (listed > budget)", "if (false)"],
  ["CK-94", G, "&& !m.optional) add(`gated member", "&& false) add(`gated member"],
  ["CK-94", G, "if (!ids.includes(step.member))", "if (false)"],
  ["CK-94", G, "if (!str(step.stop))", "if (false)"],
  ["CK-94", G, "if (step.n !== i + 1)", "if (false)"],
  ["CK-94", S, '{ max: 12, rule: "CK-94" }', '{ max: 13, rule: "CK-94" }'],
  ["CK-94", S, 'if (bundle?.steps !== undefined && !bundle.form?.includes?.("journey"))', "if (false)"],
  ["CK-101", R, "if (perRun > ceiling &&", "if (false &&"],
  ["CK-104", R, "if (!gate) add", "if (false) add"],
  ["CK-104", R, "const writes = /\\bimplementers?\\b/i.test(", "const writes = /(?!)/.test("],
  ["CK-104", R, '(isolation === "workspace" && !has("hands-off"))', 'isolation === "workspace"'],
  ["CK-104", R, 'has("review") && !has("per-action")', "false"],
  ["CK-105", R, "if (!isolation) add", "if (false) add"],
  ["CK-105", R, "if (/`(?:Write|Edit|MultiEdit|NotebookEdit)`/.test(body))", "if (false)"],
  ["legacy-36", "lint.mjs", "if (!mayWaive(id, rule))", "if (false)"],
  ["legacy-36", "lint.mjs", "else if (base && !arr(base.items?.[id]?.rules).includes(rule))", "else if (false)"],
];

function main(argv) {
  const only = argv.filter((a) => a !== "--check");
  const chosen = MUTANTS.filter(([rule]) => !only.length || only.includes(rule));
  const source = (file) => fs.readFileSync(path.join(REPO, "src", "catalog", "build", file), "utf8");
  const lost = chosen.filter(([, file, from]) => source(file).split(from).length !== 2).map(([rule, , from]) => `${rule}: ${from}`);
  if (lost.length || argv.includes("--check")) {
    console.log(lost.length ? `anchors missing or not unique:\n  ${lost.join("\n  ")}` : `${chosen.length} anchors found`);
    return lost.length ? 1 : 0;
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ad-catalog-mutation-"));
  try {
    for (const rel of ["package.json", "package/package.json", "src", "flows", "scripts", "testkit", "test/catalog-rules.test.mjs", "test/fixtures/catalog", "catalog"]) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.cpSync(path.join(REPO, rel), path.join(root, rel), { recursive: true });
    }
    fs.symlinkSync(path.join(REPO, "node_modules"), path.join(root, "node_modules"), "junction");
    const survivors = [];
    for (const [rule, file, from, to] of chosen) {
      const target = path.join(root, "src", "catalog", "build", file);
      const original = fs.readFileSync(target, "utf8");
      fs.writeFileSync(target, original.replace(from, () => to));
      const env = { ...process.env };
      delete env.NODE_TEST_CONTEXT;
      const r = spawnSync(process.execPath, ["--test", "--test-concurrency=1", "--test-reporter=tap", `--test-name-pattern=^${rule}\\b(?!-)`, "test/catalog-rules.test.mjs"], { cwd: root, env, encoding: "utf8", timeout: 60000 });
      fs.writeFileSync(target, original);
      const failed = Number(/^# fail (\d+)/m.exec(r.stdout)?.[1] ?? 0);
      if (!failed) survivors.push(`${rule}: ${from} -> ${to}`);
    }
    console.log(`${chosen.length} mutants, ${chosen.length - survivors.length} killed, ${survivors.length} survived`);
    for (const s of survivors) console.log(`  survived ${s}`);
    return survivors.length ? 1 : 0;
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

process.exitCode = main(process.argv.slice(2));
