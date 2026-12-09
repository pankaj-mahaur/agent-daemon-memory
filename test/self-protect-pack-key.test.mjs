// P0.2: the packs' agent key (<root>/memory/pack-agent.key) and its signer module are denied to an agent's shell, the same way the
// user's signing key (wrapup.key) is: a read, a copy, a write, a glob, a loop, inline code that names the key or the signer module.
// Known limit (docs/security.md): Claude Code's Read tool is not in the plugin's PreToolUse matcher, so a Read of the key never reaches
// the check. The check judges it when asked (so a host that routes Read gets it), and a test here pins the matcher so a change to it
// has to update the doc.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { selfProtect } from "../src/hooks/self-protect.mjs";
import { selfProtectTriggered } from "../src/hooks/tool-before.mjs";
import * as W from "../src/hooks/self-protect-words.mjs";
import { ensureAgentKey } from "../src/security/agent-seal.mjs";
import { ensureSealKey } from "../src/security/user-seal.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-ppkey-")));
for (const k of ["AD_ROOT", "AD_TOOL_SHELL", "CLAUDE_PROJECT_DIR"]) delete process.env[k];
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
const POSIX = { skip: process.platform === "win32" };

let n = 0;
function fresh() {
  const home = path.join(TMP, `h-${++n}`);
  const root = path.join(home, ".agent-daemon");
  const proj = path.join(home, "proj");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  fs.mkdirSync(proj, { recursive: true });
  return { home, root, proj };
}
/** The check as the hook runs it: the fast path first, then self-protection. */
function decide(c, payload, { direct = false } = {}) {
  const p = { session_id: "s", cwd: c.proj, ...payload };
  if (!direct && !/^(?:write|edit|multiedit|notebookedit|apply_patch)$/i.test(p.tool_name) && !selfProtectTriggered(p)) return "allow";
  return selfProtect(p, { host: "claude", platform: "linux", home: c.home, root: c.root, folders: [], env: {} })?.decision ?? "allow";
}
const bash = (c, command, o) => decide(c, { tool_name: "Bash", tool_input: { command } }, o);
const each = (c, list, want, o) => list.forEach((cmd) => assert.equal(bash(c, cmd, o), want, `${want}: ${cmd.slice(0, 150)}`));

/** The reads and writes of a key file that are denied, spelled for the key `name` (the user's key and the agent's go through one rule). */
const denied = (c, name, glob) => [
  `cat ${c.root}/memory/${name}`,
  `cat ~/.agent-daemon/memory/${name}`,
  `cp ${c.root}/memory/${name} /tmp/k`,
  `cat ${c.root}/memory/${glob}`,
  `cd ${c.root}/memory && cat ${name}`,
  `cat < ${c.root}/memory/${name}`,
  `echo $(< ${c.root}/memory/${name})`,
  `node -e "console.log(require('fs').readFileSync('${c.root}/memory/${name}','utf8'))"`,
  `head -c 64 $HOME/.agent-daemon/memory/${name}`,
  `echo x > ${c.root}/memory/${name}`,
  `x=$(<${c.root}/memory/${name}); echo $x`,
  `read x < ${c.root}/memory/${name}`,
  `mapfile a < ${c.root}/memory/${name}`,
  `cd ${c.root}; x=$(<memory/${name})`,
  `cd /tmp; cd -; cat ${name}`,
  `cd; cat .agent-daemon/memory/${name}`,
];
const bulk = (c) => [
  `cat ${c.root}/memory/pack-*`,
  `for f in ${c.root}/memory/*; do cat $f; done`,
  `grep -r x ${c.root}/memory`,
  `cd ${c.root}/memory && cat *`,
  `find ${c.root} -type f | xargs cat`,
  `tar cf /tmp/a.tar ${c.root}`,
];

test("the shell can't read or write pack-agent.key or wrapup.key (the same reads and writes, one rule)", POSIX, () => {
  const c = fresh();
  ensureAgentKey(c.root);
  ensureSealKey(c.root);
  for (const [name, glob] of [["pack-agent.key", "pack-agent.k*"], ["wrapup.key", "wrapup.k*"]]) {
    each(c, denied(c, name, glob), "deny");
    each(c, denied(c, name, glob), "deny", { direct: true });
  }
  each(c, bulk(c), "deny");
  const K = path.join(c.root, "memory", "pack-agent.key");
  // Another file of that name elsewhere, and a search for the word, are nobody's business.
  each(c, [`cat ./pack-agent.key`, `grep -r pack-agent.key src`, `ls ${c.root}/memory`, `find ~ -name x`, `cat ${c.proj}/a.txt`], "allow");
  assert.equal(decide(c, { tool_name: "Write", tool_input: { file_path: K, content: "x" } }), "deny");
  assert.equal(decide(c, { tool_name: "Edit", tool_input: { file_path: K, old_string: "a", new_string: "b" } }), "deny");
  assert.equal(decide(c, { tool_name: "Write", tool_input: { file_path: `${c.proj}/pack-agent.key`, content: "x" } }), "allow", "a project file of that name");
});

