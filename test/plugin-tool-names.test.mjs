// Every tool a shipped text names is one the server of that same package really lists. The plugin's server runs with `--capture hooks`,
// so a skill that sends the agent to a record tool there sends it to nothing. The list is asked of the built server, started with the
// arguments the package's own MCP file gives it.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NAME, build } from "../scripts/build-host-packages.mjs";
import { listTools } from "../scripts/tools-list.mjs";
import { CATALOG_TOOLS } from "../src/mcp/catalog-tools.mjs";
import { toolsFor } from "../src/mcp/tools.mjs";
import { LINE_IDS, renderBlock } from "../src/packs/project-block.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ad-tool-names-"));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const { built } = build({ out: path.join(TMP, "out"), targets: ["claude-code", "cursor", "gemini", "agent-plugin"] });

const KNOWN = [...toolsFor("auto"), ...CATALOG_TOOLS].map((t) => t.name);
const FAMILIES = [...new Set(KNOWN.map((n) => n.split("_")[0]))];
const TOOL = new RegExp(`(?<![\\w-])(?:mcp__[\\w-]+?__)?((?:${FAMILIES.join("|")})_[a-z]+(?:_[a-z]+)*)(?![\\w-])`, "g");
/** The tool names a text uses, the `mcp__<server>__` form included. */
const namesIn = (text) => [...new Set([...text.matchAll(TOOL)].map((m) => m[1]))];
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const markdown = (dir) => (fs.existsSync(dir) ? walk(dir).filter((f) => f.endsWith(".md")) : []);

/** The names the package's own server lists, started as its MCP file says. */
async function served(root, file) {
  const [{ args }] = Object.values(JSON.parse(fs.readFileSync(path.join(root, file), "utf8")).mcpServers);
  const at = (flag) => args[args.indexOf(flag) + 1];
  const home = fs.mkdtempSync(path.join(TMP, "home-"));
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") };
  const rest = [...(args.includes("--packs") ? ["--packs", at("--packs")] : []), ...(args.includes("--plugin") ? ["--plugin"] : [])];
  const tools = await listTools(path.join(root, "server", "server.mjs"), { host: at("--host"), capture: at("--capture"), env, args: rest });
  return new Set(tools.map((t) => t.name));
}

const unknown = (files, list, base) => files.flatMap((f) => namesIn(fs.readFileSync(f, "utf8")).filter((n) => !list.has(n)).map((n) => `${path.relative(base, f)}: ${n}`));

test("the reader finds a tool name in every form a skill writes it", () => {
  assert.deepEqual(namesIn("call `memory_record_correction`, mcp__plugin_agent-daemon-memory_agent-daemon-memory__plan_get, not memory_* or verify-tests"), ["memory_record_correction", "plan_get"]);
});

test("the plugin's skills, agents and project block name only tools its server lists", async () => {
  const root = path.join(built["claude-code"], "plugins", NAME);
  const list = await served(root, ".mcp.json");
  assert.ok(list.has("memory_search") && list.has("plan_write") && list.has("catalog_search"), [...list].join(" "));
  assert.ok(!list.has("memory_record_correction"), "the hooks capture here, so the record tools are not listed");
  const shipped = [...markdown(path.join(root, "skills")), ...markdown(path.join(root, "agents"))];
  assert.ok(shipped.length > 30, `${shipped.length} files read`);
  assert.deepEqual(unknown(shipped, list, root), []);
  assert.deepEqual(unknown([...markdown(path.join(REPO, "skills")), ...markdown(path.join(REPO, "agents"))], list, REPO), [], "the sources too");
  assert.deepEqual(namesIn(renderBlock(LINE_IDS)).filter((n) => !list.has(n)), [], "the project block");
});

test("the packages without hooks tell the agent to use the record tools, and their servers list them", async () => {
  for (const host of ["cursor", "gemini", "agent-plugin"]) {
    const [mcp] = walk(built[host]).filter((f) => /(?:^|[\\/])(?:mcp|gemini-extension)\.json$/.test(f));
    const root = path.dirname(mcp);
    const list = await served(root, path.basename(mcp));
    const files = [...markdown(path.join(root, "skills")), ...(fs.existsSync(path.join(root, "GEMINI.md")) ? [path.join(root, "GEMINI.md")] : [])];
    assert.deepEqual(unknown(files, list, root), [], host);
    const skill = fs.readFileSync(path.join(root, "skills", NAME, "SKILL.md"), "utf8");
    assert.match(skill, /^- Call `memory_record_correction` right after the user corrects you/m, host);
    assert.doesNotMatch(skill, /The memory hook|:remember|How notes get saved/i, `${host}: nothing about a hook it does not have`);
  }
});

test("the plugin's memory skill says how a correction is really saved", () => {
  const skill = fs.readFileSync(path.join(built["claude-code"], "plugins", NAME, "skills", NAME, "SKILL.md"), "utf8");
  assert.match(skill, /The memory hook reads the user's own messages and saves a correction/);
  assert.match(skill, new RegExp(`/${NAME}:remember <what to remember>`));
});
