// The commands the rendered flows skills tell the model to run, run against the real server.
// 3.4.0's evals found the preset skills passing `--session`, `--preset` and `--override` to a server
// that took only `--host`, `--project` and `--section`: every context block was `flows-context: error
// bad-args`, and the text tests pinned the command string, not that the server accepts it. So: render every
// host's skills, pull out each `flows.mjs …` (Claude Code) or `<flows-cli> …` (every other host)
// invocation, fill the placeholders the host would, and run it. A flag the server doesn't take, or a verb
// this file doesn't know, fails here.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSources } from "../src/flows/sources.mjs";
import { PRESETS } from "../src/flows/catalog.mjs";
import { renderClaude } from "../src/flows/render-claude.mjs";
import { CODEX_LATER, renderCodex } from "../src/flows/render-codex.mjs";
import { BETA_LATER } from "../src/flows/render-beta.mjs";
import { renderCursor } from "../src/flows/render-cursor.mjs";
import { renderGemini } from "../src/flows/render-gemini.mjs";
import { renderCopilot } from "../src/flows/render-copilot.mjs";
import { CORE_PRESETS } from "../src/flows/modes.mjs";
import { flowsMain } from "../src/flows/cli.mjs";
import { main } from "../src/flows/server.mjs";
import { runSecondOpinion } from "../src/flows/second-opinion.mjs";
import { offGrammar } from "../src/flows/context.mjs";

const SERVER = fileURLToPath(new URL("../src/flows/server.mjs", import.meta.url));
const SRC = loadSources();
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "flows-skillcmd-")));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const project = path.join(tmp, "proj");
const root = path.join(tmp, "ad");
const home = path.join(tmp, "home");
for (const d of [project, root, home]) fs.mkdirSync(d, { recursive: true });
const ENV = { PATH: process.env.PATH, AD_ROOT: root, HOME: home, USERPROFILE: home, AD_SKIP_CLAUDE_CLI: "1" };

/** A command line as the shell would split it: double quotes group, nothing else is special. */
function words(line) {
  const out = [];
  for (const m of line.matchAll(/"([^"]*)"|(\S+)/g)) out.push(m[1] ?? m[2]);
  return out;
}

/** What the host and the model fill in: the project folder, the session id, `<name>` and every other `<placeholder>`. */
const fill = (s) =>
  s
    .replaceAll("${CLAUDE_PROJECT_DIR}", project)
    .replaceAll("${CLAUDE_SESSION_ID}", "sess-1")
    .replaceAll("$PWD", project)
    .replaceAll("<name>", "read-only")
    .replace(/<[^<>\n]*>/g, "x");

/** Every distinct invocation in a rendered tree: { file, args } with args the words after the entry point. */
function invocations(tree, re) {
  const seen = new Map();
  for (const [file, text] of Object.entries(tree)) {
    for (const m of text.replaceAll('\\"', '"').matchAll(re)) {
      const line = m[1].trim();
      if (/^\S+:\*\)/.test(line)) continue; // the allowed-tools rule, not a call
      if (!seen.has(line)) seen.set(line, file);
    }
  }
  return [...seen].map(([line, file]) => ({ file, line, args: words(fill(line)) }));
}

const CLAUDE_RE = /node "\$\{CLAUDE_PLUGIN_ROOT\}\/server\/flows\.mjs" ([^`\n]+)/g;
const CLI_RE = /<flows-cli> ([^`\n]+)/g;
const HOSTS = {
  "claude-code": { tree: renderClaude(SRC), re: CLAUDE_RE },
  codex: { tree: renderCodex(SRC), re: CLI_RE },
  cursor: { tree: renderCursor(SRC), re: CLI_RE },
  gemini: { tree: renderGemini(SRC), re: CLI_RE },
  copilot: { tree: renderCopilot(SRC), re: CLI_RE },
};
// What a skill may call, and who tests it: `context` and `second-opinion` here; the rest are positional,
// stateful verbs with their own tests (flows-run, flows-f2, flows-apply-safety, flows-f5).
const VERBS = new Set(["context", "second-opinion", "runs", "inplace", "apply", "state"]);

