#!/usr/bin/env node
// Measures retrieval over the catalog: the trigger sets, the sibling-steal gate and the query bank
// against the gates of evals/catalog/thresholds.json.
//
//   node scripts/catalog-eval.mjs [--quick]            trigger sets, steals and the frozen rows
//   node scripts/catalog-eval.mjs --full               every split of the bank, and the unserved requests
//   node scripts/catalog-eval.mjs --full --record      and, when all pass, catalog/generated/eval-record.json
//   ... --baseline                                     what was measured, passing or not, in
//                                                      evals/catalog/baseline.json; when all pass, also
//                                                      the ranks in baseline-ranks.json
//   ... --beta-gates                                   a full run that also prints the beta gates to set
//   ... --root <dir>                                   measure another tree
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bankFindings, betaAdvice, gateFailures, gateLines, measure, orphans, parseBank, score } from "../src/catalog/build/eval/bench.mjs";
import { packageVersion } from "../src/catalog/build/build.mjs";
import { loadEvalIndex, searchSha } from "../src/catalog/build/eval/load.mjs";
import { betaFindings } from "../src/catalog/build/lint-later.mjs";
import { search } from "../src/catalog/runtime/search.mjs";
import { goldRanks, needlessExemptions, runTriggers, steals, triggerFindings, weakened } from "../src/catalog/build/eval/triggers.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");

