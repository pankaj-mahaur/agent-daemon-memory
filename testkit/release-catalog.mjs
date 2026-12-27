// A release as the catalog check sees it, on invented items: a repo with a catalog that was attested
// and measured, and the zips and tarball of a build of it. A test breaks one thing and runs the check.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { crc32, gzipSync } from "node:zlib";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { loadCatalog } from "../src/catalog/build/load.mjs";
import { searchSha } from "../src/catalog/build/eval/load.mjs";
import { itemSha, treeSha } from "../src/catalog/build/lock.mjs";
import { PRODUCT } from "../src/product.mjs";
import { makeBundle, makeItem, tempDir, writeCatalog, writeFiles } from "./catalog-tree.mjs";

export const VERSION = "9.9.9";
export const TODAY = "2026-12-20";
const MIT = "An invented licence text for one test.\n";
const sha = (data) => crypto.createHash("sha256").update(data).digest("hex");

/** A tar.gz as npm pack writes one, for names under 100 bytes. */
export function tgzOf(files) {
  const blocks = [];
  for (const [name, data] of files) {
    const h = Buffer.alloc(512);
    if (Buffer.byteLength(name) > 99) throw new Error(`${name}: too long for this writer`);
    h.write(name, 0);
    h.write("0000644\0", 100);
    h.write(`${data.length.toString(8).padStart(11, "0")}\0`, 124);
    h.write("0", 156);
    h.write("ustar\u000000", 257);
    h.fill(32, 148, 156);
    h.write(`${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, "0")}\0 `, 148);
    blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

/** A zip with every entry stored. */
export function zipOf(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt32LE(crc32(data), 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt32LE(crc32(data), 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(n.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, data);
    central.push(ch, n);
    offset += lh.length + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.size, 8);
  end.writeUInt16LE(files.size, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

/** One own item, one adapted from a source, one card that only names a tool. */
export function releaseItems() {
  const provenance = (over) => ({ origin: "own", written: "fresh", license: "MIT", lineage: ["0a1b2c3d"], reviewed_on: TODAY, ...over });
  const source = { name: "Orchard Kit", url: "https://example.invalid/orchard-kit", commit: "b".repeat(40), license: "MIT", copyright: "Copyright (c) Orchard Kit", modified: true };
  const tool = { name: "Basket Tool", url: "https://example.invalid/basket", license: "unknown", modified: false, checked: TODAY };
  return [
    makeItem("orchard-check"),
    makeItem("crate-count", { provenance: provenance({ origin: "adapted", parents: 1, upstream: [source] }) }),
    makeItem("basket-card", { provenance: provenance({ origin: "third-party", lineage: [], upstream: [tool] }) }),
  ];
}

export function git(dir, ...args) {
  const r = spawnSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

const json = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const put = (file, value) => writeFiles(path.dirname(file), { [path.basename(file)]: value });

/** The attestation the owner's tool writes for the tree as it is now. `over` replaces keys. */
export function attest(repo, over = {}) {
  const catalog = path.join(repo, "catalog");
  const { items } = loadCatalog(catalog);
  const ids = items.map((i) => i.id).sort();
  const exempt = json(path.join(catalog, "migration-exempt.json")).items;
  const waived = ids.filter((id) => exempt[id]?.rules.includes("CK-91")).length;
  const content = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(catalog, rel), { withFileTypes: true })) {
      const at = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(at);
      else if (/^(items|bundles|licenses)\/|^(renames|planned|eval-exempt|taxonomy|vocab|synonyms|detect-rules|shipped-names)\.json$/.test(at)) content.push(at);
    }
  };
  walk("");
  const n = ids.length;
  const record = {
    schema: 1,
    date: TODAY,
    treeSha: treeSha(Object.fromEntries(items.map((i) => [i.id, { sha: itemSha(i) }]))),
    filesSha: sha(content.sort().map((f) => `${sha(fs.readFileSync(path.join(catalog, f)))}  ${f}\n`).join("")),
    denyListHash: "c".repeat(64),
    denyTermCount: 3,
    secretsScan: "pass",
    reviewedItems: n,
    forgeVersion: "0.0.0",
    memoryCommit: git(repo, "rev-parse", "HEAD"),
    stages: { scrub: n, overlap: n, provenance: n, review: n, eval: n - waived },
    decisionRecords: 0,
    evidenceRowsInLineage: 0,
    ck77Pass: ids,
    ...over,
  };
  put(path.join(catalog, "generated", "attestation.json"), record);
  return record;
}

/** The bench record of a passing full run over the tree as it is now. */
export function record(repo, over = {}) {
  const bytes = (name) => sha(fs.readFileSync(path.join(repo, "evals", "catalog", name)));
  const metrics = { hit_at_1: 0.9, recall_at_5: 0.95, harmful_sibling_rate: 0.01, no_answer_precision: 0.9 };
  const value = {
    schema: 1,
    date: TODAY,
    passed: true,
    read_as_accepted: 0,
    triggers: { items: loadCatalog(path.join(repo, "catalog")).items.filter((i) => i.trigger).length, failing: [] },
    search_sha: searchSha(path.join(repo, "catalog")),
    lock_hash: json(path.join(repo, "catalog", "catalog.lock.json")).tree_sha,
    bank_sha: bytes("queries.jsonl"),
    thresholds_sha: bytes("thresholds.json"),
    metrics: { dev: metrics, frozen: metrics },
    ...over,
  };
  put(path.join(repo, "catalog", "generated", "eval-record.json"), value);
  return value;
}

/** The generated files a build keeps in the repo, rewritten for its items. */
export function writeGenerated(repo) {
  const built = buildCatalog(path.join(repo, "catalog"), { version: VERSION });
  for (const [name, bytes] of built.committed) fs.writeFileSync(path.join(repo, "catalog", name), bytes);
  writeFiles(repo, { "docs/catalog-credits.md": built.credits });
  return built;
}

/** -> { repo } with a committed catalog, attested and measured. */
export function releaseRepo(t, { items = releaseItems(), bundle = {} } = {}) {
  const repo = tempDir(t, "release-repo-");
  writeCatalog(path.join(repo, "catalog"), {
    items,
    bundles: [makeBundle("orchard-set", [items[0].meta.id], bundle)],
    licenses: { MIT },
    files: { "migration-exempt.json": { schema: 1, items: { "orchard-check": { tier: "curated", rules: ["CK-91"] } } } },
  });
  writeFiles(repo, {
    "package/package.json": { version: VERSION },
    "skills/catalog/catalog-guide/SKILL.md": "guide\n",
    "evals/catalog/queries.jsonl": "{}\n",
    "evals/catalog/thresholds.json": { hit_at_1: { gate: 0.7 } },
  });
  writeGenerated(repo);
  git(repo, "init", "-q", "-b", "main");
  git(repo, "add", "catalog", "package", "skills", "evals", "docs");
  git(repo, "commit", "-q", "-m", "release tree");
  attest(repo);
  record(repo);
  return { repo };
}

const entries = (...sets) => new Map(sets.flat());
const under = (prefix, files) => [...files].map(([name, data]) => [`${prefix}${name}`, data]);

/** The artifacts of a build of `repo`, as { file name: Map<entry, Buffer> }. */
export function artifactsOf(repo) {
  const { files: data, fallback } = buildCatalog(path.join(repo, "catalog"), { version: VERSION });
  // The router's grep files, as the plugin copies them and as the npm package carries them for setup.
  const guide = (at) => [...fallback].map(([name, text]) => [`${at}catalog-guide/references/${name}`, Buffer.from(text)]);
  const p = PRODUCT.package;
  const program = (prefix) => [
    [`${prefix}bin/catalog.mjs`, Buffer.from('import { run } from "../src/catalog/runtime/cli.mjs";\nrun();\n')],
    [`${prefix}src/catalog/runtime/cli.mjs`, Buffer.from("export const run = () => {};\n")],
  ];
  const plugin = (top) => {
    const at = `${top}/plugins/${PRODUCT.plugin}/`;
    return entries(
      under(`${at}catalog/`, data),
      program(`${at}server/`),
      guide(`${at}skills/`),
      [[`${at}server/catalog.mjs`, Buffer.from('import "./bin/catalog.mjs";\n')], [`${at}skills/catalog-guide/SKILL.md`, Buffer.from("guide\n")]],
    );
  };
  return {
    [`${p}-${VERSION}.tgz`]: entries(under("package/dist/catalog/", data), program("package/dist/"), guide("package/dist/pack-skills/"), [["package/dist/catalog/contract/one.json", Buffer.from("{}\n")]]),
    [`${p}-claude-code-marketplace-${VERSION}.zip`]: plugin("claude-code"),
    [`${p}-claude-code-marketplace-legacy-${VERSION}.zip`]: plugin("claude-code"),
    [`${p}-product-repo-${VERSION}.zip`]: plugin("product-repo"),
    [`${p}-agent-plugin-${VERSION}.zip`]: entries(under(`${p}/server/catalog/`, data)),
    [`${p}-cursor-${VERSION}.zip`]: entries(under(`${p}/server/catalog/`, data)),
    [`${p}-gemini-extension-${VERSION}.zip`]: entries(under("gemini/server/catalog/", data)),
  };
}

/** Writes the artifacts into a fresh out/ folder. `change(artifacts, find)` edits them first. */
export function pack(t, repo, change) {
  const out = tempDir(t, "release-out-");
  const artifacts = artifactsOf(repo);
  change?.(artifacts, (part) => Object.keys(artifacts).find((name) => name.includes(part)));
  fs.mkdirSync(path.join(out, "dist"));
  for (const [name, files] of Object.entries(artifacts)) fs.writeFileSync(path.join(out, "dist", name), (name.endsWith(".tgz") ? tgzOf : zipOf)(files));
  return out;
}

/** The catalog data entry `name` in every artifact replaced by `edit(bytes)`. */
export function everywhere(artifacts, name, edit) {
  for (const files of Object.values(artifacts)) {
    for (const [entry, data] of files) if (entry.endsWith(`/catalog/${name}`)) files.set(entry, Buffer.from(edit(data)));
  }
}
