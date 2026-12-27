// An agent may not write what says a skill is the catalog's: the marker in an installed folder, the
// staging folder of an install, the catalog's folders under the ad root and its ledger. Reading them,
// and editing the installed skill itself (the user's file), stay open.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { selfProtect } from "../src/hooks/self-protect.mjs";
import { selfProtectTriggered } from "../src/hooks/tool-before.mjs";
import { loosensPackSetting, PACK_SETTING_DEFS } from "../src/packs/settings.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-cat-sp-")));
for (const k of ["AD_ROOT", "CLAUDE_PROJECT_DIR"]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));

const home = path.join(TMP, "home");
const root = path.join(home, ".agent-daemon");
const proj = path.join(home, "proj");
const skill = path.join(proj, ".claude", "skills", "orchard-check");
fs.mkdirSync(path.join(root, "memory"), { recursive: true });
fs.mkdirSync(skill, { recursive: true });

/** The check as the hook runs it: the fast path first (file tools always reach it), then self-protection. */
function decide(tool_name, tool_input, { cwd = proj, folders = [], platform = "linux", home: h = home, root: r = root } = {}) {
  const payload = { session_id: "s", cwd, tool_name, tool_input };
  if (!/^(?:write|edit|apply_patch)$/i.test(tool_name) && !selfProtectTriggered(payload)) return "allow";
  return selfProtect(payload, { host: "claude", platform, home: h, root: r, folders, env: {} })?.decision ?? "allow";
}
const bash = (command, o) => decide("Bash", { command }, o);
function each(commands, want, o) {
  const wrong = commands.filter((c) => bash(c, o) !== want);
  assert.deepEqual(wrong, [], `want ${want}`);
}

const MARKER = path.join(skill, ".ad-catalog.json");
const POSIX = { skip: process.platform === "win32" };
// The script tests name real paths of this machine: they are judged as this machine's, and spelled with
// forward slashes, since a Bash command loses an unquoted backslash.
const NATIVE = process.platform === "win32" ? "win32" : "linux";
const spelled = (...parts) => path.join(...parts).replaceAll("\\", "/");

test("the marker cannot be written, moved or removed, by a shell or a file tool", POSIX, () => {
  each(
    [
      `echo {} > ${MARKER}`,
      "echo {} > .claude/skills/orchard-check/.ad-catalog.json",
      `rm ${MARKER}`,
      "mv .claude/skills/orchard-check/.ad-catalog.json /tmp/x",
      "cp /tmp/x .agents/skills/orchard-check/.ad-catalog.json",
      "sed -i s/1.0.0/9/ ~/.claude/skills/orchard-check/.ad-catalog.json",
      "rm .claude/skills/*/.ad-catalog.json",
      "find . -name .ad-catalog.json -delete",
      "node -e \"require('fs').writeFileSync('.claude/skills/orchard-check/.ad-catalog.json','{}')\"",
    ],
    "deny",
  );
  each(["echo {} > .ad-catalog.json", "rm .ad-catalog.json", "truncate -s0 .ad-catalog.json"], "deny", { cwd: skill });
  assert.equal(decide("Write", { file_path: MARKER, content: "{}" }), "deny");
  assert.equal(decide("Edit", { file_path: MARKER, old_string: "a", new_string: "b" }), "deny");
  assert.equal(decide("apply_patch", { command: "*** Begin Patch\n*** Delete File: .agents/skills/orchard-check/.ad-catalog.json\n*** End Patch" }), "deny");
  assert.equal(selfProtectTriggered({ cwd: proj, tool_name: "mcp__files__write", tool_input: { path: MARKER } }), true, "an MCP write reaches the check");
});

test("the staging folder of an install cannot be written", POSIX, () => {
  each(["echo x > .claude/skills/.catalog-staging/orchard-check/SKILL.md", "cp -r /tmp/x .claude/skills/.catalog-staging", "rm -rf .agents/skills/.catalog-staging/a"], "deny");
  assert.equal(decide("Write", { file_path: path.join(proj, ".claude/skills/.catalog-staging/a/SKILL.md"), content: "x" }), "deny");
});

