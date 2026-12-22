#!/usr/bin/env node
// Lints catalog/ with every catalog rule. No network.
//   node scripts/check-catalog.mjs              the public checks (GitHub quick job)
//   node scripts/check-catalog.mjs --owner      also require the private deny list (your own terminal)
//   node scripts/check-catalog.mjs --release    also the release-only rules
//   node scripts/check-catalog.mjs --nightly    also freshness, against today (--today YYYY-MM-DD)
//   --base <ref>  the commit the shrink-only and append-only checks compare with (default origin/main)
//   --root <dir> another catalog folder; --verbose print every warning
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkCatalog, PARTIAL, STUBS } from "../src/catalog/build/lint.mjs";
import { loadPrivateDenylist, scanText } from "./check-flows-personal.mjs";
import { flowsHits } from "./release-flows-check.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const git = (...args) => spawnSync("git", ["-C", ROOT, ...args], { encoding: "utf8" });

/**
 * The files the two ratchets compare against, as `base` has them; a file it does not have is
 * undefined (nothing to compare yet). Null when the commit itself cannot be read.
 */
function baseFiles(base) {
  if (git("rev-parse", "--verify", "--quiet", "--end-of-options", `${base}^{commit}`).status !== 0) return null;
  const read = (name) => {
    const r = git("show", `${base}:catalog/${name}`);
    return r.status === 0 ? JSON.parse(r.stdout) : undefined;
  };
  return { baseExempt: read("migration-exempt.json"), baseRenames: read("renames.json") };
}

function parse(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (["--owner", "--release", "--nightly", "--verbose"].includes(a)) o[a.slice(2)] = true;
    else if (["--root", "--today", "--base"].includes(a) && i + 1 < argv.length) o[a.slice(2)] = argv[++i];
    else throw new Error(`unknown argument ${a}`);
  }
  if (o.today && !/^\d{4}-\d{2}-\d{2}$/.test(o.today)) throw new Error("--today needs YYYY-MM-DD");
  return o;
}

function main(argv) {
  const { root, verbose, base = "origin/main", ...options } = parse(argv);
  const denyTerms = loadPrivateDenylist();
  const own = !root;
  const compare = own ? baseFiles(base) : {};
  const result = checkCatalog(own ? path.join(ROOT, "catalog") : path.resolve(root), {
    ...options,
    scanText,
    flowsHits,
    denyTerms,
    ...compare,
  });
  if (!compare) for (const ratchet of ["legacy-36 shrink-only", "renames.json append-only"]) result.skipped[ratchet] = `cannot read ${base}`;
  const line = (f) => `  ${f.severity === "fail" ? "FAIL" : "warn"} ${f.rule} ${f.id}: ${f.message}`;
  const quiet = {};
  for (const f of result.findings) {
    if (f.severity === "fail" || verbose) console.log(line(f));
    else quiet[f.rule] = (quiet[f.rule] ?? 0) + 1;
  }
  for (const [rule, n] of Object.entries(quiet)) console.log(`  warn ${rule}: ${n} (--verbose lists them)`);
  console.log(`catalog check: ${result.failed} failed, ${result.warnings} warnings, ${result.waived} waived; ${denyTerms.length ? `${denyTerms.length} private terms` : "no private deny list"}`);
  console.log(`not run here: ${Object.entries(result.skipped).map(([rule, why]) => `${rule} (${why})`).join("; ")}`);
  console.log(`stubs, completed later: ${STUBS.join(", ")}`);
  console.log(`partial, missing: ${Object.entries(PARTIAL).map(([rule, what]) => `${rule} (${what})`).join("; ")}`);
  return result.failed ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  console.error(`catalog check: ${e.message}`);
  process.exitCode = 1;
}
