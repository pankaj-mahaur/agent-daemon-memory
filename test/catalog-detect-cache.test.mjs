// The fact cache: when it is kept, when the fingerprint throws it away, its size, and how long reading
// it (a hook) and looking again (a CLI or MCP call) take. Temp homes and invented projects only.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { detect } from "../src/catalog/runtime/detect.mjs";
import { MAX_CACHE_BYTES, fingerprint, fitFacts, loadDetectData, projectKeyFor, readFacts, workspacesOf } from "../src/catalog/runtime/profile.mjs";
import { within } from "../testkit/timing.mjs";
import { cleanup, tempHomeEnv, tmpDir } from "../testkit/verify-fixtures.mjs";

after(cleanup);

const pkg = (over = {}) => JSON.stringify({ name: "orchard-demo", dependencies: { react: "1.0.0" }, ...over });

function write(dir, files) {
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
}

/** A temp home and a project in it that ad already knows (the process's HOME follows the home). */
function world(files, { known = true } = {}) {
  const { home, env } = tempHomeEnv();
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  const dir = fs.realpathSync(tmpDir("ad-detect-cache-"));
  write(dir, files);
  const key = known ? projectKeyFor(dir, { env, create: true }) : null;
  return { env, dir, key, file: key && path.join(env.AD_ROOT, "state", "packs", "catalog", `${key}.json`) };
}

const tags = (facts) => facts.stack.map((t) => t.tag).sort();
const stored = (f) => JSON.parse(fs.readFileSync(f.file, "utf8"));
const later = new Date("2030-01-01T00:00:00Z");

test("a look is stored under the project's key and answers from there while nothing changed", () => {
  const f = world({ "package.json": pkg() });
  const first = detect(f.dir, { env: f.env, now: new Date("2026-01-01T00:00:00Z") });
  assert.deepEqual(Object.keys(first), ["format", "fp", "at", "stack", "field", "monorepo", "host"]);
  assert.deepEqual(stored(f), first);
  assert.deepEqual(detect(f.dir, { env: f.env, now: later }), first, "the same look, not a new one");
  assert.deepEqual(readFacts(f.dir, { env: f.env }), first);
});

test("a changed, added or removed manifest or settings file makes the cache stale", () => {
  const f = world({ "package.json": pkg() });
  const fresh = () => detect(f.dir, { env: f.env });
  const stale = (change, expected) => {
    change();
    assert.equal(readFacts(f.dir, { env: f.env }), null, "a hook shows nothing");
    const facts = fresh();
    for (const tag of expected) assert.ok(tags(facts).includes(tag), `${tag} in ${tags(facts)}`);
    assert.deepEqual(readFacts(f.dir, { env: f.env }), facts);
    return facts;
  };
  fresh();
  stale(() => write(f.dir, { "package.json": pkg({ dependencies: { react: "1.0.0", zod: "1.0.0" } }) }), ["zod"]);
  stale(() => write(f.dir, { "requirements.txt": "flask\n" }), ["python", "rest"]);
  stale(() => write(f.dir, { "next.config.js": "" }), ["nextjs"]);
  stale(() => write(f.dir, { ".github/workflows/ci.yml": "" }), ["github-actions"]);
  stale(() => write(f.dir, { "ios/Podfile": "" }), ["ios"]);
  stale(() => write(f.dir, { "README.md": "A command line tool.\n" }), ["node"]);
  const after = stale(() => fs.rmSync(path.join(f.dir, "requirements.txt")), ["node"]);
  assert.ok(!tags(after).includes("python"), tags(after).join());
});

test("a source file added beside a manifest does not; a folder with no manifest notices its first files", () => {
  const code = world({ "package.json": pkg() });
  const first = detect(code.dir, { env: code.env });
  write(code.dir, { "src/extra.ts": "" });
  assert.deepEqual(readFacts(code.dir, { env: code.env }), first);

  const bare = world({});
  assert.deepEqual(tags(detect(bare.dir, { env: bare.env })), []);
  write(bare.dir, { "main.go": "" });
  assert.equal(readFacts(bare.dir, { env: bare.env }), null);
  assert.deepEqual(tags(detect(bare.dir, { env: bare.env })), ["go"]);
});

