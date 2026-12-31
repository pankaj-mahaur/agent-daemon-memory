// The catalog's four MCP tools: closed schemas inside their budget, absent by default, listed with
// `--packs catalog` or the user's sealed catalog.serve=on, and answering from the built data. In the Claude Code
// plugin's entry (--plugin) the flag is only the default. And what the server says around them: its instructions,
// and the tools Claude Code loads at the start (guide.tools).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { CATALOG_BUDGET, CATALOG_INSTRUCTIONS, CATALOG_TOOLS, callCatalogTool } from "../src/mcp/catalog-tools.mjs";
import { KINDS } from "../src/catalog/build/schema.mjs";
import { ALWAYS_LOAD, CAPTURE_MODES, CATALOG_TOOL_NAMES, FLOW_TOOL_NAMES, INSTRUCTIONS_MAX, PACK_TOOLS, RECORD_TOOLS, TOOLS, WRAPUP_TOOLS, serverInstructions, toolsFor, withAlwaysLoad } from "../src/mcp/tools.mjs";
import { LIST_HOSTS } from "../scripts/tools-list.mjs";
import { packageVersion } from "../src/catalog/build/build.mjs";
import { PACK_SETTING_DEFS } from "../src/packs/settings.mjs";
import { build } from "../scripts/build-memory-package.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";
import { makeBundle, tempDir, writeFiles } from "../testkit/catalog-tree.mjs";
import { builtData, fillers, wordItem } from "../testkit/catalog-serve.mjs";
import { PRODUCT } from "../src/product.mjs";