for (const [host, { tree, re }] of Object.entries(HOSTS)) {
  const calls = invocations(tree, re);
  const contexts = calls.filter((c) => c.args[0] === "context");

  test(`${host}: every flows verb a skill runs is one this suite knows`, () => {
    for (const c of calls) assert.ok(VERBS.has(c.args[0]), `${c.file}: unknown verb in \`${c.line}\``);
  });

  test(`${host}: every preset's context command, and its override command, run clean`, async () => {
    // A preset a host does not render yet (CODEX_LATER, BETA_LATER) has no skill to check.
    const later = host === "claude-code" ? new Set() : host === "codex" ? CODEX_LATER : BETA_LATER;
    for (const preset of CORE_PRESETS.filter((p) => !later.has(p))) {
      for (const override of [false, true]) {
        const call = contexts.find((c) => c.args.includes("--preset") && c.args[c.args.indexOf("--preset") + 1] === preset && c.args.includes("--override") === override);
        assert.ok(call, `${host}: no ${override ? "override " : ""}context command for ${preset} in the rendered skills`);
        const out = await run(host, call.args);
        const rows = out.trim().split("\n");
        assert.deepEqual(offGrammar(rows), [], `${host} ${preset}: ${call.line}`);
        assert.equal(rows[0], "flows-context: 1", `${host} ${preset}: ${call.line} printed ${rows[0]}`);
        assert.ok(rows.some((r) => r.startsWith("work-mode-line: ")), `${host} ${preset}: the preset's work-mode row is missing`);
        if (override) assert.ok(rows.includes("work-mode-override: read-only"), `${host} ${preset}: the override did not apply`);
        else assert.ok(!rows.some((r) => r.startsWith("work-mode-override:")), `${host} ${preset}: an override appeared with none asked`);
      }
    }
  });

  test(`${host}: every context command in any skill is accepted`, async () => {
    for (const c of contexts) {
      const first = (await run(host, c.args)).split("\n")[0];
      assert.equal(first, "flows-context: 1", `${c.file}: \`${c.line}\` printed ${first}`);
    }
  });

  if (host === "claude-code" || host === "codex") {
    test(`${host}: the second-opinion command is accepted`, async () => {
      const call = calls.find((c) => c.args[0] === "second-opinion");
      assert.ok(call, `${host}: no second-opinion command in the rendered skills`);
      assert.deepEqual(call.args.slice(0, 2), ["second-opinion", "run"]);
      const meta = path.join(tmp, "wt", ".flows-meta"); // the files live in a run's meta folder
      fs.mkdirSync(meta, { recursive: true });
      const diff = path.join(meta, "d.diff");
      const lens = path.join(meta, "lens.md");
      fs.writeFileSync(diff, "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n");
      fs.writeFileSync(lens, "look at x");
      // The flags are the skill's own; only the two file paths are swapped for real files.
      const args = call.args.slice(2).map((a, i, all) => (all[i - 1] === "--diff" ? diff : all[i - 1] === "--lens" ? lens : a));
      const lines = [];
      const code = await runSecondOpinion(args, { out: (l) => lines.push(l), env: ENV, config: { secondOpinion: { value: "on" } }, ask: async () => ({ status: "ok", text: "fine" }) });
      assert.equal(code, 0, lines.join("\n"));
      assert.match(lines[0], /^second opinion from /, lines.join("\n"));
    });
  }
}

test("claude-code: the server entry itself takes the second-opinion command (no launcher: it skips, it never errors)", async () => {
  const call = invocations(HOSTS["claude-code"].tree, CLAUDE_RE).find((c) => c.args[0] === "second-opinion");
  let out = "";
  assert.equal(await main(call.args, { write: (s) => (out += s), env: ENV, cwd: project }), 0);
  assert.match(out, /^second opinion: skipped, /);
});

/** Run one context invocation the way its host does and return what it printed. */
async function run(host, args) {
  if (host === "claude-code") {
    // The real entry point, as a process: the same argv the host's shell would pass.
    const r = spawnSync(process.execPath, [SERVER, ...args], { cwd: project, env: ENV, encoding: "utf8", timeout: 60e3 });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  }
  const lines = [];
  assert.equal(await flowsMain(args, { out: (l) => lines.push(l), env: ENV, home, root, cwd: project }), 0, lines.join("\n"));
  return lines.join("\n");
}

test("every preset is one of the six whose context command is checked above", () => {
  assert.deepEqual(PRESETS.filter((p) => !CORE_PRESETS.includes(p)), []);
});