test("a workspace's manifest counts, and new rules drop old facts", () => {
  const f = world({ "package.json": pkg({ workspaces: ["apps/*"] }), "apps/web/package.json": pkg() });
  detect(f.dir, { env: f.env });
  write(f.dir, { "apps/web/package.json": pkg({ dependencies: { astro: "1.0.0" } }) });
  assert.equal(readFacts(f.dir, { env: f.env }), null);
  const data = loadDetectData();
  assert.notEqual(fingerprint(f.dir, data), fingerprint(f.dir, { ...data, sha: "0000000000000000" }));
});

test("workspaces come from npm, yarn and pnpm declarations, one level deep", () => {
  const f = world({
    "package.json": pkg({ workspaces: { packages: ["apps/*", "./tools/", "!apps/old", "gone/*", "a/*/b"] } }),
    "pnpm-workspace.yaml": 'packages:\n  - "libs/*" # shared\n  - apps/web\n\nother:\n  - nothing/*\n',
    "apps/web/package.json": "{}",
    "apps/api/x.js": "",
    "tools/x.js": "",
    "libs/ui/x.js": "",
    "nothing/here/x.js": "",
  }, { known: false });
  assert.deepEqual(workspacesOf(f.dir), ["apps/api", "apps/web", "libs/ui", "tools"]);
});

test("a project ad does not know is looked at each time, and nothing is written", () => {
  const f = world({ "package.json": pkg() }, { known: false });
  assert.deepEqual(tags(detect(f.dir, { env: f.env })), ["node", "react"]);
  assert.equal(readFacts(f.dir, { env: f.env }), null);
  assert.equal(fs.existsSync(path.join(f.env.AD_ROOT, "state", "packs", "catalog")), false);
});

test("a cache that is damaged, of another format or a link is not used", () => {
  const f = world({ "package.json": pkg() });
  const first = detect(f.dir, { env: f.env });
  for (const bad of ["{", "null", '{"format":9}', JSON.stringify({ ...first, stack: "react" })]) {
    fs.writeFileSync(f.file, bad);
    assert.equal(readFacts(f.dir, { env: f.env }), null, bad.slice(0, 20));
    assert.deepEqual(tags(detect(f.dir, { env: f.env })), ["node", "react"]);
  }
  const target = path.join(fs.realpathSync(tmpDir("ad-detect-elsewhere-")), "facts.json");
  fs.writeFileSync(target, JSON.stringify(first));
  fs.rmSync(f.file);
  fs.symlinkSync(target, f.file, "file");
  assert.equal(readFacts(f.dir, { env: f.env }), null);
  assert.deepEqual(tags(detect(f.dir, { env: f.env })), ["node", "react"], "a failed write still answers");
});

test("the cache stays within 8 KB by cutting evidence", () => {
  const evidence = Array.from({ length: 5 }, (_, i) => `packages/${"long-folder-name-".repeat(4)}${i}/package.json`);
  const big = { format: 1, fp: "f", at: later.toISOString(), stack: Array.from({ length: 60 }, (_, i) => ({ tag: `tag-${i}`, score: 1, evidence })), field: [], monorepo: true, host: [] };
  const fitted = fitFacts(big);
  assert.ok(Buffer.byteLength(JSON.stringify(fitted)) <= MAX_CACHE_BYTES);
  assert.equal(fitted.stack.length, 60);
});

/** A monorepo with ten packages, two thousand source files and the usual root files. */
function large() {
  const files = { "package.json": pkg({ workspaces: ["packages/*"] }), "tsconfig.json": "{}", "README.md": "A command line tool.\n".repeat(200), "CLAUDE.md": "Notes.\n" };
  for (let p = 0; p < 10; p++) {
    files[`packages/p${p}/package.json`] = pkg();
    files[`packages/p${p}/tsconfig.json`] = "{}";
    for (let i = 0; i < 200; i++) files[`packages/p${p}/src/d${i % 10}/f${i}.ts`] = "";
  }
  return world(files);
}