const readText = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") : null);

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** -> { problems, lines, asAccepted, metrics: { split: {...} } }. `composition: false` is for small fixture banks; `version` decides which gates hold. */
export function evaluate(root = ROOT, { full = false, record = false, baseline = false, composition = true, betaGates = false, version = packageVersion(), today = new Date().toISOString().slice(0, 10) } = {}) {
  if ((record || baseline) && !full) throw new Error("--record and --baseline need --full");
  const evals = path.join(root, "evals", "catalog");
  const bankText = readText(path.join(evals, "queries.jsonl"));
  const thresholdsText = readText(path.join(evals, "thresholds.json"));
  if (bankText === null || thresholdsText === null) throw new Error(`${evals} needs queries.jsonl and thresholds.json`);
  const thresholds = JSON.parse(thresholdsText);
  const { index, tree, lock, asAccepted } = loadEvalIndex(path.join(root, "catalog"), { version });

  const bank = parseBank(bankText);
  const heldOut = parseBank(readText(path.join(evals, "heldout.jsonl")) ?? "");
  const problems = bankFindings(bank, tree.items, { composition });
  // Fixture trees of a test may hold items without a set; this catalog may not.
  const withSets = tree.items.filter((i) => i.trigger?.cases);
  problems.push(...triggerFindings(composition ? tree.items : withSets, { bundles: tree.bundles, bank, planned: tree.planned }).map((f) => `${f.id}: ${f.message}`));
  // Rows with unknown ids or a broken shape cannot be measured.
  if (problems.length) return { problems, lines: [], asAccepted, metrics: {} };

  const lines = [`catalog eval: ${index.rows.length} items (${asAccepted} proposed, read as accepted), ${bank.length} bank rows, ${heldOut.length} held out`];
  const triggers = runTriggers(index, withSets);
  for (const t of triggers.filter((r) => !r.ok)) {
    problems.push(`trigger set of ${t.id}: ${t.failed.join("; ")}`);
    // Never the query's text: whoever reworks the item reads this, and tunes on train cases only.
    for (const f of t.failures.filter((x) => x.split === "test" || x.expect === "find")) problems.push(`  ${f.case} -> ${f.top.join(", ") || "no confident match"}`);
  }
  problems.push(...needlessExemptions(withSets, triggers).map((id) => `eval-exempt.json: ${id} passes without it: delete its entry`));
  const exempt = triggers.filter((t) => t.exempt);
  const testCases = triggers.reduce((n, t) => n + t.total, 0);
  const testPassed = triggers.reduce((n, t) => n + t.passed, 0);
  // Find cases apart: a not case passes when the item is simply not found, so the sum hides them.
  const finds = triggers.reduce((n, t) => [n[0] + t.finds.passed, n[1] + t.finds.total], [0, 0]);
  lines.push(`triggers: ${triggers.filter((t) => t.ok && !t.exempt).length} of ${triggers.length} items pass${exempt.length ? `, ${exempt.length} more ${exempt.length === 1 ? "is" : "are"} exempt` : ""}; ${testPassed} of ${testCases} test cases (find ${finds[0]} of ${finds[1]}, not ${testPassed - finds[0]} of ${testCases - finds[1]})`);
  const allFinds = triggers.reduce((n, t) => [n[0] + t.allFinds.passed, n[1] + t.allFinds.total], [0, 0]);
  lines.push(`find cases over both splits: ${allFinds[0]} of ${allFinds[1]}`);
  lines.push(`items that pass only within the first five answers: ${triggers.filter((t) => t.within === 5).length}`);
  for (const t of exempt) lines.push(`${t.id} misses its share, exempt: ${withSets.find((i) => i.id === t.id).exempt} (${t.failed.join("; ")})`);
  for (const t of triggers.filter((r) => r.ok && !r.exempt && r.failed.length)) lines.push(`experimental, reported only: ${t.id}: ${t.failed.join("; ")}`);

  const ranks = goldRanks(index, withSets, bank);
  const before = readText(path.join(evals, "baseline-ranks.json"));
  if (before === null) lines.push("steals: not checked, no baseline-ranks.json");
  else {
    const last = JSON.parse(before);
    problems.push(...weakened(withSets, last.descriptions).map((w) => `description of ${w.id} shares a word with ${w.now} of its ${w.of} find queries (${w.was} at the baseline)`));
    const stolen = steals(ranks, last);
    problems.push(...stolen.map((s) => `${s.by.join(", ")} takes ${s.query} from ${s.from} (rank ${s.was} before, ${s.rank ?? "gone"} now)`));
    lines.push(`steals: ${stolen.length}`);
  }

  const items = new Map(index.rows.map((r) => [r.id, r]));
  const splits = [["dev", bank.filter((r) => r.split === "dev")], ["frozen", bank.filter((r) => r.split === "frozen")], ["heldout", heldOut], ["all", bank]];
  const metrics = {};
  for (const [name, rows] of splits.filter(([name, rows]) => rows.length && (full || name === "frozen"))) {
    const measured = measure(index, rows);
    metrics[name] = score(measured, items);
    const m = metrics[name];
    lines.push(`${name}: hit@1 ${m.hit_at_1}, recall@5 ${m.recall_at_5}, harmful ${m.harmful_sibling_rate}, no-answer ${m.no_answer_precision} (${m.rows} rows; recall@3 ${m.recall_at_3}, @10 ${m.recall_at_10}, wrong first ${m.wrong_first}, missed ${m.miss_empty}, multi ${m.multi_intent_at_5})`);
    problems.push(...gateFailures(m, thresholds, version).map((f) => `${name}: ${f}`));
    if (name === "all") lines.push(`items no query of theirs finds: ${orphans(measured).join(", ") || "none"}`);
  }

  problems.push(...betaFindings(thresholds).map((f) => `thresholds.json: ${f.name}: ${f.message}`));
  lines.push(...gateLines(metrics, thresholds, version));
  if (betaGates) lines.push(...betaAdvice(metrics, thresholds).map((line) => `beta gates: ${line}`));

  // In-domain requests that no item is for: the bank's empty rows are mostly off topic and rate that case too well.
  const unserved = full ? parseBank(readText(path.join(evals, "unserved.jsonl")) ?? "") : [];
  if (unserved.length) {
    const none = unserved.filter((r) => !search(index, { query: r.q }).cards.length).length;
    lines.push(`unserved requests: ${none} of ${unserved.length} answered "no confident match" (${Number((none / unserved.length).toFixed(4))}, reported, not gated)`);
  }

  if (record || baseline) {
    const run = {
      schema: 1,
      date: today,
      passed: !problems.length,
      lock_hash: lock.tree_sha,
      bank_sha: sha(bankText),
      thresholds_sha: sha(thresholdsText),
      search_sha: searchSha(path.join(root, "catalog")),
      items: index.rows.length,
      read_as_accepted: asAccepted,
      triggers: { items: triggers.length, test_cases: testCases, test_passed: testPassed, failing: triggers.filter((t) => !t.ok).map((t) => t.id), exempt: exempt.map((t) => t.id) },
      metrics,
    };
    // The record is the release's proof, so only a pass writes it.
    if (record && !problems.length) writeJson(path.join(root, "catalog", "generated", "eval-record.json"), run);
    if (baseline) writeJson(path.join(evals, "baseline.json"), run);
    // The ranks are what the next run is held to: from a failed run they would take a stolen query as given.
    if (baseline && !problems.length) {
      const slim = Object.fromEntries(Object.entries(ranks.ranks).map(([key, r]) => [key, { gold: r.gold, rank: r.rank }]));
      const descriptions = Object.fromEntries(withSets.map((i) => [i.id, i.meta.description]));
      writeJson(path.join(evals, "baseline-ranks.json"), { schema: 1, items: ranks.items, ranks: slim, descriptions });
    }
  }
  return { problems, lines, asAccepted, metrics };
}

export function main(argv) {
  const o = {};
  let root = ROOT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--quick") o.full = false;
    else if (argv[i] === "--full") o.full = true;
    else if (argv[i] === "--record") o.record = true;
    else if (argv[i] === "--baseline") o.baseline = true;
    else if (argv[i] === "--beta-gates") o.betaGates = o.full = true;
    else if (argv[i] === "--root" && argv[i + 1]) root = path.resolve(argv[++i]);
    else throw new Error(`unknown argument: ${argv[i]}`);
  }
  const { problems, lines } = evaluate(root, o);
  for (const line of [...lines, ...problems]) console.log(line);
  console.log(`catalog eval: ${problems.length ? `FAILED (${problems.length} lines above)` : "passed"}`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`catalog eval: ${e.message}`);
    process.exitCode = 2;
  }
}
