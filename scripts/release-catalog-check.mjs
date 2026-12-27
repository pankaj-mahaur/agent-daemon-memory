#!/usr/bin/env node
// The release check for the catalog: what a release build packed is complete, is the same bytes
// everywhere, holds what catalog/ builds to, and was attested and measured for exactly this tree. It
// reads the checksummed zips and the tarball, since those are what ship. No network, no private list.
//   node scripts/release-catalog-check.mjs --out <release build out/>    check; then stage out/locks/,
//                      the two lock files the release commits and compares after its commit
//   --repo <dir> (this repo)  --commit <sha> (HEAD)  --today YYYY-MM-DD (today, UTC)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { capFindings, sizeFindings } from "../src/catalog/build/caps.mjs";
import { gateLines, gatesFor } from "../src/catalog/build/eval/bench.mjs";
import { searchSha } from "../src/catalog/build/eval/load.mjs";
import { textsOf } from "../src/catalog/build/lint-common.mjs";
import { betaFindings } from "../src/catalog/build/lint-later.mjs";
import { canonicalJson } from "../src/memory-install/ledger2.mjs";
import { loadCatalog } from "../src/catalog/build/load.mjs";
import { itemSha, sha256, treeSha } from "../src/catalog/build/lock.mjs";
import { buildNotices } from "../src/catalog/build/notices.mjs";
import { ITEM_LICENSES, LIMITS } from "../src/catalog/build/schema.mjs";
import { isPacked, unpack } from "../src/catalog/runtime/packed.mjs";
import { PRODUCT } from "../src/product.mjs";
import { flowsHits, readTgz, readZip } from "./release-flows-check.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const ATTESTATION = "generated/attestation.json";
export const EVAL_RECORD = "generated/eval-record.json";
const MAX_AGE_DAYS = 14;
const ATTESTATION_KEYS = ["schema", "date", "treeSha", "filesSha", "denyListHash", "denyTermCount", "secretsScan", "reviewedItems", "forgeVersion", "memoryCommit", "stages", "decisionRecords", "evidenceRowsInLineage", "ck77Pass"];
/** What the attestation's file hash covers: every source file that reaches the shipped data, and the named exceptions. */
const CONTENT = /^(items|bundles|licenses)\/|^(renames|planned|eval-exempt|taxonomy|vocab|synonyms|detect-rules|shipped-names)\.json$/;
/** Files of the private authoring side; none belongs in the source or in a build. */
const PRIVATE_FILES = /(^|\/)(ledger\.jsonl|registry\.json|forge\.config\.json|lineage[^/]*\.json|denylist)(\/|$)/;
/**
 * The size projection: the planned item count, and the bytes an item of the planned size ships, on disk and
 * unpacked (measured on synthetic items of about 11.3 KB of source; the sizes test re-measures both).
 */
export const PLANNED = Object.freeze({ items: 614, bytesPerItem: 4_370, unpackedPerItem: 15_020 });

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const lf = (text) => text.replace(/\r\n/g, "\n");
const readText = (file) => (fs.existsSync(file) ? lf(fs.readFileSync(file, "utf8")) : null);
const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
const n = (x) => x.toLocaleString("en-US");

/** Every file under `dir` as sorted "a/b" paths; anything that is not a folder counts. */
function listFiles(dir, rel = "") {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const at = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listFiles(dir, at));
    else out.push(at);
  }
  return rel ? out : out.sort(byText);
}

/** Days from `date` to `today`; NaN when either is not a day. */
const ageDays = (date, today) => (/^\d{4}-\d{2}-\d{2}$/.test(date) ? (Date.parse(today) - Date.parse(date)) / 86_400_000 : NaN);

/** The ids the release before this one had that still need a place: in the lock or in renames.json. */
function releasedIds(catalog) {
  const released = parse(readText(path.join(catalog, "released.lock.json")) ?? "null");
  const shipped = (readText(path.join(catalog, "shipped-ids.lock")) ?? "").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  return { released, ids: new Set([...shipped, ...Object.keys(released?.items ?? {}), ...Object.keys(released?.bundles ?? {})]) };
}