test("four read-only tools with closed schemas, inside the budget, named like no other tool", () => {
  assert.deepEqual(CATALOG_TOOLS.map((t) => t.name), [...CATALOG_TOOL_NAMES]);
  assert.ok(CATALOG_TOOLS.length <= CATALOG_BUDGET.tools);
  // As Claude Code gets them, the load-at-start mark included.
  const chars = JSON.stringify(withAlwaysLoad(CATALOG_TOOLS)).length;
  assert.ok(chars <= CATALOG_BUDGET.chars, String(chars));
  const taken = new Set([...TOOLS, ...RECORD_TOOLS, ...WRAPUP_TOOLS, ...PACK_TOOLS].map((t) => t.name).concat(FLOW_TOOL_NAMES));
  for (const tool of CATALOG_TOOLS) {
    assert.ok(!taken.has(tool.name), tool.name);
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.deepEqual({ ...tool.annotations, title: undefined }, { title: undefined, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  }
  assert.deepEqual(CATALOG_TOOLS[0].inputSchema.properties.kind.enum, [...KINDS]);
  assert.deepEqual(CATALOG_TOOLS.at(-1).inputSchema, { type: "object", properties: {}, additionalProperties: false }, "catalog_suggest takes nothing");
});

const items = () => [
  wordItem("lamp-wick", { about: "a lamp wick smokes", siblings: [{ id: "glass-cloud", note: "the glass is cloudy" }] }),
  wordItem("glass-cloud", { about: "the lamp glass is cloudy", siblings: [{ id: "lamp-wick", note: "the wick smokes" }] }),
  ...fillers(),
];

test("each tool answers from the data it is given; a refusal is an error", async (t) => {
  const data = builtData(t, items(), { version: "9.9.9" });
  const home = tempDir(t);
  const call = (name, args) => callCatalogTool(name, args, { env: { HOME: home, AD_ROOT: home }, dirs: [data], version: "9.9.9" });
  assert.match(await call("catalog_search", { query: "lamp wick smokes" }), /\n1 lamp-wick \| /);
  assert.match(await call("catalog_get", { id: "lamp-wick" }), /^catalog item lamp-wick v1 sha /);
  assert.match(await call("catalog_list", { what: "categories", of: "debug" }), /^catalog category debug\n/);
  assert.match(await call("catalog_list", { what: "project" }), /not bound to a project folder/);
  await assert.rejects(call("catalog_get", { id: "no-such-item" }), /no such item/);
  await assert.rejects(call("catalog_list", { what: "related" }), /needs of=/);
});

test("catalog_suggest names the reviewed bundles for the bound project and the command the user types", async (t) => {
  const bundles = [makeBundle("core-discipline", ["lamp-wick"]), makeBundle("glass-kit", ["glass-cloud"], { status: "proposed" })];
  const data = builtData(t, items(), { version: "9.9.9", bundles });
  const home = tempDir(t);
  const cwd = tempDir(t);
  writeFiles(cwd, { "go.mod": "module lamp\n" });
  const env = { HOME: home, AD_ROOT: path.join(home, ".agent-daemon") };
  const got = await callCatalogTool("catalog_suggest", {}, { cwd, env, dirs: [data], version: "9.9.9" });
  assert.match(got, /^catalog suggest\nstack: /);
  assert.match(got, /\n1 core-discipline \| .* members: lamp-wick\n/);
  assert.ok(got.includes(`  install: npx -y ${PRODUCT.package}@9.9.9 catalog install --bundle core-discipline\n`), got);
  assert.match(got, /Nothing was installed/);
  assert.match(got, /catalog_get id=<id>/);
  assert.doesNotMatch(got, /glass-kit/);
  assert.deepEqual(fs.readdirSync(cwd), ["go.mod"]);
  assert.match(await callCatalogTool("catalog_suggest", {}, { env, dirs: [data], version: "9.9.9" }), /not bound to a project folder/);
});

/** One server process: the requests in, the answers by id. */
function drive(server, env, requests, args = [], host = "claude-code") {
  const child = spawn(process.execPath, [server, "serve", "--host", host, "--capture", "off", ...args], { cwd: path.join(env.HOME, "project"), env, stdio: ["pipe", "pipe", "pipe"] });
  return new Promise((resolve, reject) => {
    let out = "";
    let err = "";
    const timer = setTimeout(() => child.kill(), 30_000);
    child.stdout.setEncoding("utf8").on("data", (d) => {
      out += d;
      const answers = out.split("\n").slice(0, -1).map((l) => JSON.parse(l)).filter((m) => m.id !== undefined);
      if (answers.length === requests.length) child.stdin.end();
    });
    child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", () => {
      clearTimeout(timer);
      const answers = out.split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.id !== undefined);
      if (answers.length !== requests.length) return reject(new Error(`${answers.length} answers\n${err}`));
      resolve(new Map(answers.map((a) => [a.id, a.result ?? a.error])));
    });
    child.stdin.write(requests.map((r, id) => `${JSON.stringify({ jsonrpc: "2.0", id: id + 1, ...r })}\n`).join(""));
  });
}

/** The built package with its data folder replaced by invented accepted items of the same version, and a temp home. */
function builtPackage(t) {
  const out = tempDir(t);
  build({ out });
  const dist = path.join(out, "dist");
  fs.rmSync(path.join(dist, "catalog"), { recursive: true, force: true });
  builtData(t, items(), { version: packageVersion(), out: path.join(dist, "catalog") });
  const home = tempDir(t);
  // Started in a project below its home: a server whose home lies in its own folder does not trust that home.
  fs.mkdirSync(path.join(home, "project"));
  return { server: path.join(dist, "src", "mcp", "memory-server.mjs"), root: path.join(home, ".agent-daemon"), env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home } };
}

const init = { method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } };
const list = { method: "tools/list", params: {} };
const call = (name, args) => ({ method: "tools/call", params: { name, arguments: args } });
const names = (got) => got.get(2).tools.map((x) => x.name);
const catalogNames = (got) => names(got).filter((n) => n.startsWith("catalog_"));

