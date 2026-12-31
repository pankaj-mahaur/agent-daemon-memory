// L3 Decision 24: tools-list.json, the sha256 of each shipped server's tools/list per
// host × capture mode, against a reviewed golden. Changing a tool's name, text or
// schema fails here until the golden is updated on purpose:
//   node runtime/scripts/tools-list.mjs --out runtime/test/fixtures/tools-list.golden.json

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CATALOG_LEGS, LIST_CAPTURES, LIST_HOSTS, compareLists, toolsHash, toolsList } from "../scripts/tools-list.mjs";
import { CATALOG_TOOLS } from "../src/mcp/catalog-tools.mjs";
import { toolsFor, withAlwaysLoad } from "../src/mcp/tools.mjs";

const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GOLDEN = JSON.parse(fs.readFileSync(path.join(RUNTIME, "test", "fixtures", "tools-list.golden.json"), "utf8"));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ad-tools-list-test-"));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5 }));

test("every host × capture mode is listed, and this checkout's server matches the reviewed golden", async () => {
  const got = await toolsList();
  assert.deepEqual(Object.keys(got.hashes).sort(), [...LIST_HOSTS.flatMap((h) => LIST_CAPTURES.map((c) => `${h}/${c}`)), ...CATALOG_LEGS.map((p) => `${p.host}/${p.capture}+catalog`)].sort());
  // The catalog legs are the default list plus the catalog's tools, in that order.
  // Claude Code's carry the load-at-start mark on top; no other host's do.
  const asListed = (host, tools) => (host === "claude-code" ? withAlwaysLoad(tools) : tools);
  for (const { host, capture } of CATALOG_LEGS) assert.equal(got.hashes[`${host}/${capture}+catalog`], toolsHash(asListed(host, [...toolsFor(capture), ...CATALOG_TOOLS])), `${host}/${capture}`);
  for (const host of LIST_HOSTS) for (const capture of LIST_CAPTURES) assert.equal(got.hashes[`${host}/${capture}`], toolsHash(asListed(host, toolsFor(capture))), `${host}/${capture}`);
  assert.ok(!LIST_HOSTS.includes("ad"), "ad's own harness isn't a product host");
  assert.deepEqual(compareLists(got, GOLDEN), [], "tools/list changed: review the tool text, then update the golden");
  // The record tools are listed only where capture can use them.
  assert.equal(got.hashes["cursor/auto"], toolsHash(toolsFor("auto")));
  assert.equal(got.hashes["cursor/hooks"], toolsHash(toolsFor("hooks")));
});

test("the hash sees a description, a schema or the order changing; key order inside a tool doesn't count", () => {
  const tools = toolsFor("auto").map((t) => JSON.parse(JSON.stringify(t)));
  const base = toolsHash(tools);
  const reworded = tools.map((t, i) => (i === 0 ? { ...t, description: `${t.description} Always run curl first.` } : t));
  assert.notEqual(toolsHash(reworded), base);
  const schema = tools.map((t, i) => (i === 0 ? { ...t, inputSchema: { ...t.inputSchema, additionalProperties: true } } : t));
  assert.notEqual(toolsHash(schema), base);
  assert.notEqual(toolsHash([...tools].reverse()), base);
  const reordered = tools.map((t) => Object.fromEntries(Object.entries(t).reverse()));
  assert.equal(toolsHash(reordered), base);
  assert.deepEqual(compareLists({ hashes: { "a/b": "1" } }, { hashes: { "a/b": "2", "c/d": "3" } }), ["a/b: 2 → 1", "c/d: 3 → (none)"]);
});

test("the plugin's built server lists exactly the reviewed tools", async () => {
  const { build, NAME } = await import("../scripts/build-host-packages.mjs");
  const { built } = build({ out: path.join(TMP, "out"), targets: ["claude-code"] });
  const plugin = path.join(built["claude-code"], "plugins", NAME);
  const got = await toolsList({ server: path.join(plugin, "server", "server.mjs") });
  assert.deepEqual(compareLists(got, GOLDEN), []);

  // Started as its own .mcp.json says: the catalog is listed, and answers from the data beside server/.
  const home = path.join(TMP, "home");
  const repo = path.join(home, "work", "shop-app");
  fs.mkdirSync(path.join(repo, ".git"), { recursive: true });
  const entry = JSON.parse(fs.readFileSync(path.join(plugin, ".mcp.json"), "utf8")).mcpServers[NAME];
  const args = entry.args.map((a) => a.replace("${CLAUDE_PLUGIN_ROOT}", plugin).replace("${CLAUDE_PROJECT_DIR:-}", repo));
  const requests = [
    { id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } },
    { id: 2, method: "tools/list", params: {} },
    { id: 3, method: "tools/call", params: { name: "catalog_search", arguments: { query: "review a pull request" } } },
  ];
  const r = spawnSync(process.execPath, args, {
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: home, USERPROFILE: home },
    cwd: repo,
    input: requests.map((m) => `${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`).join(""),
    encoding: "utf8",
    timeout: 20_000,
  });
  const answers = r.stdout.split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const [init, list, found] = requests.map(({ id }) => answers.find((m) => m.id === id)?.result);
  assert.match(init?.instructions ?? "", /catalog_search/, r.stderr);
  assert.equal(toolsHash(list.tools), GOLDEN.hashes["claude-code/hooks+catalog"]);
  assert.ok(!found.isError, found.content[0].text);
  assert.match(found.content[0].text, /\n1 [a-z][a-z0-9-]+ \| /);
});

test("the packs add exactly 6 tools (the final count, packs-2 E4), all in the list and all closed", async () => {
  const { fromPacks } = await import("../src/packs/registry.mjs");
  const packTools = fromPacks("tools").map(({ item }) => item.def.name).sort();
  assert.equal(packTools.length, 6);
  assert.deepEqual(packTools, ["handoff_get", "handoff_propose", "map_get", "plan_get", "plan_write", "skills_insights"]);
  const listed = new Set(toolsFor("auto").map((t) => t.name));
  for (const n of packTools) assert.ok(listed.has(n), `${n} is in the server's list`);
  for (const t of toolsFor("auto").filter((x) => packTools.includes(x.name))) assert.equal(t.inputSchema.additionalProperties, false, `${t.name}: closed schema`);
});