/**
 * -> the reasons the attestation does not vouch for this tree; empty: it does. The age rule holds
 * only when the release changes the catalog. It is evidence that the owner's gate ran on these
 * bytes, not a signature a public checkout can verify.
 */
export function attestationReasons(repo, { lock, changed, today, commit = "HEAD" }) {
  const catalog = path.join(repo, "catalog");
  const text = readText(path.join(catalog, ATTESTATION));
  if (text === null) return [`catalog/${ATTESTATION} is missing`];
  const a = parse(text);
  if (!a || typeof a !== "object" || Array.isArray(a)) return [`catalog/${ATTESTATION} is not a JSON object`];
  const { items } = loadCatalog(catalog);
  if (items.some((i) => !i.meta || i.itemMd === undefined)) return ["the source tree cannot be read, so the attestation cannot be checked"];
  const ids = items.map((i) => i.id).sort(byText);
  const tree = treeSha(Object.fromEntries(items.map((i) => [i.id, { sha: itemSha(i) }])));
  // The item hash skips some keys and all spacing: this one catches every byte.
  const filesSha = sha256(listFiles(catalog).filter((f) => CONTENT.test(f)).map((f) => `${sha256(fs.readFileSync(path.join(catalog, f)))}  ${f}\n`).join(""));
  const exempt = parse(readText(path.join(catalog, "migration-exempt.json")) ?? "null")?.items ?? {};
  const waived = ids.filter((id) => exempt[id]?.rules?.includes("CK-91")).length;
  const count = (v) => Number.isInteger(v) && v >= 0;
  const age = ageDays(a.date, today);

  const reasons = [];
  const need = (ok, reason) => ok || reasons.push(reason);
  need(a.schema === 1, "unknown attestation schema");
  const keys = Object.keys(a);
  const off = [...ATTESTATION_KEYS.filter((k) => !keys.includes(k)).map((k) => `no ${k}`), ...keys.filter((k) => !ATTESTATION_KEYS.includes(k)).map((k) => `unknown ${k}`)];
  need(!off.length, `the record's keys differ: ${off.join(", ")}`);
  need(a.treeSha === tree, "the attested tree sha differs from the tree");
  need(!lock || lock.tree_sha === a.treeSha, "catalog.lock.json is for another tree than the attestation");
  need(a.filesSha === filesSha, "the content bytes differ from the attested ones");
  need(/^[0-9a-f]{64}$/.test(a.denyListHash) && count(a.denyTermCount) && a.denyTermCount > 0, "no deny list was used");
  need(a.secretsScan === "pass", "the secret scan did not pass");
  need(age >= 0, "the attestation has no date or is dated ahead");
  need(!changed || !(age > MAX_AGE_DAYS), `the attestation is older than ${MAX_AGE_DAYS} days and this release changes the catalog`);
  for (const stage of ["scrub", "overlap", "provenance", "review"]) need(a.stages?.[stage] === ids.length, `stage ${stage} covers ${a.stages?.[stage]} of ${ids.length} items`);
  need(a.stages?.eval + waived === ids.length, `stage eval covers ${a.stages?.eval} items and ${waived} are waived, of ${ids.length}`);
  need(Array.isArray(a.ck77Pass) && JSON.stringify(a.ck77Pass) === JSON.stringify(ids), "the list of items that passed the credit check does not cover the items");
  need(count(a.reviewedItems) && a.reviewedItems <= ids.length, "reviewedItems is not a count of the items");
  need(count(a.decisionRecords), "decisionRecords is not a count");
  need(a.evidenceRowsInLineage === 0, "a source without its decision record is in an item's lineage");
  need(typeof a.forgeVersion === "string" && a.forgeVersion, "forgeVersion is missing");

  const git = (...args) => spawnSync("git", ["-C", repo, ...args], { encoding: "utf8" }).status;
  const made = a.memoryCommit;
  if (!/^[0-9a-f]{40}$/.test(made)) reasons.push("memoryCommit is not a commit id");
  else if (git("cat-file", "-e", `${made}^{commit}`) !== 0) reasons.push(`attestation memoryCommit ${made} not found in this clone: fetch full history or re-attest`);
  else need(git("merge-base", "--is-ancestor", made, commit) === 0, `attestation memoryCommit ${made} is not an ancestor of the build commit`);
  return reasons;
}