test("in the built package: off by default, on with --packs, and the env can't turn it on", async (t) => {
  const { server, env } = builtPackage(t);
  const off = await drive(server, env, [init, list, call("catalog_search", { query: "lamp" })]);
  assert.deepEqual(catalogNames(off), []);
  assert.doesNotMatch(off.get(1).instructions, /catalog/);
  assert.ok(off.get(3).isError || off.get(3).code, "an unlisted tool is not callable");

  const flag = await drive(server, env, [init, list, call("catalog_search", { query: "lamp wick smokes" }), call("catalog_get", { id: "lamp-wick", nope: 1 }), call("catalog_get", { id: "no-such-item" })], ["--packs", "catalog"]);
  assert.deepEqual(names(flag).slice(-4), [...CATALOG_TOOL_NAMES]);
  assert.deepEqual(flag.get(2).tools.slice(0, -4), off.get(2).tools, "the default tools are unchanged");
  assert.equal(flag.get(1).instructions, `${off.get(1).instructions} ${CATALOG_INSTRUCTIONS}`);
  assert.match(flag.get(3).content[0].text, /\n1 lamp-wick \| /);
  assert.match(flag.get(4).content[0].text, /catalog item lamp-wick v1 sha /);
  assert.equal(flag.get(5).isError, true);
  assert.match(flag.get(5).content[0].text, /no such item/);

  assert.deepEqual(catalogNames(await drive(server, { ...env, AD_CATALOG_SERVE: "on" }, [init, list])), []);
});

const PLUGIN = ["--packs", "catalog", "--plugin"];
/** The settings file as an unsealed one: enough for a value that is the default or tighter. */
const writeSettings = (root, values) => writeFiles(root, { "memory/pack-settings.json": JSON.stringify(values) });

test("the plugin's entry: the catalog is on by default, and the user's own off wins there but not over the installer's flag", async (t) => {
  const { server, root, env } = builtPackage(t);
  const on = await drive(server, env, [init, list], PLUGIN);
  assert.deepEqual(catalogNames(on), [...CATALOG_TOOL_NAMES]);
  assert.ok(on.get(1).instructions.endsWith(CATALOG_INSTRUCTIONS));
  assert.deepEqual(catalogNames(await drive(server, env, [init, list], ["--plugin"])), [], "--plugin alone lists nothing more");

  assert.deepEqual(catalogNames(await drive(server, { ...env, AD_CATALOG_SERVE: "off" }, [init, list], PLUGIN)), []);
  writeSettings(root, { "catalog.serve": "off" });
  const off = await drive(server, env, [init, list, call("catalog_search", { query: "lamp" })], PLUGIN);
  assert.deepEqual(catalogNames(off), []);
  assert.equal(off.get(1).instructions, serverInstructions());
  assert.ok(off.get(3).isError || off.get(3).code, "an unlisted tool is not callable");
  assert.deepEqual(catalogNames(await drive(server, { ...env, AD_CATALOG_SERVE: "on" }, [init, list], PLUGIN)), [], "the env can't undo the user's off");
  assert.deepEqual(catalogNames(await drive(server, env, [init, list], ["--packs", "catalog"])), [...CATALOG_TOOL_NAMES], "install --catalog: as before");
});

const loadedEarly = (got) => got.get(2).tools.filter((x) => x._meta !== undefined);

test("Claude Code loads five tools at the start; no other host gets the mark, and guide.tools=off removes it", async (t) => {
  const { server, root, env } = builtPackage(t);
  const early = loadedEarly(await drive(server, env, [init, list], PLUGIN));
  assert.deepEqual(early.map((x) => x.name).sort(), [...ALWAYS_LOAD].sort());
  for (const x of early) assert.deepEqual(x._meta, { "anthropic/alwaysLoad": true });
  assert.deepEqual(loadedEarly(await drive(server, env, [init, list])).map((x) => x.name).sort(), ["handoff_get", "memory_search", "verify_plan"], "without the catalog: the three that are listed");

  const others = LIST_HOSTS.filter((h) => h !== "claude-code");
  assert.ok(others.length >= 7);
  const got = await Promise.all([...others, "no-such-host"].map((h) => drive(server, env, [init, list], ["--packs", "catalog"], h)));
  for (const [i, g] of got.entries()) assert.deepEqual(loadedEarly(g), [], others[i]);

  assert.deepEqual(loadedEarly(await drive(server, { ...env, AD_GUIDE_TOOLS: "off" }, [init, list], PLUGIN)), []);
  writeSettings(root, { "guide.tools": "off" });
  const off = await drive(server, { ...env, AD_GUIDE_TOOLS: "on" }, [init, list], PLUGIN);
  assert.deepEqual(loadedEarly(off), [], "the user's off, and the env can't undo it");
  assert.deepEqual(catalogNames(off), [...CATALOG_TOOL_NAMES], "the tools themselves stay listed");
});

