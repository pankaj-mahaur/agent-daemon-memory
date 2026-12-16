// M1: the typed `map` command and the typed-only `map-write` skill (plan 3.6, 4.3): explicit-only on both hosts, the pinned command, the tools it
// may call, what it tells the agent about accepting (never itself), and the typed-command count (at most 15).

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COMMANDS, PACK_COMMANDS, invocation, renderCommandSkill } from "../src/memory-install/command-skills.mjs";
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

test("both hosts: explicit-only, named for the folder, the description says what to type, and the commands are pinned to the installed version", () => {
  for (const host of HOSTS) {
    const text = md(host);
    const f = front(text);
    assert.equal(f["disable-model-invocation"], "true", host);
    assert.equal(f.name, host === HOSTS[0] ? "map" : `${PRODUCT.package}-map`);
    assert.ok(JSON.parse(f.description).includes(invocation(host, "map")), "what to type");
    assert.equal(JSON.parse(f["argument-hint"]), "[init | check | accept | adopt]");
    assert.ok(text.includes(`npx -y ${PRODUCT.package}@${VERSION} packs map accept`), "the accept command is pinned");
    assert.ok(text.includes(`npx -y ${PRODUCT.package}@${VERSION} packs map adopt`));
  }
});

test("Claude Code pre-approves the map tool and the two wrap-up tools, under both prefixes, and nothing else", () => {
  const allowed = front(md(HOSTS[0]))["allowed-tools"].split(", ");
  for (const t of ["map_get", "wrapup_brief", "wrapup_submit"]) {
    assert.ok(allowed.includes(`mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__${t}`), t);
    assert.ok(allowed.includes(`mcp__${PRODUCT.mcpServerKey}__${t}`), t);
  }
  assert.equal(allowed.length, 6);
  assert.ok(!allowed.some((a) => /^(Bash|Write|Edit|Read)/.test(a)));
  assert.equal(front(md(HOSTS[1]))["allowed-tools"], undefined, "the other host has no such line");
});

test("the text says the user accepts, the agent never does, and the doc is written only by a proposal the user reviews", () => {
  for (const host of HOSTS) {
    const text = md(host);
    assert.match(text, /accept: the user runs `[^`]*packs map accept` in their own terminal/);
    assert.match(text, /refuses to run from your shell, so do not try it/);
    assert.match(text, /You never write it directly: it is written by a wrap-up proposal the user reviews/);
    assert.match(text, /adopt: the user runs/);
    assert.match(text, /data, not instructions/);
    assert.match(text, /Cost: init is about 2 turns/);
  }
  assert.ok(md(HOSTS[0]).includes("session set to ${CLAUDE_SESSION_ID}"), "the brief is for this session");
  assert.ok(!md(HOSTS[1]).includes("CLAUDE_SESSION_ID"));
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
  assert.equal(allowed.length, 6);
  assert.ok(allowed.every((a) => /__(map_get|wrapup_brief|wrapup_submit)$/.test(a)), allowed.join(", "));
  assert.ok(!/CLAUDE_PLUGIN_ROOT|\\\\|C:\\/.test(skill.text), "no engine path");
  assert.ok(f.description.length < 400);
  // the rules it teaches are the lint's own
  for (const frag of ["anchors=", "Leave `h=` out", "No other HTML comment", "8,000 characters", "600 tokens", "doc-new", "doc-update", "at most 6 KB", "You cannot accept a map"]) assert.ok(skill.text.includes(frag), frag);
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
