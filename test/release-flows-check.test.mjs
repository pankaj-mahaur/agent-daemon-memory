// The release check for flows, "flows complete" (plugin-skills-workflows 12 v16.2; it replaced
// F1r's "nothing of flows"): flows ships with memory, so a release build must hold all of it where
// it belongs (the npm package's flows source and CLI verb, the flow plugin in both Claude Code
// marketplaces with matching versions and the dependency on memory) and none of it where it does
// not (the legacy marketplace, the other hosts, the memory plugin, the packs).

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { crc32, deflateRawSync, gzipSync } from "node:zlib";
import { checkRelease, dependencyRange, entryText, flowsHits, readTgz, readZip } from "../scripts/release-flows-check.mjs";
import { build as buildHosts, flowsDependencyRange } from "../scripts/build-host-packages.mjs";
import { build as buildPackage } from "../scripts/build-memory-package.mjs";

const WORKFLOWS = new URL("../.github/workflows/", import.meta.url);
const CLEAN_SERVER = "export const tools = ['memory_search'];\n// workflows and OAuth flows are words, not the flows layer\n";

// A small tar.gz writer for fixtures, as npm pack writes them: ustar, and a pax
// "x" header before an entry whose name is too long for one.
function tgzOf(files) {
  const header = (name, size, type) => {
    const h = Buffer.alloc(512);
    h.write(name.slice(0, 100), 0);
    h.write("0000644\0", 100);
    h.write("0000000\0", 108);
    h.write("0000000\0", 116);
    h.write(`${size.toString(8).padStart(11, "0")}\0`, 124);
    h.write("00000000000\0", 136);
    h.write(type, 156);
    h.write("ustar\0", 257);
    h.write("00", 263);
    h.fill(32, 148, 156);
    let sum = 0;
    for (const b of h) sum += b;
    h.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
    return h;
  };
  const pad = (b) => Buffer.concat([b, Buffer.alloc((512 - (b.length % 512)) % 512)]);
  const blocks = [];
  for (const { name, data } of files) {
    const body = Buffer.from(data);
    if (Buffer.byteLength(name) > 100) {
      const rec = ` path=${name}\n`;
      let len = rec.length + 2;
      while (`${len}${rec}`.length !== len) len++;
      const pax = Buffer.from(`${len}${rec}`);
      blocks.push(header("PaxHeader", pax.length, "x"), pad(pax));
    }
    blocks.push(header(name.slice(0, 100), body.length, "0"), pad(body));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

// A small zip writer for fixtures: entry 0 stored, the rest deflated.
function zipOf(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  files.forEach(({ name, data }, i) => {
    const raw = Buffer.from(data);
    const method = i === 0 ? 0 : 8;
    const body = method ? deflateRawSync(raw) : raw;
    const n = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(crc32(raw), 14);
    lh.writeUInt32LE(body.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(crc32(raw), 16);
    ch.writeUInt32LE(body.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(n.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, body);
    central.push(ch, n);
    offset += lh.length + n.length + body.length;
  });
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}


const VERSION = "3.4.0";
const RANGE = ">=3.4.0-0 <4";
const dep = [{ name: "agent-daemon-memory", version: RANGE }];
const FLOW_TREE = (extra = {}) => ({
  ".claude-plugin/marketplace.json": JSON.stringify({ name: "agent-daemon", plugins: [{ name: "agent-daemon-memory", version: VERSION }, { name: "flow", version: VERSION, dependencies: dep, ...(extra.entry ?? {}) }] }),
  "plugins/flow/.claude-plugin/plugin.json": JSON.stringify({ name: "flow", version: VERSION, dependencies: dep, ...(extra.manifest ?? {}) }),
  "plugins/flow/hooks/hooks.json": "{}",
  "plugins/flow/server/flows.mjs": "// entry\n",
  "plugins/flow/server/src/flows/state.mjs": "export {}\n",
  "plugins/flow/scripts/flows-apply": "#!/bin/sh\n",
  "plugins/flow/scripts/flows-pointer-check": "#!/bin/sh\n",
  "plugins/flow/README.md": "# flows\n",
  "plugins/flow/LICENSE": "MIT\n",
  "plugins/flow/skills/build/SKILL.md": "---\nname: build\n---\n",
  "plugins/flow/agents/planner.md": "---\nname: planner\n---\n",
  "plugins/flow/workflows/build-run.js": "// workflow\n",
  "plugins/agent-daemon-memory/server/server.mjs": CLEAN_SERVER,
});

// A complete release build's out/ folder: the flows pieces where they belong.
function complete(opts = {}) {
  const out = mkdtempSync(join(tmpdir(), "ad-flowscheck-"));
  const put = (rel, text) => {
    mkdirSync(dirname(join(out, rel)), { recursive: true });
    writeFileSync(join(out, rel), text);
  };
  put("npm/package.json", JSON.stringify({ name: "agent-daemon-memory", version: VERSION }));
  put("npm/dist/src/memory-install/cli.mjs", 'if (cmd === "flows") return flowsMain();\n');
  put("npm/dist/src/flows/cli.mjs", "export const flowsMain = () => 0;\n");
  put("npm/dist/src/mcp/memory-server.mjs", CLEAN_SERVER);
  const tree = { ...FLOW_TREE(opts), ...(opts.drop ? Object.fromEntries(opts.drop.map((k) => [k, undefined])) : {}) };
  for (const [rel, text] of Object.entries(tree)) {
    if (text === undefined) continue;
    put(`hosts/claude-code/${rel}`, text);
    put(`hosts/product-repo/${rel}`, text);
  }
  put("hosts/cursor/agent-daemon-memory/README.md", "hi");
  put(`dist/agent-daemon-memory-${VERSION}.tgz`, tgzOf([{ name: "package/package.json", data: "{}" }, { name: "package/dist/src/memory-install/cli.mjs", data: 'if (cmd === "flows") return flowsMain();\n' }, { name: "package/dist/src/flows/cli.mjs", data: "export {}\n" }, ...(opts.tgz ?? [])]));
  put(`dist/agent-daemon-memory-claude-code-marketplace-${VERSION}.zip`, zipOf(Object.entries(FLOW_TREE(opts)).map(([name, data]) => ({ name, data }))));
  put(`dist/agent-daemon-memory-cursor-${VERSION}.zip`, zipOf([{ name: "agent-daemon-memory/README.md", data: "hi" }, ...(opts.cursorZip ?? [])]));
  for (const [rel, text] of Object.entries(opts.files ?? {})) put(rel, text);
  return out;
}

const run = (out, opts = {}) => checkRelease({ out, ...opts });
const withBuild = (opts, fn) => {
  const out = complete(opts);
  try {
    return fn(out);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
};
const problems = (r) => [...r.hits.map((h) => `${h.why} in ${h.where}`), ...r.incomplete].join("\n");

test("a complete build passes: flows in the npm package and the plugins/flow tree of both marketplaces", () => {
  withBuild({}, (out) => {
    const r = run(out);
    assert.equal(r.ok, true, problems(r));
    assert.equal(r.version, VERSION);
    assert.ok(r.scanned > 20, `scanned ${r.scanned}`);
  });
});

test("an incomplete build fails: every missing flows piece is named", () => {
  for (const [drop, want] of [
    [["plugins/flow/server/flows.mjs"], /plugins\/flow\/server\/flows\.mjs is missing/],
    [["plugins/flow/hooks/hooks.json"], /hooks\/hooks\.json is missing/],
    [["plugins/flow/scripts/flows-apply"], /scripts\/flows-apply is missing/],
    [["plugins/flow/workflows/build-run.js"], /workflows\/ is empty or missing/],
    [["plugins/flow/agents/planner.md"], /agents\/ is empty or missing/],
    [["plugins/flow/skills/build/SKILL.md"], /skills\/ is empty or missing/],
    [["plugins/flow/.claude-plugin/plugin.json"], /plugin\.json is missing/],
  ]) {
    withBuild({ drop }, (out) => {
      const r = run(out);
      assert.equal(r.ok, false, drop[0]);
      assert.match(problems(r), want, drop[0]);
    });
  }
  // claude.ai refuses a plugin with a bin/ folder.
  withBuild({ files: { "hosts/claude-code/plugins/flow/bin/flows-apply": "#!/bin/sh\n" } }, (out) => {
    assert.match(problems(run(out)), /plugins\/flow\/bin\/ exists/);
  });
  // The npm package without the flows source or its verb.
  withBuild({ files: {} }, (out) => {
    rmSync(join(out, "npm", "dist", "src", "flows"), { recursive: true, force: true });
    assert.match(problems(run(out)), /src\/flows\/cli\.mjs\) is missing/);
  });
  withBuild({}, (out) => {
    writeFileSync(join(out, "npm", "dist", "src", "memory-install", "cli.mjs"), "export {};\n");
    assert.match(problems(run(out)), /flows CLI verb is missing/);
  });
});

test("versions and the dependency range must agree across package.json, plugin.json and the marketplace entry", () => {
  for (const [extra, want] of [
    [{ manifest: { version: "3.3.0" } }, /manifest is 3\.3\.0, the release 3\.4\.0/],
    [{ entry: { version: "3.3.0" } }, /entry is 3\.3\.0, the release 3\.4\.0/],
    [{ manifest: { dependencies: [{ name: "agent-daemon-memory", version: "^3.4" }] } }, /manifest must depend on agent-daemon-memory >=3\.4\.0-0 <4/],
    [{ manifest: { dependencies: [] } }, /manifest must depend on/],
    [{ entry: { dependencies: undefined } }, /entry must depend on/],
    [{ manifest: { name: "flows" } }, /named flows/],
  ]) {
    withBuild(extra, (out) => {
      const r = run(out);
      assert.equal(r.ok, false, JSON.stringify(extra));
      assert.match(problems(r), want);
    });
  }
});

test("flows pieces where they do not belong fail: legacy marketplace, other hosts, memory plugin, packs", () => {
  for (const [opts, why] of [
    [{ files: { "hosts-legacy/claude-code/plugins/flow/server/flows.mjs": "x" } }, "the flows server entry"],
    [{ files: { "hosts-legacy/claude-code/plugins/flow/.claude-plugin/plugin.json": "{}" } }, "the flows plugin"],
    [{ files: { "hosts/gemini/server/src/flows/state.mjs": "export {}\n" } }, "the flows source folder"],
    [{ cursorZip: [{ name: "agent-daemon-memory/server/workflows/build-run.js", data: "x" }] }, "a flows workflow script"],
    [{ files: { "hosts/claude-code/plugins/agent-daemon-memory/server/src/flows/state.mjs": "export {}\n" } }, "the flows source folder"],
    [{ files: { "hosts/claude-code/plugins/agent-daemon-memory/hooks/hooks.json": '{"command":"node","args":["x/flows.mjs","guard"]}' } }, "the flows run guard hook"],
    [{ files: { "npm/plugins/flow/README.md": "x" } }, "the flows plugin"],
    [{ files: { "hosts/claude-code/plugins/flow-engineering/README.md": "x" } }, "a flows pack plugin"],
    [{ tgz: [{ name: "package/flows/packs/engineering/x.md", data: "x" }] }, "the flows packs' source folder"],
  ]) {
    withBuild(opts, (out) => {
      const r = run(out);
      assert.equal(r.ok, false, why);
      assert.ok(r.hits.some((h) => h.why === why), `${why}: ${problems(r)}`);
    });
  }
});

test("memory's own shared files may carry flows' entries (self-protection, ledger kinds, skill marker)", () => {
  withBuild({ files: {
    "hosts/claude-code/plugins/agent-daemon-memory/server/src/hooks/self-protect-state.mjs": "const R = /^refs\\/flows\\//; // refs/flows/\n",
    "hosts/cursor/agent-daemon-memory/server/src/memory-install/ledger2.mjs": 'if (item.kind === "allow-rule") {}\n',
    "npm/dist/src/memory-install/codex-skills.mjs": 'const M = ".flows-skill.json";\n',
  } }, (out) => {
    const r = run(out);
    assert.equal(r.ok, true, problems(r));
  });
});

test("flowsHits classifies by path and text, and plain words are not hits", () => {
  assert.deepEqual(flowsHits("x/src/flows", ""), [{ where: "x/src/flows", why: "the flows source folder", kind: "source" }]);
  assert.deepEqual(flowsHits("x/workflows/a.md", "OAuth flows; ad workflows"), []);
  assert.deepEqual(flowsHits("npm/dist/src/memory-install/skills.mjs", 'const M = ".flows-skill.json";'), [{ where: "npm/dist/src/memory-install/skills.mjs", why: "the flows skill marker", kind: "shared" }]);
  assert.deepEqual(flowsHits("npm/dist/src/memory-install/ledger2.mjs", "an agent file; allow rules"), []);
});

test("the dependency range formula here and in the builder agree", () => {
  for (const v of ["3.4.0", "3.4.1", "3.4.0-rc.1", "3.5.2"]) assert.equal(dependencyRange(v), flowsDependencyRange(v), v);
  assert.equal(dependencyRange("3.4.0"), RANGE);
});

// The real thing: the claude-code and product-repo marketplaces and the npm package, built here.
test("a real build is complete, and removing the flow plugin from it, or the dependency, fails the check", () => {
  const out = mkdtempSync(join(tmpdir(), "flows-complete-"));
  try {
    const { version } = buildHosts({ out: join(out, "hosts"), targets: ["claude-code", "product-repo"] });
    buildPackage({ out: join(out, "npm") });
    const real = run(out, { version });
    assert.equal(real.ok, true, problems(real));
    const mk = JSON.parse(readFileSync(join(out, "hosts", "claude-code", ".claude-plugin", "marketplace.json"), "utf8"));
    assert.deepEqual(mk.plugins.map((p) => p.name), ["agent-daemon-memory", "flow"]);
    assert.deepEqual(mk.plugins[1].dependencies, [{ name: "agent-daemon-memory", version: flowsDependencyRange(version) }]);
    const pj = join(out, "hosts", "claude-code", "plugins", "flow", ".claude-plugin", "plugin.json");
    const manifest = JSON.parse(readFileSync(pj, "utf8"));
    writeFileSync(pj, JSON.stringify({ ...manifest, dependencies: [] }));
    assert.match(problems(run(out, { version })), /manifest must depend on/);
    writeFileSync(pj, JSON.stringify(manifest));
    rmSync(join(out, "hosts", "product-repo", "plugins", "flow"), { recursive: true, force: true });
    assert.match(problems(run(out, { version })), /product-repo.*plugins\/flow\/.*missing/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("the shell-form (legacy) marketplace carries memory only", () => {
  const out = mkdtempSync(join(tmpdir(), "flows-legacy-"));
  try {
    buildHosts({ out: join(out, "legacy"), targets: ["claude-code"], hookForm: "string" });
    const mk = JSON.parse(readFileSync(join(out, "legacy", "claude-code", ".claude-plugin", "marketplace.json"), "utf8"));
    assert.deepEqual(mk.plugins.map((p) => p.name), ["agent-daemon-memory"]);
    assert.equal(existsSync(join(out, "legacy", "claude-code", "plugins", "flow")), false);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("the readers: tar (with a pax long name) and zip, stored and deflated", () => {
  const long = `package/${"d/".repeat(70)}src/flows/x.mjs`;
  const tar = readTgz(tgzOf([{ name: long, data: "a" }, { name: "package/b.txt", data: "bee" }]));
  assert.deepEqual(tar.map((e) => e.name).sort(), [long, "package/b.txt"].sort());
  assert.equal(tar.find((e) => e.name === "package/b.txt").data.toString(), "bee");
  const zip = readZip(zipOf([{ name: "a.txt", data: "stored" }, { name: "b.txt", data: "deflated ".repeat(50) }]));
  assert.deepEqual(zip.map((e) => [e.name, e.data.toString().slice(0, 9)]), [["a.txt", "stored"], ["b.txt", "deflated "]]);
});

test("release-memory.yml runs the flows check on the built artifacts, before they are uploaded", () => {
  const y = readFileSync(new URL("release-memory.yml", WORKFLOWS), "utf8");
  const build = y.indexOf("node scripts/release-memory-build.mjs");
  const check = y.indexOf("node scripts/release-flows-check.mjs --out \"$RUNNER_TEMP/out\"");
  const upload = y.indexOf("uses: actions/upload-artifact");
  assert.ok(build > 0 && check > build && upload > check, "build → flows check → upload");
  assert.doesNotMatch(y, /Nothing of flows|nothing of the flows layer/i, "the old 'no flows' wording is gone");
});

test("a packed catalog file is read through, and one that does not unpack is left to the catalog check", () => {
  const text = "a line of shipped text\n";
  const name = "package/dist/catalog/shards/debug.jsonl.gz";
  assert.equal(entryText(name, gzipSync(text)), text);
  assert.equal(entryText(name, Buffer.from("cut")), "");
  assert.equal(entryText("package/dist/other/a.gz", gzipSync(text)), "", "only the catalog's own files");
  assert.equal(entryText("a.txt", Buffer.from(text)), text);
});