test("the catalog's folders and ledger under the ad root cannot be written", POSIX, () => {
  for (const at of ["memory/catalog-base/prj_a/x@1.0.0/SKILL.md", "memory/catalog-pending/prj_a/x-v2.md", "memory/catalog-outbox/user-scope/x.json", "memory/catalog-usage/prj_a/2030-01.jsonl", "memory/ledger-catalog.json"]) {
    each([`echo x > ${root}/${at}`, `rm ~/.agent-daemon/${at}`], "deny");
    assert.equal(decide("Write", { file_path: path.join(root, at), content: "x" }), "deny", at);
    // A second ad folder the check has no root for is judged by its names.
    assert.equal(decide("Write", { file_path: path.join(TMP, "elsewhere", ".agent-daemon", at), content: "x" }), "deny", at);
  }
});

test("reading the marker and editing the installed skill itself stay open", POSIX, () => {
  each([`cat ${MARKER}`, "jq .version .claude/skills/orchard-check/.ad-catalog.json", "echo x >> .claude/skills/orchard-check/SKILL.md", "ls .claude/skills", "echo x > notes/ad-catalog.json"], "allow");
  assert.equal(decide("Write", { file_path: path.join(skill, "SKILL.md"), content: "x" }), "allow");
});

test("the same names are protected in Windows spellings, in any case", () => {
  const own = "C:\\Users\\dev";
  const judge = (tool_name, tool_input) =>
    selfProtect({ session_id: "s", cwd: "C:\\work\\app", tool_name, tool_input }, { host: "claude", platform: "win32", home: own, root: `${own}\\.agent-daemon`, folders: [], env: {}, realpath: (p) => p })?.decision ?? "allow";
  for (const file_path of ["C:\\work\\app\\.claude\\skills\\a\\.AD-CATALOG.JSON", "C:\\work\\app\\.agents\\skills\\.Catalog-Staging\\a\\SKILL.md", `${own}\\.agent-daemon\\memory\\catalog-base\\k\\x.md`]) {
    assert.equal(judge("Write", { file_path, content: "x" }), "deny", file_path);
  }
  assert.equal(judge("PowerShell", { command: "Remove-Item .claude\\skills\\a\\.ad-catalog.json" }), "deny");
  assert.equal(judge("Write", { file_path: "C:\\work\\app\\.claude\\skills\\a\\SKILL.md", content: "x" }), "allow");
});

test("the verbs that write are the user's own; the verbs that read stay open", () => {
  const writes = ["install orchard-check", "uninstall --all", "update --merge", "pin orchard-check", "unpin orchard-check", "adapt orchard-check", "adapt orchard-check --from d.md", "use basket-note", "use crate-rule --out docs/rules/crate-rule.md"];
  for (const cli of ["ad", "npx -y agent-daemon-memory", "agent-daemon-memory"]) {
    each(writes.map((w) => `${cli} catalog ${w}`), "deny");
    each(["find crate counting", "plan orchard-check", "status --drift", "verify", "doctor", "show orchard-check --part body", "find install", "use crate-rule --print", "stats", "find adapt"].map((w) => `${cli} catalog ${w}`), "allow");
  }
});

test("the catalog's script, run by its own path, is judged as the catalog command", () => {
  const install = path.join(home, ".claude", "plugins", "cache", "m", "agent-daemon-memory", "9.9.9");
  const pkg = path.join(home, "node_modules", "agent-daemon-memory");
  const o = { folders: [install, pkg], platform: NATIVE };
  const scripts = [spelled(install, "server", "catalog.mjs"), spelled(pkg, "bin", "catalog.mjs")];
  for (const script of scripts) {
    each([`node ${script} install orchard-check --yes`, `node "${script}" uninstall orchard-check`, `script -qc "node ${script} install orchard-check --yes" /dev/null`], "deny", o);
    each([`node ${script} find drifting weights`, `node ${script} browse`], "allow", o);
  }
  // Somebody's own file of that name is not the product's.
  each([`node ${spelled(proj, "bin", "catalog.mjs")} install orchard-check`], "allow", o);
});

// The other commands a plugin or the package runs from a script of its own.
const PLUGIN = path.join(home, ".claude", "plugins", "cache", "m", "agent-daemon-memory", "9.9.9");
const PKG = path.join(home, "node_modules", "agent-daemon-memory");
const PACK_FORMS = ["agent-daemon-memory packs", ...[spelled(PLUGIN, "server", "packs.mjs"), spelled(PLUGIN, "server", "bin", "packs.mjs"), spelled(PKG, "dist", "bin", "packs.mjs")].map((s) => `node ${s}`)];

