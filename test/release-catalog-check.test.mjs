// The release check for the catalog: a build that is complete passes, and every way it can be wrong
// is seen to fail under its own name. Every item, source and tool here is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { attestationReasons, checkCatalogRelease, evalReasons, projectionLine } from "../scripts/release-catalog-check.mjs";
import { pack as gzipped } from "../src/catalog/runtime/packed.mjs";
import { attest, everywhere, git, pack, record, releaseItems, releaseRepo, TODAY, writeGenerated } from "../testkit/release-catalog.mjs";
import { itemFiles, makeItem, tempDir, writeFiles } from "../testkit/catalog-tree.mjs";

const SCRIPT = fileURLToPath(new URL("../scripts/release-catalog-check.mjs", import.meta.url));
const run = (repo, out) => checkCatalogRelease({ out, repo, today: TODAY });
const read = (repo, ...p) => fs.readFileSync(path.join(repo, ...p), "utf8");
const json = (repo, ...p) => JSON.parse(read(repo, ...p));
const lockOf = (repo) => json(repo, "catalog", "catalog.lock.json");
const says = (result, rule, pattern) => {
  const found = result.problems.filter((p) => p.rule === rule);
  assert.ok(found.some((p) => pattern.test(p.message)), `${rule} ${pattern} in ${JSON.stringify(result.problems.map((p) => `${p.rule}: ${p.message}`), null, 1)}`);
  assert.equal(result.ok, false);
  assert.equal(result.locks, null, "a failed check stages nothing");
};
/** A repo and a build of it, each broken or not: `repo` edits the source after it was built. */
const world = (t, { repo: edit, change, items } = {}) => {
  const { repo } = releaseRepo(t, { items });
  const out = pack(t, repo, change);
  edit?.(repo);
  return run(repo, out);
};
const append = (bytes) => Buffer.concat([bytes, Buffer.from("\n")]);