test("the instructions: memory and checks whole within 512 characters, only tools that are listed, no commanding words", () => {
  const plain = serverInstructions();
  const noPacks = serverInstructions({ packs: false });
  const full = serverInstructions({ catalog: CATALOG_INSTRUCTIONS });
  assert.equal(INSTRUCTIONS_MAX, 512);
  for (const text of [plain, noPacks]) {
    assert.ok(text.length <= INSTRUCTIONS_MAX, String(text.length));
    assert.doesNotMatch(text, /catalog/);
    for (const part of ["memory_search", "verify_plan", "Small edits need none of these."]) assert.ok(text.includes(part), part);
  }
  assert.ok(plain.includes("handoff_get"));
  assert.doesNotMatch(noPacks, /handoff/, "with the packs off that tool only says so");
  assert.equal(full, `${plain} ${CATALOG_INSTRUCTIONS}`);
  assert.ok(full.length <= 1024, String(full.length));
  assert.doesNotMatch(full, /\b(?:[A-Z]{2,}|must|always|never|important|critical|required)\b/, "statements, not commands");
  for (const capture of CAPTURE_MODES) {
    const listed = new Set([...toolsFor(capture), ...CATALOG_TOOLS].map((x) => x.name));
    for (const name of full.match(/\b[a-z]+(?:_[a-z]+)+\b/g)) assert.ok(listed.has(name), `${capture}: ${name}`);
  }
});

test("packs off in the plugin: no catalog tools, and nothing points at handoff_get, which then only says so", async (t) => {
  const { server, root, env } = builtPackage(t);
  writeSealedPackSettings(root, { "packs.enabled": "off" });
  const got = await drive(server, env, [init, list], PLUGIN);
  assert.deepEqual(catalogNames(got), []);
  assert.deepEqual(loadedEarly(got).map((x) => x.name), ["memory_search", "verify_plan"]);
  assert.equal(got.get(1).instructions, serverInstructions({ packs: false }));
});

// A temp ad root counts only for a child of the test runner outside an agent's shell, so this one can't run there.
const AGENT_SHELL = process.env.AD_TOOL_SHELL === "1";

test("the user's sealed catalog.serve=on lists the tools; the env and packs.enabled=off turn them off", { skip: AGENT_SHELL && "seam test: refused under AD_TOOL_SHELL=1" }, async (t) => {
  const { server, root, env: plain } = builtPackage(t);
  const env = { ...plain, AD_ROOT: root, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT };
  writeSealedPackSettings(root, { "catalog.serve": "on" });
  assert.deepEqual(names(await drive(server, env, [init, list])).slice(-4), [...CATALOG_TOOL_NAMES]);
  assert.deepEqual(catalogNames(await drive(server, { ...env, AD_CATALOG_SERVE: "off" }, [init, list])), []);
  writeSealedPackSettings(root, { "catalog.serve": "on", "packs.enabled": "off" }, 2);
  assert.deepEqual(catalogNames(await drive(server, env, [init, list])), []);
});

test("the setting: off by default, its values tightest first, the env only tightens", () => {
  assert.deepEqual(PACK_SETTING_DEFS["catalog.serve"].values, ["off", "on"]);
  assert.equal(PACK_SETTING_DEFS["catalog.serve"].default, "off");
  assert.equal(PACK_SETTING_DEFS["catalog.serve"].env, "AD_CATALOG_SERVE");
});