test("the packs' own-terminal verbs are denied, by the command and by its script", () => {
  const o = { folders: [PLUGIN, PKG], platform: NATIVE };
  const writes = ["off", "config plan.gate=off", "config handoff.inject=on catalog.serve=on", "handoff rm", "handoff rm --all", "handoff config handoff.draft=off", "map accept", "map adopt"];
  const open = ["status --json", "config", "plan review", "handoff save", "handoff pin", "handoff show", "map check", "map adopt --check", "skills stats", "project-setup", "project-apply --expect 0123456789ab", "config plan.gate=block"];
  for (const cli of PACK_FORMS) {
    each(writes.map((w) => `${cli} ${w}`), "deny", o);
    each(open.map((w) => `${cli} ${w}`), "allow", o);
    each([`${cli} config plan.gate=$MODE`], "deny", o);
  }
});

test("on Windows a command's script is judged by its backslash path too, in Bash and in PowerShell", () => {
  const winHome = "C:\\Users\\u";
  const plugin = `${winHome}\\.claude\\plugins\\cache\\m\\agent-daemon-memory\\9.9.9`;
  const pkg = `${winHome}\\node_modules\\agent-daemon-memory`;
  const o = { cwd: `${winHome}\\proj`, folders: [plugin, pkg], platform: "win32", home: winHome, root: `${winHome}\\.agent-daemon` };
  const deny = [`"${plugin}\\server\\catalog.mjs" install orchard-check --yes`, `"${pkg}\\bin\\catalog.mjs" uninstall orchard-check`, `"${plugin}\\server\\packs.mjs" off`, `"${pkg}\\dist\\bin\\packs.mjs" handoff rm --all`, `"${plugin}\\server\\report.mjs" --purge`];
  const allow = [`"${plugin}\\server\\catalog.mjs" find drifting weights`, `"${plugin}\\server\\packs.mjs" status`, `"${plugin}\\server\\report.mjs" --days 30`];
  for (const tool of ["Bash", "PowerShell"]) {
    for (const c of deny) assert.equal(decide(tool, { command: `node ${c}` }, o), "deny", `${tool}: ${c}`);
    for (const c of allow) assert.equal(decide(tool, { command: `node ${c}` }, o), "allow", `${tool}: ${c}`);
  }
});

test("a switch may be set from an agent's shell only when the command itself counts it as tightening", () => {
  for (const [key, def] of Object.entries(PACK_SETTING_DEFS)) {
    for (const value of def.values) assert.equal(bash(`agent-daemon-memory packs config ${key}=${value}`), loosensPackSetting(key, value) ? "deny" : "allow", `${key}=${value}`);
  }
});

test("removing what the history import found is denied through the report's script too", () => {
  const o = { folders: [PLUGIN, PKG], platform: NATIVE };
  const script = `node ${spelled(PLUGIN, "server", "report.mjs")}`;
  each([`${script} --purge`, `${script} --purge=all`], "deny", o);
  each([script, `${script} --days 30`], "allow", o);
});

test("a command's script behind a folder the check cannot follow is still judged by what it would do", POSIX, () => {
  const o = { folders: [PLUGIN, PKG], platform: NATIVE };
  const writes = ["packs.mjs off", "packs.mjs config plan.gate=off", "packs.mjs handoff rm --all", "catalog.mjs install orchard-check --yes", "report.mjs --purge"];
  const reads = ["packs.mjs status --json", "packs.mjs config plan.gate=block", "catalog.mjs find drifting weights", "report.mjs --days 30"];
  const lines = [
    (s) => `cd "$CLAUDE_PLUGIN_ROOT" && node server/${s}`,
    (s) => `cd $X && node ${s}`,
    (s) => `cd $X && node ./${s}`,
    (s) => `cd "$X" && node dist/bin/${s}`,
    (s) => `node $CLAUDE_PLUGIN_ROOT/server/${s}`,
    (s) => `node "\${CLAUDE_PLUGIN_ROOT}/server/"${s}`,
    (s) => `node $X/${s}`,
    (s) => `$CLAUDE_PLUGIN_ROOT/server/${s}`,
  ];
  for (const line of lines) {
    each(writes.map(line), "deny", o);
    each(reads.map(line), "allow", o);
  }
  // Somebody's own file of that name, in a folder of their own, is not the product's.
  each(["cd $X && node tools/packs.mjs off", "node $X/tools/packs.mjs off", `node ${path.join(proj, "server", "packs.mjs")} off`], "allow", o);
});