test("a complete build passes and stages the two lock files", (t) => {
  const { repo } = releaseRepo(t);
  const out = pack(t, repo);
  const r = run(repo, out);
  assert.deepEqual(r.problems, []);
  assert.equal(r.items, 3);
  assert.equal(r.locks["released.lock.json"], read(repo, "catalog", "catalog.lock.json"));
  assert.deepEqual(r.locks["shipped-ids.lock"].split("\n").slice(1), ["basket-card", "crate-count", "orchard-check", "orchard-set", ""]);
  assert.match(r.notes.join("\n"), /^catalog size: 3 items ship [\d,]+ B \([\d,]+ B an item, [\d,]+ B gzip\); 614 items of the planned size/m);
  assert.match(r.notes.join("\n"), /no released lock yet: 4 ids are new/);

  const cli = spawnSync(process.execPath, [SCRIPT, "--out", out, "--repo", repo, "--today", TODAY], { encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /catalog size: 3 items/);
  for (const name of ["released.lock.json", "shipped-ids.lock"]) assert.equal(fs.readFileSync(path.join(out, "locks", name), "utf8"), r.locks[name]);
});

test("the command exits 1, names each problem and still prints the size line", (t) => {
  const { repo } = releaseRepo(t);
  const out = pack(t, repo);
  fs.rmSync(path.join(repo, "catalog", "generated", "eval-record.json"));
  const cli = spawnSync(process.execPath, [SCRIPT, "--out", out, "--repo", repo, "--today", TODAY], { encoding: "utf8" });
  assert.equal(cli.status, 1);
  assert.match(cli.stderr, /^::error::catalog eval-record: .*run catalog-eval --full --record$/m);
  assert.match(cli.stdout, /catalog size:/);
  assert.equal(fs.existsSync(path.join(out, "locks")), false);
  assert.equal(spawnSync(process.execPath, [SCRIPT, "--out"], { encoding: "utf8" }).status, 1);
  assert.throws(() => checkCatalogRelease({ out: path.join(out, "none"), repo }), /no release build there/);
});

test("a missing artifact, a copy that differs, one that is empty and one in the flow plugin", (t) => {
  const { repo } = releaseRepo(t);
  const check = (change) => run(repo, pack(t, repo, change));
  says(check((a, find) => delete a[find("gemini")]), "artifact", /gemini-extension-9\.9\.9\.zip is missing/);
  for (const part of ["claude-code-marketplace-9", "marketplace-legacy", "product-repo", "agent-plugin", "cursor"]) {
    says(check((a, find) => everywhere({ only: a[find(part)] }, "rows.jsonl", append)), "copies", /differs from the npm package: rows\.jsonl/);
  }
  says(check((a, find) => {
    const files = a[find("product-repo")];
    for (const name of [...files.keys()]) if (name.includes("/catalog/shards/")) files.delete(name);
  }), "copies", /product-repo.*differs from the npm package: shards\//);
  says(check((a, find) => {
    const files = a[find("cursor")];
    for (const name of [...files.keys()]) if (name.includes("/catalog/")) files.delete(name);
  }), "copies", /cursor-9\.9\.9\.zip: no catalog data/);
  says(check((a, find) => a[find("claude-code-marketplace-9")].set("claude-code/plugins/flow/catalog/rows.jsonl", Buffer.from("{}\n"))), "copies", /the flow plugin carries catalog data/);
});

test("an export changed in every copy at once is still caught, by the rebuild and by its own hashes", (t) => {
  const edit = (b) => gzipped(gunzipSync(b).toString().replace("basket count", "basket total"));
  const r = world(t, { change: (a) => everywhere(a, "shards/debug.jsonl.gz", edit) });
  says(r, "export", /not what catalog\/ builds to: shards\/debug\.jsonl\.gz/);
  says(r, "hashes", /SHA256SUMS does not match: shards\/debug\.jsonl\.gz/);
  says(r, "hashes", /catalog\.json does not match: shards\/debug\.jsonl\.gz/);
});

// The deflate stream is the zlib build's own: the same Node version linked to another zlib writes other bytes.
test("artifacts packed by another zlib than the check's pass, and a change beside the packed bytes is still caught", (t) => {
  const sha = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
  /** Every .gz file of every copy packed another way, and the hashes that name it brought along. */
  const otherZlib = (artifacts, edit = (text) => text) => {
    for (const files of Object.values(artifacts)) {
      const data = [...files.keys()].filter((name) => name.includes("/catalog/") && !name.includes("/catalog/contract/"));
      const root = data.find((name) => name.endsWith("/catalog/catalog.json")).slice(0, -"catalog.json".length);
      const swapped = new Map();
      for (const name of data.filter((n) => n.endsWith(".gz"))) {
        const bytes = gzipSync(gunzipSync(files.get(name)), { level: 1 });
        assert.notDeepEqual(bytes, files.get(name), name);
        swapped.set(sha(files.get(name)), sha(bytes));
        files.set(name, bytes);
      }
      const rename = (text) => [...swapped].reduce((out, [from, to]) => out.replaceAll(from, to), text);
      const manifest = files.get(`${root}catalog.json`);
      const next = Buffer.from(edit(rename(manifest.toString())));
      files.set(`${root}catalog.json`, next);
      files.set(`${root}SHA256SUMS`, Buffer.from(rename(files.get(`${root}SHA256SUMS`).toString()).replace(sha(manifest), sha(next))));
    }
  };
  assert.deepEqual(world(t, { change: (a) => otherZlib(a) }).problems, []);
  const r = world(t, { change: (a) => otherZlib(a, (text) => text.replace('"catalogVersion"', '"added":1,"catalogVersion"')) });
  says(r, "export", /not what catalog\/ builds to: catalog\.json$/);
  assert.equal(r.problems.length, 1, JSON.stringify(r.problems));
});

test("a packed file that is damaged, or unpacks past the cap, is refused by name", (t) => {
  for (const bytes of [Buffer.from("not packed\n"), gzipped(Buffer.alloc(16 * 1024 * 1024 + 1, "\n"))]) {
    const r = world(t, { change: (a) => everywhere(a, "shards/debug.jsonl.gz", () => bytes) });
    says(r, "shards", /shards\/debug\.jsonl\.gz does not unpack/);
    says(r, "caps", /shards\/debug\.jsonl\.gz does not unpack within 16777216 bytes/);
  }
});

test("another version, a lock that is not this tree's, rows with no record, an item not reviewed", (t) => {
  says(world(t, { change: (a) => everywhere(a, "catalog.json", (b) => b.toString().replace('"catalogVersion":"9.9.9"', '"catalogVersion":"9.9.8"')) }), "version", /catalog\.json is 9\.9\.8, the package 9\.9\.9/);

  const stale = world(t, {
    repo: (repo) => {
      const file = path.join(repo, "catalog", "catalog.lock.json");
      fs.writeFileSync(file, read(repo, "catalog", "catalog.lock.json").replace(/"tree_sha": "[0-9a-f]{64}"/, `"tree_sha": "${"0".repeat(64)}"`));
    },
  });
  says(stale, "lock", /differs from a rebuild/);
  says(stale, "lock", /built from another tree/);

  says(world(t, { change: (a) => everywhere(a, "shards/debug.jsonl.gz", (b) => gzipped(gunzipSync(b).toString().split("\n").slice(1).join("\n"))) }), "shards", /basket-card has no shard record/);

  says(world(t, { items: [...releaseItems(), makeItem("draft-walk", { status: "proposed" })] }), "status", /draft-walk is proposed: only reviewed items ship/);
  says(world(t, { change: (a) => everywhere(a, "rows.jsonl", (b) => b.toString().replace('"status":"accepted"', '"status":"draft"')) }), "status", /basket-card is draft/);
});

test("a tree that does not build and a private file", (t) => {
  says(world(t, {
    repo: (repo) => fs.writeFileSync(path.join(repo, "catalog", "ledger.jsonl"), "{}\n"),
  }), "private-file", /catalog\/ledger\.jsonl does not ship/);

  const { repo } = releaseRepo(t);
  const out = pack(t, repo, (a) => {
    for (const files of Object.values(a)) {
      const at = [...files.keys()].find((n) => n.endsWith("/catalog/rows.jsonl"));
      files.set(at.replace("rows.jsonl", "lineage.json"), Buffer.from("{}\n"));
    }
  });
  says(run(repo, out), "private-file", /catalog\/lineage\.json does not ship/);
  writeFiles(path.join(repo, "catalog"), { "taxonomy.json": "not json\n" });
  says(run(repo, out), "build", /catalog build failed/);
});

test("the caps: the whole catalog, what it adds to the tarball, items per sub", (t) => {
  const noise = crypto.randomBytes(8 * 1024 * 1024 + 1);
  const r = world(t, { change: (a, find) => a[find(".tgz")].set("package/dist/catalog/shards/extra.jsonl", noise) });
  says(r, "caps", /the whole catalog is \d+ bytes/);
  says(r, "caps", /adds about [\d,]+ B gzip to the tarball \(at most 3,145,728\)/);

  const many = Array.from({ length: 15 }, (_, i) => makeItem(`crate-${String(i).padStart(2, "0")}`));
  const { repo } = releaseRepo(t);
  const out = pack(t, repo);
  for (const item of many) writeFiles(path.join(repo, "catalog"), itemFiles(item));
  says(run(repo, out), "caps", /debug\/triage holds 1\d live items \(at most 14\)/);
});

test("credit: the notices and the page rebuild byte for byte, every source is named, no spare licence", (t) => {
  const edit = (file, more) => (repo) => fs.appendFileSync(path.join(repo, ...file.split("/")), more);
  says(world(t, { repo: edit("docs/catalog-credits.md", "A line by hand.\n") }), "notices", /docs\/catalog-credits\.md differs/);
  says(world(t, { repo: edit("catalog/THIRD_PARTY_NOTICES.md", "A line by hand.\n") }), "notices", /THIRD_PARTY_NOTICES\.md differs/);
  says(world(t, { change: (a) => everywhere(a, "notices/THIRD_PARTY_NOTICES.md", append) }), "notices", /the shipped notices differ/);
  says(world(t, { repo: (repo) => fs.writeFileSync(path.join(repo, "catalog", "licenses", "Apache-2.0.txt"), "text\n") }), "notices", /Apache-2\.0\.txt: no item's source uses it/);
  says(world(t, { repo: (repo) => fs.writeFileSync(path.join(repo, "catalog", "licenses", "GPL-3.0.txt"), "text\n") }), "notices", /GPL-3\.0\.txt: not a licence an item may use/);
  says(world(t, { repo: (repo) => fs.rmSync(path.join(repo, "catalog", "licenses", "MIT.txt")) }), "notices", /crate-count: licenses\/MIT\.txt is missing/);
  says(world(t, {
    repo: (repo) => {
      const file = path.join(repo, "catalog", "items", "debug", "crate-count", "meta.json");
      const meta = JSON.parse(fs.readFileSync(file, "utf8"));
      delete meta.provenance.upstream;
      fs.writeFileSync(file, `${JSON.stringify(meta, null, 2)}\n`);
    },
  }), "notices", /crate-count is adapted and names no source/);
});

test("shipped catalog text that a flows release rule would stop", (t) => {
  const items = [...releaseItems(), makeItem("run-walk", {}, { body: "# Run walk\n\nThen call flows-state by hand." })];
  says(world(t, { items }), "flows-text", /run-walk: item\.md: a flows command/);
});

test("a missing catalog skill and a program file the catalog command imports", (t) => {
  const { repo } = releaseRepo(t);
  const drop = (part, end) => pack(t, repo, (a, find) => {
    const files = a[find(part)];
    files.delete([...files.keys()].find((n) => n.endsWith(end)));
  });
  says(run(repo, drop("legacy", "catalog-guide/SKILL.md")), "skills", /legacy.*the skill catalog-guide is missing/);
  says(run(repo, drop("claude-code-marketplace-9", "server/src/catalog/runtime/cli.mjs")), "server", /server\/src\/catalog\/runtime\/cli\.mjs missing/);
  says(run(repo, drop("product-repo", "server/catalog.mjs")), "server", /server\/catalog\.mjs missing/);
  says(run(repo, drop(".tgz", "bin/catalog.mjs")), "server", /bin\/catalog\.mjs missing/);
});

test("a released id may only leave through renames.json, and the changes since the release are counted", (t) => {
  const { repo } = releaseRepo(t);
  const out = pack(t, repo);
  fs.writeFileSync(path.join(repo, "catalog", "shipped-ids.lock"), "# ids\ngone-walk\norchard-check\n");
  says(run(repo, out), "removed", /gone-walk was released and is gone/);

  fs.rmSync(path.join(repo, "catalog", "shipped-ids.lock"));
  fs.copyFileSync(path.join(repo, "catalog", "catalog.lock.json"), path.join(repo, "catalog", "released.lock.json"));
  const same = run(repo, out);
  assert.deepEqual(same.problems, []);
  assert.match(same.notes.join("\n"), /since release 9\.9\.9: 0 added, 0 changed, 0 removed/);
});

test("the attestation: every field it must have, as the owner's tool writes it", (t) => {
  const { repo } = releaseRepo(t);
  const file = path.join(repo, "catalog", "generated", "attestation.json");
  const good = attest(repo);
  const reasons = (opts = {}) => attestationReasons(repo, { lock: lockOf(repo), changed: true, today: TODAY, ...opts }).join("\n");
  assert.equal(reasons(), "");
  const of = (over, opts) => {
    attest(repo, over);
    return reasons(opts);
  };
  const n = good.ck77Pass.length;
  assert.equal(good.stages.eval, n - 1, "one waived item needs no trigger set");
  for (const [over, pattern] of [
    [{ schema: 2 }, /unknown attestation schema/],
    [{ extra: 1 }, /keys differ: unknown extra/],
    [{ filesSha: undefined }, /keys differ: no filesSha/],
    [{ treeSha: "0".repeat(64) }, /tree sha differs[\s\S]*another tree than the attestation/],
    [{ filesSha: "0".repeat(64) }, /content bytes differ/],
    [{ denyTermCount: 0 }, /no deny list was used/],
    [{ denyListHash: "" }, /no deny list was used/],
    [{ secretsScan: "fail" }, /secret scan did not pass/],
    [{ date: "2026-12-21" }, /dated ahead/],
    [{ date: "soon" }, /no date/],
    [{ date: "2026-12-05" }, /older than 14 days/],
    [{ stages: { ...good.stages, review: n - 1 } }, /stage review covers 2 of 3 items/],
    [{ stages: { ...good.stages, scrub: n + 1 } }, /stage scrub/],
    [{ stages: { ...good.stages, eval: n - 2 } }, /stage eval covers 1 items and 1 are waived, of 3/],
    [{ stages: { ...good.stages, eval: n } }, /stage eval/],
    [{ ck77Pass: good.ck77Pass.slice(1) }, /credit check does not cover/],
    [{ reviewedItems: n + 1 }, /reviewedItems/],
    [{ decisionRecords: -1 }, /decisionRecords/],
    [{ evidenceRowsInLineage: 1 }, /without its decision record/],
    [{ forgeVersion: "" }, /forgeVersion/],
    [{ memoryCommit: "main" }, /not a commit id/],
    [{ memoryCommit: "d".repeat(40) }, /memoryCommit d{40} not found in this clone: fetch full history or re-attest/],
  ]) assert.match(of(over), pattern, JSON.stringify(over));

  assert.equal(of({ date: "2026-12-06" }), "", "14 days old is still current");
  assert.equal(of({ date: "2026-10-01" }, { changed: false }), "", "an unchanged catalog keeps its attestation");

  git(repo, "checkout", "-q", "-b", "side");
  git(repo, "commit", "-q", "--allow-empty", "-m", "side");
  const side = git(repo, "rev-parse", "HEAD");
  git(repo, "checkout", "-q", "main");
  assert.match(of({ memoryCommit: side }), /is not an ancestor of the build commit/);
  assert.equal(of({ memoryCommit: side }, { commit: side }), "");

  attest(repo);
  fs.appendFileSync(path.join(repo, "catalog", "items", "debug", "orchard-check", "meta.json"), "\n");
  assert.equal(reasons(), "the content bytes differ from the attested ones", "spacing the item hash skips");

  fs.writeFileSync(file, "[]\n");
  assert.match(reasons(), /not a JSON object/);
  fs.rmSync(file);
  assert.match(reasons(), /attestation\.json is missing/);
});

test("the release reads the age rule from the last released lock", (t) => {
  const { repo } = releaseRepo(t);
  attest(repo, { date: "2026-10-01" });
  says(run(repo, pack(t, repo)), "attestation", /older than 14 days/);
  fs.copyFileSync(path.join(repo, "catalog", "catalog.lock.json"), path.join(repo, "catalog", "released.lock.json"));
  assert.deepEqual(run(repo, pack(t, repo)).problems, []);
});

test("the bench record covers this tree, bank and gates, is current, and passes", (t) => {
  const { repo } = releaseRepo(t);
  const good = record(repo);
  const reasons = () => evalReasons(repo, { lock: lockOf(repo), today: TODAY }).join("\n");
  const of = (over) => {
    record(repo, over);
    return reasons();
  };
  assert.equal(reasons(), "");
  const dev = good.metrics.dev;
  for (const [over, pattern] of [
    [{ schema: 2 }, /unknown eval record schema/],
    [{ lock_hash: "0".repeat(64) }, /another catalog tree/],
    [{ bank_sha: "0".repeat(64) }, /another query bank/],
    [{ thresholds_sha: "0".repeat(64) }, /other thresholds/],
    [{ date: "2026-12-05" }, /older than 14 days/],
    [{ metrics: { dev, frozen: { ...dev, hit_at_1: 0.69 } } }, /^frozen hit_at_1 is 0\.69, the gate is at least 0\.7$/],
    [{ metrics: { dev: { ...dev, harmful_sibling_rate: 0.16 }, frozen: dev } }, /^dev harmful_sibling_rate is 0\.16, the gate is at most 0\.15$/],
    [{ metrics: { dev } }, /frozen recall_at_5 is not recorded/],
    [{ passed: false }, /did not pass/],
    [{ passed: undefined }, /did not pass/],
    [{ triggers: { items: 3, failing: ["crate-count"] } }, /trigger sets/],
    [{ triggers: { items: 2, failing: [] } }, /trigger sets/],
    [{ read_as_accepted: 3 }, /3 items read as accepted/],
    [{ search_sha: "0".repeat(64) }, /other search inputs/],
  ]) assert.match(of(over), pattern, JSON.stringify(over));

  writeFiles(repo, { "evals/catalog/thresholds.json": { hit_at_1: { gate: 0.95 } } });
  assert.match(of({}), /dev hit_at_1 is 0\.9, the gate is at least 0\.95/, "a raised gate holds");
  writeFiles(repo, { "evals/catalog/thresholds.json": { hit_at_1: { gate: 0.1 } } });
  assert.match(of({ metrics: { dev: { ...dev, hit_at_1: 0.5 }, frozen: dev } }), /at least 0\.7/, "a gate under the floor is the floor");
  writeFiles(repo, { "evals/catalog/heldout.jsonl": "{}\n" });
  assert.match(of({}), /heldout hit_at_1 is not recorded/, "once there is a held-out set");
  fs.rmSync(path.join(repo, "catalog", "generated", "eval-record.json"));
  assert.match(reasons(), /eval-record\.json is missing/);
});

test("a prerelease is held to the beta gate and a stable version of the same tree is not let through", (t) => {
  const { repo } = releaseRepo(t);
  const beta = { gate: 0.66, date: TODAY, reason: "invented", history: [{ gate: 0.66 }] };
  const put = (over = {}) => writeFiles(repo, { "evals/catalog/thresholds.json": { hit_at_1: { gate: 0.7, beta: { ...beta, ...over } } } });
  put();
  const metrics = (value) => ({ ...record(repo).metrics.dev, ...value });
  const of = (version, value) => {
    record(repo, { metrics: { dev: metrics({}), frozen: metrics(value) } });
    return evalReasons(repo, { lock: lockOf(repo), today: TODAY, version }).join("\n");
  };
  assert.equal(of("9.9.9-beta.1", { hit_at_1: 0.67 }), "");
  assert.equal(of("9.9.9", { hit_at_1: 0.67 }), "frozen hit_at_1 is 0.67, the gate is at least 0.7");
  assert.equal(of("9.9.9-beta.1", { hit_at_1: 0.65 }), "frozen hit_at_1 is 0.65, the beta gate is at least 0.66");
  assert.match(of("9.9.9-beta.1", { recall_at_5: 0.89 }), /^frozen recall_at_5 is 0\.89, the gate is at least 0\.9$/, "no beta gate in the file, so the stable one");
  put({ gate: 0.5, history: [{ gate: 0.5 }] });
  const loose = of("9.9.9-beta.1", { hit_at_1: 0.67 });
  assert.match(loose, /thresholds\.json: hit_at_1: beta gate 0\.5 is looser than 0\.66/);
  assert.match(loose, /frozen hit_at_1 is 0\.67, the gate is at least 0\.7/, "a broken beta gate is not used");
});

test("the report says which gates held, what is missing to stable, and names every exception", (t) => {
  const { repo } = releaseRepo(t);
  const out = pack(t, repo);
  assert.match(run(repo, out).notes.join("\n"), /^gates: the stable ones, for 9\.9\.9$/m);
  assert.doesNotMatch(run(repo, out).notes.join("\n"), /exempt/);

  writeFiles(repo, {
    "package/package.json": { version: "9.9.9-beta.1" },
    "catalog/eval-exempt.json": { schema: 1, items: [{ id: "crate-count", reason: "an invented reason" }] },
    "evals/catalog/thresholds.json": { hit_at_1: { gate: 0.95, beta: { gate: 0.66, date: TODAY, reason: "invented", history: [{ gate: 0.66 }] } } },
  });
  const notes = run(repo, out).notes.join("\n");
  assert.match(notes, /^gates: 9\.9\.9-beta\.1 is a prerelease, held to the beta gate of hit_at_1 0\.66 \(stable 0\.95\)/m);
  assert.match(notes, /^missing to a stable release: dev hit_at_1 0\.9 of 0\.95, frozen hit_at_1 0\.9 of 0\.95$/m);
  assert.match(notes, /^trigger share, exempt: crate-count \(an invented reason\)$/m);
});

test("an exception added after the bench run needs a new run", (t) => {
  const { repo } = releaseRepo(t);
  writeFiles(repo, { "catalog/eval-exempt.json": { schema: 1, items: [{ id: "crate-count", reason: "an invented reason" }] } });
  assert.match(evalReasons(repo, { lock: lockOf(repo), today: TODAY }).join("\n"), /other search inputs/);
});

test("the projection line says where the planned catalog lands", () => {
  const files = new Map([["rows.jsonl", Buffer.alloc(3000)]]);
  assert.match(projectionLine(files, 3, { items: 10, bytesPerItem: 1000, unpackedPerItem: 2000 }), /^catalog size: 3 items ship 3,000 B \(1,000 B an item, \d+ B gzip\); 10 items of the planned size \(1,000 B each\) come to about 10,000 B, within the limit of 8,388,608 B; unpacked 3,000 B, about 20,000 B then, within the limit of 16,777,216 B \(a limit is reached at about 8388 items\)$/);
  // What is unpacked counts as unpacked, and the nearer of the two limits is the one named.
  const two = new Map([["postings.json.gz", gzipped(Buffer.alloc(3000))]]);
  assert.match(projectionLine(two, 3, { items: 10, bytesPerItem: 1000, unpackedPerItem: 2_000_000 }), /unpacked 3,000 B, about 20,000,000 B then, over the limit of 16,777,216 B \(a limit is reached at about 8 items\)$/);
  assert.match(projectionLine(files, 3), /614 items.*within the limit of 8,388,608 B;.*within the limit of 16,777,216 B \(a limit is reached at about \d+ items\)$/);
});

test("a bundle that is not reviewed does not ship", (t) => {
  const { repo } = releaseRepo(t, { bundle: { status: "proposed" } });
  says(run(repo, pack(t, repo)), "status", /orchard-set is proposed: only reviewed bundles ship/);
});

test("the attestation covers every source file that reaches the shipped data", (t) => {
  for (const name of ["taxonomy.json", "vocab.json", "synonyms.json", "detect-rules.json", "shipped-names.json", "renames.json", "planned.json", "eval-exempt.json"]) {
    const { repo } = releaseRepo(t);
    const file = path.join(repo, "catalog", name);
    if (fs.existsSync(file)) fs.appendFileSync(file, "\n");
    else writeFiles(repo, { [`catalog/${name}`]: { schema: 1, names: {} } });
    assert.match(attestationReasons(repo, { lock: lockOf(repo), changed: false, today: TODAY }).join("\n"), /content bytes differ/, name);
  }
});

/** A blurb of the first category, rewritten: it is served to the model and no item changes. */
function reword(repo) {
  const file = path.join(repo, "catalog", "taxonomy.json");
  const taxonomy = json(repo, "catalog", "taxonomy.json");
  Object.values(taxonomy.categories)[0].blurb = "Changed after the review.";
  fs.writeFileSync(file, `${JSON.stringify(taxonomy, null, 2)}\n`);
  writeGenerated(repo);
}

test("a change to shipped text outside the items is a changed catalog, for the age rule too", (t) => {
  const { repo } = releaseRepo(t);
  fs.copyFileSync(path.join(repo, "catalog", "catalog.lock.json"), path.join(repo, "catalog", "released.lock.json"));
  reword(repo);
  attest(repo, { date: "2026-10-01" });
  record(repo);
  says(run(repo, pack(t, repo)), "attestation", /older than 14 days/);
});

test("the bench record is for the index, the trigger sets and the ranking code it measured", (t) => {
  const { repo } = releaseRepo(t);
  record(repo);
  const reasons = () => evalReasons(repo, { lock: lockOf(repo), today: TODAY }).join("\n");
  assert.equal(reasons(), "");
  writeFiles(repo, { "catalog/synonyms.json": { schema: 1, pairs: [["crate", "box"]] } });
  assert.match(reasons(), /other search inputs/);
});

test("the router's grep files are the ones catalog/ builds to, in every copy that carries them", (t) => {
  const { repo } = releaseRepo(t);
  const check = (change) => run(repo, pack(t, repo, change));
  const refs = (files) => [...files.keys()].filter((name) => name.includes("catalog-guide/references/"));
  for (const part of ["claude-code-marketplace-9", "marketplace-legacy", "product-repo", ".tgz"]) {
    const edited = check((a, find) => {
      const files = a[find(part)];
      const name = refs(files).find((n) => n.endsWith("shelves.md"));
      files.set(name, append(files.get(name)));
    });
    says(edited, "router-files", /not what catalog\/ builds to: shelves\.md/);
    says(check((a, find) => refs(a[find(part)]).forEach((name) => a[find(part)].delete(name))), "router-files", /not what catalog\/ builds to: /);
  }
  says(check((a, find) => {
    const files = a[find("claude-code-marketplace-9")];
    files.set(refs(files)[0].replace(/[^/]+$/, "idx-extra.md"), Buffer.from("| extra |\n"));
  }), "router-files", /idx-extra\.md/);
});