test("reading the cache takes at most 5 ms, looking again at most 400 ms", () => {
  const f = large();
  const look = within(400, () => {
    fs.rmSync(f.file, { force: true });
    detect(f.dir, { env: f.env });
  });
  assert.ok(look.ok, `detect: ${look.note}`);
  assert.ok(readFacts(f.dir, { env: f.env }), "the cache is there");
  const read = within(5, () => readFacts(f.dir, { env: f.env }), { runs: 10 });
  assert.ok(read.ok, `readFacts: ${read.note}`);
});

// A repository chooses these lines; the MCP server is single-threaded, so a slow parse stops everything.
test("workspace declarations built to backtrack are read at once", () => {
  const f = world({ "package.json": pkg(), "lib/a/package.json": pkg() });
  const took = (files) => {
    write(f.dir, files);
    const started = performance.now();
    const found = workspacesOf(f.dir);
    return { found, ms: performance.now() - started };
  };
  const yaml = (line) => ({ "pnpm-workspace.yaml": `packages:\n${line}\n  - lib/*\n` });
  for (const n of [2000, 60_000]) {
    for (const line of [`  - ${" ".repeat(n)}"a"b`, `  - a${" ".repeat(n)}"x`]) {
      const got = took(yaml(line));
      assert.ok(got.ms < 500, `${n} spaces: ${Math.round(got.ms)} ms`);
      assert.deepEqual(got.found, ["lib/a"], "the good line after it still counts");
    }
  }
  const slashes = took({ "package.json": pkg({ workspaces: [`a${"/".repeat(60_000)}b`, "lib/*"] }), "pnpm-workspace.yaml": "" });
  assert.ok(slashes.ms < 500, `slashes: ${Math.round(slashes.ms)} ms`);
  assert.deepEqual(slashes.found, ["lib/a"]);
});

test("a pnpm entry may be quoted or commented", () => {
  const f = world({
    "pnpm-workspace.yaml": "packages:\r\n  # the rest\r\n  - 'one'\r\n  - \"two\" # note\r\n\r\n  -three\r\n  - '!four'\r\nother:\r\n  - five\r\n",
    "one/x": "", "two/x": "", "three/x": "", "four/x": "", "five/x": "",
  });
  assert.deepEqual(workspacesOf(f.dir), ["one", "three", "two"]);
});

test("a repeated workspace pattern lists its folder once, and only the first 100 patterns are read", (t) => {
  const f = world({ "package.json": pkg({ workspaces: Array.from({ length: 500 }, (_, i) => ["a/*", "./a/*", "a/**"][i % 3]) }), "a/one/package.json": pkg() });
  const listed = t.mock.method(fs, "readdirSync");
  assert.deepEqual(workspacesOf(f.dir), ["a/one"]);
  assert.equal(listed.mock.callCount(), 1);
  listed.mock.restore();
  write(f.dir, { "package.json": pkg({ workspaces: [...Array.from({ length: 100 }, (_, i) => `no-${i}`), "a/one"] }) });
  assert.deepEqual(workspacesOf(f.dir), []);
});

test("every workspace manifest is in the fingerprint, however many files stand before it", () => {
  const places = Array.from({ length: 30 }, (_, i) => `packages/p${String(i).padStart(2, "0")}`);
  const f = world(Object.fromEntries([
    ["package.json", pkg({ workspaces: ["packages/*"] })],
    ...places.flatMap((p) => [[`${p}/package.json`, pkg()], [`${p}/tsconfig.json`, "{}"], [`${p}/README.md`, "Notes."]]),
  ]));
  const data = loadDetectData();
  const before = fingerprint(f.dir, data);
  fs.writeFileSync(path.join(f.dir, places.at(-1), "package.json"), pkg({ dependencies: { next: "16.0.0" } }));
  assert.notEqual(fingerprint(f.dir, data), before);
});