const evalRecord = (repo) => parse(readText(path.join(repo, "catalog", EVAL_RECORD)) ?? "null");
const thresholdsOf = (repo) => parse(readText(path.join(repo, "evals", "catalog", "thresholds.json")) ?? "null") ?? {};

/** -> the reasons the owner's bench record does not cover this tree, bank and gates. A prerelease `version` has its beta gates. */
export function evalReasons(repo, { lock, today, version }) {
  const record = evalRecord(repo);
  if (!record) return [`catalog/${EVAL_RECORD} is missing or not JSON: run catalog-eval --full --record`];
  const bank = (name) => path.join(repo, "evals", "catalog", name);
  const hash = (name) => (fs.existsSync(bank(name)) ? sha256(lf(fs.readFileSync(bank(name), "utf8"))) : null);
  const reasons = [];
  const need = (ok, reason) => ok || reasons.push(reason);
  need(record.schema === 1, "unknown eval record schema");
  need(Boolean(lock) && record.lock_hash === lock.tree_sha, "the eval record is for another catalog tree");
  need(record.bank_sha === hash("queries.jsonl") && record.bank_sha, "the eval record is for another query bank");
  need(record.thresholds_sha === hash("thresholds.json") && record.thresholds_sha, "the eval record is for other thresholds");
  const catalog = path.join(repo, "catalog");
  let search = null;
  try {
    search = searchSha(catalog);
  } catch {
    // The tree does not build; the build rule says why.
  }
  need(Boolean(search) && record.search_sha === search, "the eval record is for other search inputs: the index, the trigger sets, eval-exempt.json or the ranking code changed");
  need(record.passed === true, "the eval record's run did not pass");
  const sets = loadCatalog(catalog).items.filter((i) => i.trigger).length;
  need(record.triggers?.failing?.length === 0 && record.triggers.items === sets, `the eval record does not show all ${sets} trigger sets passing`);
  need(record.read_as_accepted === 0, `the eval record measured ${record.read_as_accepted} items read as accepted: run it again on the reviewed tree`);
  const age = ageDays(record.date, today);
  need(age >= 0 && age <= MAX_AGE_DAYS, `the eval record is older than ${MAX_AGE_DAYS} days or has no usable date`);
  const thresholds = thresholdsOf(repo);
  for (const f of betaFindings(thresholds)) reasons.push(`thresholds.json: ${f.name}: ${f.message}`);
  // The held-out set is written later than the bank; from then on it is measured too.
  for (const split of ["dev", "frozen", ...(fs.existsSync(bank("heldout.jsonl")) ? ["heldout"] : [])]) {
    for (const [name, { gate, way, beta }] of Object.entries(gatesFor(thresholds, version, { floors: true }))) {
      const value = record.metrics?.[split]?.[name];
      need(typeof value === "number" && (way === "min" ? value >= gate : value <= gate), `${split} ${name} is ${value ?? "not recorded"}, the ${beta ? "beta " : ""}gate is ${way === "min" ? "at least" : "at most"} ${gate}`);
    }
  }
  return reasons;
}

/** The size of a shipped file's content; one that does not unpack counts as it lies. */
function unpackedSize(name, bytes) {
  if (!isPacked(name)) return bytes.length;
  try {
    return unpack(bytes).length;
  } catch {
    return bytes.length;
  }
}

/** One line for every release report: today's size, and where the planned catalog would land. */
export function projectionLine(files, items, planned = PLANNED) {
  const total = [...files.values()].reduce((sum, b) => sum + b.length, 0);
  const opened = [...files].reduce((sum, [name, b]) => sum + unpackedSize(name, b), 0);
  const gzip = gzipSync(Buffer.concat([...files.values()])).length;
  const then = (each, max) => `${planned.items * each > max ? "over" : "within"} the limit of ${n(max)} B`;
  const at = Math.floor(Math.min(LIMITS.totalBytes / planned.bytesPerItem, LIMITS.unpackedBytes / planned.unpackedPerItem));
  return `catalog size: ${items} items ship ${n(total)} B (${items ? n(Math.round(total / items)) : 0} B an item, ${n(gzip)} B gzip); ${planned.items} items of the planned size (${n(planned.bytesPerItem)} B each) come to about ${n(planned.items * planned.bytesPerItem)} B, ${then(planned.bytesPerItem, LIMITS.totalBytes)}; unpacked ${n(opened)} B, about ${n(planned.items * planned.unpackedPerItem)} B then, ${then(planned.unpackedPerItem, LIMITS.unpackedBytes)} (a limit is reached at about ${at} items)`;
}

