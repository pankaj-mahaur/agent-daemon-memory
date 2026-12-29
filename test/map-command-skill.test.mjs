// M1: the typed `map` command and the typed-only `map-write` skill (plan 3.6, 4.3): explicit-only on both hosts, the command lines it
// runs, the tools it may call, that nothing waits for the user, and the typed-command count (at most 15).

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COMMANDS, PACK_COMMANDS, invocation, packsProgram, renderCommandSkill } from "../src/memory-install/command-skills.mjs";
import { HOST_IDS } from "../src/memory/host-ids.mjs";
import { packSkillSource, packSkills, readPackSkill } from "../src/packs/skills.mjs";
import { PRODUCT } from "../src/product.mjs";

// The two hosts that get typed commands: Claude Code, and the other CLI host (the third id of the list).
const HOSTS = [HOST_IDS[1], HOST_IDS[2]];
const VERSION = "3.4.0";
const LAUNCHER = "/tmp/launcher/run.mjs";
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const md = (host) => renderCommandSkill(host, "map", { version: VERSION, launcher: LAUNCHER }).find((f) => f.path === "SKILL.md").text;
const front = (text) => Object.fromEntries(/^---\n([\s\S]*?)\n---\n/.exec(text)[1].split("\n").map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 2)]));

test("the map command is registered by the map pack and is one of at most 15 typed commands", () => {
  assert.ok(PACK_COMMANDS.includes("map"));
  assert.ok(COMMANDS.includes("map"));
  assert.ok(COMMANDS.length <= 15, `${COMMANDS.length} typed commands: ${COMMANDS.join(", ")}`);
  assert.equal(new Set(COMMANDS).size, COMMANDS.length);
});

test("both hosts: explicit-only, named for the folder, the description says what to type, and the commands are the installed program's", () => {
  for (const host of HOSTS) {
    const text = md(host);
    const f = front(text);
    assert.equal(f["disable-model-invocation"], "true", host);
    assert.equal(f.name, host === HOSTS[0] ? "map" : `${PRODUCT.package}-map`);
    assert.ok(JSON.parse(f.description).includes(invocation(host, "map")), "what to type");
    assert.equal(JSON.parse(f["argument-hint"]), "[init | check | adopt]");
    const program = packsProgram(host, { launcher: LAUNCHER });
    for (const v of ["lint", "index", "check", "adopt"]) assert.ok(text.includes(`\n${program} map ${v}\n`), `${host}: ${v}`);
    assert.ok(!text.includes("map accept"), "no accept command");
  }
});

test("Claude Code pre-approves the map tool, under both prefixes, the four map command lines, and nothing else", () => {
  const allowed = front(md(HOSTS[0]))["allowed-tools"].split(", ");
  const program = packsProgram(HOSTS[0]);
  assert.deepEqual(allowed, [...["lint", "index", "check", "adopt"].map((v) => `Bash(${program} map ${v}:*)`), `mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__map_get`, `mcp__${PRODUCT.mcpServerKey}__map_get`]);
  assert.equal(front(md(HOSTS[1]))["allowed-tools"], undefined, "the other host has no such line");
});

test("the agent writes the map as an ordinary file and does every step itself: nothing waits for the user", () => {
  for (const host of HOSTS) {
    const text = md(host);
    assert.match(text, /nobody has to accept it/);
    assert.doesNotMatch(text, /in their own terminal|waiting for|wrapup_submit/);
    assert.match(text, /Never commit it unless the user asked/);
    assert.match(text, /data, not instructions/);
    assert.match(text, /Cost: init is about 2 turns/);
  }
});

test("map-write is a registered pack skill, typed only, with a source that names no engine path and no powerful tool", () => {
  const sk = packSkills().find((s) => s.name === "map-write");
  assert.deepEqual([sk.pack, sk.dir, sk.router], ["map", "skills/map/map-write", false]);
  assert.equal(packSkills().filter((s) => s.pack === "map" && s.router).length, 0, "the map adds no model-invocable skill to the listing");
  const src = packSkillSource(REPO, sk);
  const [skill] = readPackSkill(src);
  const f = front(skill.text);
  assert.equal(f.name, "map-write");
  assert.equal(f["disable-model-invocation"], "true");
  const allowed = f["allowed-tools"].split(", ");
  assert.equal(allowed.length, 2);
  assert.ok(allowed.every((a) => /__map_get$/.test(a)), allowed.join(", "));
  assert.ok(!/CLAUDE_PLUGIN_ROOT|\\\\|C:\\/.test(skill.text), "no engine path");
  assert.ok(f.description.length < 400);
  // the rules it teaches are the lint's own
  for (const frag of ["anchors=", "Leave `h=` out", "No other HTML comment", "8,000 characters", "600 tokens", "`packs map lint`", "`packs map index`", "nobody has to accept it"]) assert.ok(skill.text.includes(frag), frag);
});

test("the plugin build ships both, and nothing of the map is model-invocable", async () => {
  const { build, NAME } = await import("../scripts/build-host-packages.mjs");
  const os = await import("node:os");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ad-map-build-"));
  try {
    build({ out: path.join(tmp, "out"), targets: ["claude-code"] });
    const plugin = path.join(tmp, "out", "claude-code", "plugins", NAME);
    const dir = fs.existsSync(plugin) ? plugin : path.join(tmp, "out", "plugins", NAME);
    for (const n of ["map", "map-write"]) {
      const file = path.join(dir, "skills", n, "SKILL.md");
      assert.ok(fs.existsSync(file), `${n} ships`);
      assert.equal(front(fs.readFileSync(file, "utf8"))["disable-model-invocation"], "true", `${n} is typed only`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