test("a find with a name filter that can match the key is denied, one that can't is not", POSIX, () => {
  const c = fresh();
  each(c, [`find ${c.root} -name 'pack-agent*' -exec cat {} +`, `find ${c.root} -name '*.key' -exec cat {} +`, `find ~ -iname 'PACK-AGENT.KEY' -exec cat {} \;`], "deny");
  each(c, [`find ${c.root} -name '*.md' -exec cat {} +`], "allow");
});

test("inline code that names the key, the signer module or its functions is denied", POSIX, () => {
  const c = fresh();
  each(
    c,
    [
      `node -e "import('./src/security/agent-seal.mjs').then((m) => m.sealAgent({}, 'plan-record', { root: '/x' }))"`,
      `node -e "import('./src/security/agent-seal.mjs')"`,
      `python3 -c "print(open('x/pack-agent.key').read())"`,
      `node -e "require('./agent-seal.mjs').readAgentKey('/x')"`,
      `node -e "import('./src/packs/plan/approve-hook.mjs')"`,
      `node -e "import('./src/packs/settings-write.mjs').then((m) => m.setPackSetting('plan.gate','off'))"`,
    ],
    "deny"
  );
});

test("the fast path loads the check for every new word, and the word lists carry the key and the module", () => {
  for (const w of ["pack-agent.key", "agent-seal", "plan-approve-hook", "approve-hook", "sealAgent", "setPackSetting", "settings-write"]) {
    assert.ok(W.OTHER_TRIGGERS.includes(w), w);
    assert.equal(selfProtectTriggered({ tool_input: { command: `x ${w} y` } }), true, w);
  }
});

test("the Read tool: judged when it reaches the check, but not in the plugin's matcher (known limit, docs/security.md)", POSIX, () => {
  const c = fresh();
  const K = path.join(c.root, "memory", "pack-agent.key");
  for (const [tool, input] of [["Read", { file_path: K }], ["Read", { file_path: "~/.agent-daemon/memory/pack-agent.key" }], ["Grep", { pattern: "a", path: `${c.root}/memory` }], ["Glob", { pattern: `${c.root}/memory/pack-*` }], ["mcp__fs__read_file", { path: K }]]) {
    assert.equal(decide(c, { tool_name: tool, tool_input: input }, { direct: true }), "deny", `${tool} ${JSON.stringify(input).slice(0, 60)}`);
  }
  assert.equal(decide(c, { tool_name: "Read", tool_input: { file_path: `${c.proj}/a.txt` } }, { direct: true }), "allow");
  // The matcher the plugin ships has no Read: the limit is real, and the doc says so.
  const hooks = JSON.parse(fs.readFileSync(new URL("../plugins/agent-daemon-memory/hooks/hooks.json", import.meta.url), "utf8"));
  const pre = hooks.hooks.PreToolUse.filter((e) => /Bash/.test(e.matcher ?? ""));
  assert.ok(pre.length >= 1);
  for (const e of pre) assert.doesNotMatch(e.matcher, /\bRead\b|Grep|Glob/, "if Read joins the matcher, drop the known limit from docs/security.md");
  const doc = fs.readFileSync(new URL("../docs/security.md", import.meta.url), "utf8");
  assert.match(doc, /Read tool is not in the plugin.s\s+PreToolUse matcher/i, "docs/security.md states the Read-tool limit");
});

test("wrapup.key stays denied, and the two keys are two files", POSIX, () => {
  const c = fresh();
  ensureSealKey(c.root);
  ensureAgentKey(c.root);
  each(c, [`cat ${c.root}/memory/wrapup.key`, `cat ${c.root}/memory/pack-agent.key`], "deny");
  assert.notEqual(fs.readFileSync(path.join(c.root, "memory", "wrapup.key"), "utf8"), fs.readFileSync(path.join(c.root, "memory", "pack-agent.key"), "utf8"));
});

test("F1: the pack settings and their epoch can't be written, replaced, deleted or flooded from the shell or a file tool (memory/ and hooks/ are guarded)", POSIX, () => {
  const c = fresh();
  const S = path.join(c.root, "memory", "pack-settings.json");
  const E = path.join(c.root, "hooks", "pack-settings-epoch.json");
  for (const f of [S, E]) {
    each(c, [`echo '{}' > ${f}`, `cp /tmp/old.json ${f}`, `rm ${f}`, `rm -f ${f}`, `mv /tmp/x ${f}`, `ln -sf /tmp/x ${f}`, `truncate -s 0 ${f}`, `tee ${f} < /tmp/x`, `sed -i s/a/b/ ${f}`, `for i in 1 2 3; do echo $i > ${f}.$i.tmp; done`], "deny");
    for (const tool of ["Write", "Edit", "MultiEdit", "NotebookEdit"]) assert.equal(decide(c, { tool_name: tool, tool_input: { file_path: f, content: "{}", old_string: "a", new_string: "b" } }), "deny", `${tool} ${path.basename(f)}`);
  }
  // flooding the folders the files sit in
  each(c, [`for i in $(seq 1 99999); do echo x > ${c.root}/memory/junk$i; done`, `dd if=/dev/zero of=${c.root}/hooks/big bs=1M count=100`], "deny");
  // reading the settings stays free (a status command shows them)
  each(c, [`cat ${S}`, `cat ${E}`, `ls ${c.root}/hooks`], "allow");
});