/** Where each artifact keeps its copy of the data: the first group of the match is the path inside it. */
function artifacts(version) {
  const p = PRODUCT.package;
  const plugin = (top) => new RegExp(`^${top}/plugins/${PRODUCT.plugin}/(.+)$`);
  return [
    { kind: "npm", file: `${p}-${version}.tgz`, root: /^package\/dist\/(.+)$/ },
    { kind: "plugin", file: `${p}-claude-code-marketplace-${version}.zip`, root: plugin("claude-code") },
    { kind: "plugin", file: `${p}-claude-code-marketplace-legacy-${version}.zip`, root: plugin("claude-code") },
    { kind: "plugin", file: `${p}-product-repo-${version}.zip`, root: plugin("product-repo") },
    // The other hosts' trees keep the data beside their server.
    ...["agent-plugin", "cursor", "gemini-extension"].map((host) => ({ kind: "host", file: `${p}-${host}-${version}.zip`, root: /^(?:.*?\/)?server\/(catalog\/.+)$/ })),
  ];
}

/** A copy of the router's grep files inside an artifact: the plugin's skill, or the one the npm package keeps for setup. */
const GUIDE_FILE = /^(.*?(?:skills|pack-skills)\/catalog-guide\/references\/)(.+)$/;

/** The relative imports reachable from `entry` that are not in `files`. */
function missingImports(files, entry) {
  const missing = [];
  const seen = new Set();
  const queue = [entry];
  while (queue.length) {
    const at = queue.pop();
    if (seen.has(at)) continue;
    seen.add(at);
    const text = files.get(at)?.toString("utf8");
    if (text === undefined) missing.push(at);
    // Only statements that start a line, so an import quoted in a string or a comment is not followed.
    else for (const [, to] of text.matchAll(/^(?:import|export)\b[^'"\n]*?(?:\n[^'"]*?)?["'](\.{1,2}\/[^"'\n]+\.mjs)["']/gm)) queue.push(path.posix.join(path.posix.dirname(at), to));
  }
  return missing;
}

/**
 * The data files as two builds of one tree must agree on them. The deflate stream is the zlib
 * build's own, so a packed file counts by what it holds, catalog.json without the hashes of the
 * packed bytes and SHA256SUMS by its presence: the `hashes` rule holds both to the artifact's bytes.
 */
function acrossZlib(files) {
  return new Map([...files].map(([name, bytes]) => {
    if (name === "SHA256SUMS") return [name, Buffer.alloc(0)];
    if (isPacked(name)) {
      try {
        return [name, unpack(bytes)];
      } catch {
        return [name, bytes];
      }
    }
    const manifest = name === "catalog.json" ? parse(bytes.toString("utf8")) : null;
    if (!manifest?.files) return [name, bytes];
    const hashes = Object.fromEntries(Object.entries(manifest.files).map(([file, hash]) => [file, isPacked(file) ? "" : hash]));
    return [name, Buffer.from(canonicalJson({ ...manifest, files: hashes }))];
  }));
}

/**
 * -> { ok, version, items, problems: [{ rule, message }], notes: [line], locks: { name: text } }.
 * `locks` is what the release commits beside the plugin tree; null when anything failed.
 */
export function checkCatalogRelease({ out, repo = REPO, commit = "HEAD", today = new Date().toISOString().slice(0, 10) }) {
  if (!out || !fs.existsSync(path.join(out, "dist"))) throw new Error(`--out ${out ?? "(missing)"}: no release build there`);
  const version = JSON.parse(fs.readFileSync(path.join(repo, "package", "package.json"), "utf8")).version;
  const catalog = path.join(repo, "catalog");
  const problems = [];
  const notes = [];
  const bad = (rule, message) => problems.push({ rule, message });

  // The source tree, what it builds to, and the lock committed with it.
  const tree = loadCatalog(catalog);
  const readable = tree.items.filter((i) => i.meta && i.itemMd !== undefined);
  let built = null;
  try {
    built = buildCatalog(catalog, { version });
  } catch (e) {
    bad("build", e.message);
  }
  const lockText = readText(path.join(catalog, "catalog.lock.json"));
  const lock = parse(lockText ?? "null");
  if (!lock) bad("lock", "catalog/catalog.lock.json is missing or not JSON");
  else if (built && lockText !== built.committed.get("catalog.lock.json").toString()) bad("lock", "catalog/catalog.lock.json differs from a rebuild: run build-catalog");

  // The artifacts.
  const copies = [];
  for (const { kind, file, root } of artifacts(version)) {
    const at = path.join(out, "dist", file);
    if (!fs.existsSync(at)) {
      bad("artifact", `dist/${file} is missing`);
      continue;
    }
    const entries = (file.endsWith(".tgz") ? readTgz : readZip)(fs.readFileSync(at));
    const tree = new Map();
    // folder -> name -> bytes
    const guides = new Map();
    for (const e of entries) {
      const guide = e.data ? GUIDE_FILE.exec(e.name) : null;
      if (guide) guides.set(guide[1], (guides.get(guide[1]) ?? new Map()).set(guide[2], e.data));
      const inner = root.exec(e.name)?.[1];
      if (inner && e.data) tree.set(inner, e.data);
      if (/\/plugins\/flow\/(?:.*\/)?(?:catalog\/|catalog\.json$)/.test(e.name)) bad("copies", `${file}: the flow plugin carries catalog data (${e.name})`);
    }
    const data = new Map([...tree].filter(([name]) => name.startsWith("catalog/") && !name.startsWith("catalog/contract/")).map(([name, bytes]) => [name.slice("catalog/".length), bytes]));
    for (const name of data.keys()) if (PRIVATE_FILES.test(name)) bad("private-file", `${file}: catalog/${name} does not ship`);
    if (!data.size) bad("copies", `${file}: no catalog data`);
    else copies.push({ kind, file, data, tree, guides });
  }
  for (const name of fs.existsSync(catalog) ? listFiles(catalog) : []) if (PRIVATE_FILES.test(name)) bad("private-file", `catalog/${name} does not ship`);

  // One set of bytes everywhere: the npm copy, which holds what a rebuild gives.
  const npm = copies.find((c) => c.kind === "npm");
  const differs = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter((name) => !a.has(name) || !b.has(name) || !a.get(name).equals(b.get(name))).sort(byText);
  const some = (names) => `${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}`;
  if (npm && built) {
    const off = differs(acrossZlib(npm.data), acrossZlib(built.files));
    if (off.length) bad("export", `${npm.file}: not what catalog/ builds to: ${some(off)}`);
  }
  for (const c of copies) {
    if (!npm || c === npm) continue;
    const off = differs(npm.data, c.data);
    if (off.length) bad("copies", `${c.file}: differs from the npm package: ${some(off)}`);
  }

  // The router's grep files are read by the model as well: each copy is what catalog/ builds to.
  const fallback = new Map([...(built?.fallback ?? [])].map(([name, text]) => [name, Buffer.from(text, "utf8")]));
  for (const c of built ? copies : []) {
    // The npm package and the plugin trees must carry them; a host tree that does is held to the same bytes.
    if (!c.guides.size && c.kind !== "host") c.guides.set("catalog-guide/references/", new Map());
    for (const [folder, files] of c.guides) {
      const off = differs(files, fallback);
      if (off.length) bad("router-files", `${c.file}: ${folder} is not what catalog/ builds to: ${some(off)}`);
    }
  }

  // The npm copy on its own: hashes, rows and shards, status, sizes.
  let items = readable.length;
  if (npm) {
    const data = npm.data;
    const sums = new Map((data.get("SHA256SUMS")?.toString("utf8") ?? "").split("\n").filter(Boolean).map((l) => [l.slice(66), l.slice(0, 64)]));
    const listed = [...data.keys()].filter((f) => f !== "SHA256SUMS");
    const wrong = [...new Set([...listed, ...sums.keys()])].filter((f) => !data.has(f) || sha256(data.get(f)) !== sums.get(f));
    if (!sums.size || wrong.length) bad("hashes", `SHA256SUMS does not match: ${some(wrong) || "it is empty"}`);
    const manifest = parse(data.get("catalog.json")?.toString("utf8"));
    if (!manifest) bad("version", "catalog.json is missing or not JSON");
    else {
      if (manifest.catalogVersion !== version) bad("version", `catalog.json is ${manifest.catalogVersion}, the package ${version}`);
      if (lock && manifest.builtFrom !== lock.tree_sha) bad("lock", "catalog.json was built from another tree than catalog.lock.json");
      const off = listed.filter((f) => f !== "catalog.json" && manifest.files?.[f] !== sha256(data.get(f)));
      if (off.length) bad("hashes", `catalog.json does not match: ${some(off)}`);
    }
    const textOf = (name) => {
      const bytes = data.get(name);
      if (!bytes || !isPacked(name)) return bytes?.toString("utf8") ?? "";
      try {
        return unpack(bytes).toString("utf8");
      } catch {
        bad("shards", `${name} does not unpack`);
        return "";
      }
    };
    const lines = (name) => textOf(name).split("\n").filter(Boolean).map(parse);
    const rows = lines("rows.jsonl");
    items = rows.length;
    const records = new Map();
    for (const name of [...data.keys()].filter((f) => f.startsWith("shards/"))) {
      for (const record of lines(name)) {
        if (!record?.id) bad("shards", `${name} holds a line that does not parse`);
        else records.set(record.id, record);
      }
    }
    for (const row of rows) {
      const record = row && records.get(row.id);
      if (!record) bad("shards", `rows.jsonl: ${row?.id ?? "a line that does not parse"} has no shard record`);
      else for (const status of new Set([row.status, record.meta?.status])) if (["draft", "proposed"].includes(status)) bad("status", `${row.id} is ${status}: only reviewed items ship`);
    }
    // A bundle has no row: its status is only here.
    for (const b of parse(data.get("bundles.json")?.toString("utf8") ?? "null")?.bundles ?? []) {
      if (["draft", "proposed"].includes(b.status)) bad("status", `${b.id} is ${b.status}: only reviewed bundles ship`);
    }
    for (const f of sizeFindings(data)) bad("caps", f.message);
    const gzip = gzipSync(Buffer.concat([...data.values()])).length;
    if (gzip > LIMITS.growthBytes) bad("caps", `the catalog adds about ${n(gzip)} B gzip to the tarball (at most ${n(LIMITS.growthBytes)})`);
    notes.push(projectionLine(data, items));
  }
  for (const f of capFindings(tree)) bad("caps", f.message);

  // Credit: the notices and the public page are rebuilt from the items, byte for byte.
  const notices = buildNotices(readable.map((i) => ({ id: i.id, meta: { provenance: { upstream: [], ...i.meta.provenance } } })), tree.licenses);
  for (const f of notices.findings) bad("notices", `${f.id}: ${f.message}`);
  for (const { id, meta } of readable) {
    const p = meta.provenance ?? {};
    if (["adapted", "third-party"].includes(p.origin) && !p.ideas_only && !p.upstream?.length) bad("notices", `${id} is ${p.origin} and names no source`);
  }
  for (const spdx of Object.keys(tree.licenses)) {
    if (!ITEM_LICENSES.includes(spdx) || !Object.hasOwn(notices.licenses, spdx)) bad("notices", `catalog/licenses/${spdx}.txt: ${ITEM_LICENSES.includes(spdx) ? "no item's source uses it" : "not a licence an item may use"}`);
  }
  if (readText(path.join(catalog, "THIRD_PARTY_NOTICES.md")) !== notices.text) bad("notices", "catalog/THIRD_PARTY_NOTICES.md differs from a rebuild");
  if (readText(path.join(repo, "docs", "catalog-credits.md")) !== notices.credits) bad("notices", "docs/catalog-credits.md differs from a rebuild");
  if (npm && npm.data.get("notices/THIRD_PARTY_NOTICES.md")?.toString("utf8") !== notices.text) bad("notices", "the shipped notices differ from a rebuild");

  // The flows release rules, on the source texts: in a shard the quotes are escaped.
  for (const item of readable) {
    for (const [file, text] of textsOf(item)) for (const h of flowsHits(`catalog/${item.id}/${file}`, text)) bad("flows-text", `${item.id}: ${file}: ${h.why}`);
  }

  // The plugin's catalog skills, and every program file the catalog command needs.
  const skills = path.join(repo, "skills", "catalog");
  const names = fs.existsSync(skills) ? fs.readdirSync(skills).sort(byText) : [];
  for (const c of copies) {
    if (c.kind === "plugin") for (const name of names) if (!c.tree.has(`skills/${name}/SKILL.md`)) bad("skills", `${c.file}: the skill ${name} is missing`);
    const entry = c.kind === "npm" ? "bin/catalog.mjs" : c.kind === "plugin" ? "server/catalog.mjs" : null;
    const missing = entry ? missingImports(c.tree, entry) : [];
    if (missing.length) bad("server", `${c.file}: ${some(missing)} missing`);
  }

  // What changed since the last release, and no released id lost.
  const { released, ids } = releasedIds(catalog);
  const changed = !released || !lock || ["tree_sha", "data_sha", "bundles"].some((k) => JSON.stringify(released[k]) !== JSON.stringify(lock[k]));
  if (lock) {
    const now = { ...lock.items, ...lock.bundles };
    const then = { ...released?.items, ...released?.bundles };
    const gone = [...ids].filter((id) => !Object.hasOwn(now, id)).sort(byText);
    for (const id of gone) if (!Object.hasOwn(tree.renames, id)) bad("removed", `${id} was released and is gone: renames.json does not name it`);
    const added = Object.keys(now).filter((id) => !Object.hasOwn(then, id)).length;
    const edited = Object.keys(now).filter((id) => Object.hasOwn(then, id) && then[id].sha !== now[id].sha).length;
    notes.push(released ? `since release ${released.catalog_version}: ${added} added, ${edited} changed, ${gone.length} removed` : `no released lock yet: ${added} ids are new`);
  }

  for (const reason of attestationReasons(repo, { lock, changed, today, commit })) bad("attestation", reason);
  for (const reason of evalReasons(repo, { lock, today, version })) bad("eval-record", reason);
  notes.push(...gateLines(evalRecord(repo)?.metrics, thresholdsOf(repo), version, { floors: true }));
  const exempt = tree.items.filter((i) => i.exempt);
  if (exempt.length) notes.push(`trigger share, exempt: ${exempt.map((i) => `${i.id} (${i.exempt})`).join(", ")}`);

  const ok = problems.length === 0;
  const locks = ok
    ? {
        "released.lock.json": lockText,
        "shipped-ids.lock": `# Every id ever released, one per line. Written by the release job.\n${[...new Set([...ids, ...Object.keys(lock.items), ...Object.keys(lock.bundles)])].sort(byText).join("\n")}\n`,
      }
    : null;
  return { ok, version, items, problems, notes, locks };
}

function main(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!["--out", "--repo", "--commit", "--today"].includes(argv[i]) || argv[i + 1] === undefined) throw new Error(`unknown or unfinished argument ${argv[i]}`);
    o[argv[i].slice(2)] = argv[i + 1];
  }
  if (!o.out) throw new Error("--out <release build out/> is required");
  const error = (rule, message) => console.error(`::error::catalog ${rule}: ${message.replaceAll("\n", "%0A")}`);
  const r = checkCatalogRelease(o);
  for (const line of r.notes) console.log(line);
  for (const p of r.problems) error(p.rule, p.message);
  if (!r.ok) return 1;
  const dir = path.join(o.out, "locks");
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(r.locks)) fs.writeFileSync(path.join(dir, name), text);
  console.log(`catalog check: ${r.version}: ${r.items} items are complete and in place; lock files staged in ${dir}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`::error::catalog check: ${e.message}`);
    process.exitCode = 1;
  }
}
