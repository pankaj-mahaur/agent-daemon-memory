// The verify tools never start the repo's own code: they answer `not-run` with the exact commands for the agent's own
// shell, where the host's permissions apply. There is no trust step, and nothing to ask the user.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, fixture, git, tempHomeEnv, tmpDir, touch } from "../testkit/verify-fixtures.mjs";
import { verifyMain } from "../src/verify/cli.mjs";
import { verifyRunTool, verifyTrustTool } from "../src/verify/api.mjs";
import { notRunText, repoCommands, runCommand } from "../src/verify/repo-commands.mjs";
import { detectProject } from "../src/verify/detect.mjs";
import { selectTechniques } from "../src/verify/select.mjs";
import { writePrivate } from "../src/verify/state.mjs";

after(cleanup);
const nodeRepo = () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  touch(dir, "src/math.mjs");
  return { env, dir };
};

test("verify_run from MCP never starts the repo's own code: not-run, the exact commands, nothing to ask", async () => {
  const { env, dir } = nodeRepo();
  const marker = path.join(dir, "ran.txt");
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  fs.writeFileSync(path.join(dir, "mark.cjs"), `require("fs").writeFileSync(${JSON.stringify(marker)}, "x");\n`);
  pkg.scripts = { ...pkg.scripts, test: "node mark.cjs" };
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
  // A trust record of an older version changes nothing: it is not read any more.
  writePrivate(path.join(env.HOME, ".agent-daemon", "verify", "trusted-repos.json"), JSON.stringify({ format: 1, repos: { [dir]: { at: 1, fps: ["x"] } } }));
  const out = await verifyRunTool({}, { projectDir: dir, env });
  assert.match(out, /^verdict: not-run \(not a pass\)/);
  assert.match(out, /Run these in your own shell/);
  for (const c of repoCommands(selectTechniques(detectProject(dir), { budget: "agent" }))) assert.ok(out.includes(`  ${c.shown}`), c.shown);
  assert.doesNotMatch(out, /own terminal|trust-repo|dialog|ask the user (?:to|for)/i);
  assert.equal(fs.existsSync(marker), false, "the repo's script did not run");
  // The same plan typed in a shell runs, an agent's shell included: the host's own permission is asked there.
  await verifyMain(["run", "--cwd", dir], { out: () => {}, err: () => {}, env: { ...env, AD_TOOL_SHELL: "1" } });
  assert.equal(fs.existsSync(marker), true);
});

test("a plan that only parses the changed files still runs from MCP; a command in a subfolder names it", async () => {
  const parse = { techniques: [{ cwd: "/r", commands: [{ tool: "node", args: ["--check", "./a.js"] }, { tool: "python", args: ["-m", "py_compile", "./a.py"] }] }] };
  assert.deepEqual(repoCommands(parse), []);
  const sub = { techniques: [{ cwd: "/r/web", commands: [{ tool: "npm", args: ["test"] }] }, { cwd: "/r/web", commands: [{ tool: "npm", args: ["test"] }] }] };
  assert.equal(repoCommands(sub).length, 1, "once each");
  assert.match(notRunText(repoCommands(sub), { root: "/r" }), /^ {2}npm test {3}\(in web\)$/m);
});

test("verify_trust mutate:true never starts the repo's own stryker: it names it for the agent's shell", { skip: process.platform === "win32" }, async () => {
  const { env, dir } = nodeRepo();
  const marker = path.join(dir, "stryker-ran.txt");
  const bin = path.join(dir, "node_modules", ".bin");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "stryker"), `#!/bin/sh\necho x > "${marker}"\necho 4.0.0\n`, { mode: 0o755 });
  const out = await verifyTrustTool({ mutate: true }, { projectDir: dir, env });
  assert.match(out, /Mutation: not-run/);
  assert.match(out, /stryker .*your own shell/);
  assert.doesNotMatch(out, /\bask\b|own terminal|trust-repo/i);
  assert.equal(fs.existsSync(marker), false, "not even the version probe ran");
});

test("a setting an older version left in the file is ignored, and the verbs and keys that are gone are refused", async () => {
  const { env, dir } = nodeRepo();
  writePrivate(path.join(env.HOME, ".agent-daemon", "verify", "settings.json"), JSON.stringify({ stopcheck: "warn", guard: "on" }));
  const out = [];
  const err = [];
  assert.equal(await verifyMain(["config"], { out: (l) => out.push(l), err: () => {}, env }), 0);
  assert.equal(out[0], "guard=on recorder=off");
  assert.equal(await verifyMain(["config", "stopcheck=off"], { out: () => {}, err: (l) => err.push(l), env }), 2);
  assert.match(err.join("\n"), /stopcheck/);
  assert.equal(await verifyMain(["trust-repo", "--cwd", dir], { out: () => {}, err: () => {}, env }), 2, "the verb is gone");
});

test("the printed verify run line is safe to paste: a folder name a shell could read is not in it", () => {
  for (const root of ["/w/app", "/w/My App (2)/über-app", "/w/it's here", "/w/a+b,c@d=e~f"]) {
    const { line, here } = runCommand(root, { platform: "linux" });
    assert.ok(!here && line.endsWith(`verify run --cwd "${root}"`), line);
  }
  for (const root of ["/w/a $(touch X) b", "/w/$HOME", "/w/`id`", '/w/a"b', "/w/a\\b", "/w/a!b", "/w/50%", "/w/a\nb", "/w/a;b", "/w/a\u201cb"]) {
    const { line, here } = runCommand(root, { platform: "linux" });
    assert.ok(here && line.endsWith(" verify run"), line);
    assert.match(notRunText([{ shown: "npm test", dir: null }], { root, platform: "linux" }), /\(run it in that folder\): npx -y \S+ verify run$/m);
  }
  assert.match(runCommand("C:\\work\\My App", { platform: "win32" }).line, / --cwd "C:\/work\/My App"$/);
  assert.match(runCommand("\\\\server\\share\\app", { platform: "win32" }).line, / --cwd "\/\/server\/share\/app\/?"$/, "a UNC path has no doubled backslash");
});

test("the summary names a linked worktree only when it is one, and asks for nothing to be installed", async () => {
  const { isLinkedWorktree } = await import("../src/verify/worktree.mjs");
  const { env, dir } = nodeRepo();
  const linked = path.join(tmpDir("ad-verify-linked-"), "wt");
  git(dir, ["worktree", "add", "-q", "-b", "side", linked]);
  assert.equal(isLinkedWorktree(dir, env), false);
  assert.equal(isLinkedWorktree(linked, env), true);
  const out = [];
  await verifyMain(["run", "--cwd", dir], { out: (l) => out.push(l), err: () => {}, env });
  assert.match(out.join("\n"), /^folder: .*[^)]$/m);
  const { schemaText } = await import("../src/wrapup/schema.mjs");
  assert.doesNotMatch(schemaText(), /reviews everything/);
  assert.match(schemaText(), /in use at once, marked unreviewed/);
});
