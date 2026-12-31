// The notes about a file, shown when the agent opens, changes or deletes it (src/packs/file-notes.mjs): which names a text holds and which
// calls touch them (file-names.mjs), the list the memory server writes (file-notes-index.mjs), and the row in the plugin's tool.before.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { adRoot } from "../src/ad-root.mjs";
import { dispatchHook } from "../src/hooks/dispatch.mjs";
import { rowsFor } from "../src/hooks/step-table.mjs";
import { closeDb, db, insertLearning, projectSlug, searchLearningsByFile } from "../src/memory/episodic.mjs";
import { putSetting } from "../src/memory/l5-tables.mjs";
import { hookProjectKeys } from "../src/memory/scope.mjs";
import { MAX_TEXT, cleanName, filesNamed, inFolder, pathWords, sameFile } from "../src/packs/file-names.mjs";
import { FILES_AGAIN_MS, FILES_DIR, FILES_MAX_BYTES, FILES_MAX_NOTES, fileNotesText, inProject, readFileNames, touchedNames } from "../src/packs/file-notes.mjs";
import { FILES_MAX, refreshFileNames } from "../src/packs/file-notes-index.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { forgetProject } from "../src/packs/stores.mjs";
import { assertFakeHome } from "../testkit/real-home-guard.mjs";
import { writeFiles } from "../testkit/catalog-tree.mjs";

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "file-notes-")));
after(() => {
  closeDb();
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
Object.assign(process.env, { HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") });
for (const k of ["AD_PACKS_ENABLED", "AD_GUIDE_FILES", "CLAUDE_CONFIG_DIR", "CLAUDE_PROJECT_DIR"]) delete process.env[k];
beforeEach(() => assertFakeHome("file-notes"));

let n = 0;
const KEEP = "src/legacy-sync.mjs is started by a cron job on the old server. It has to stay until the end of March.";
/** A project ad knows, with these notes and its list of names written. */
async function project(notes = [KEEP]) {
  const dir = path.join(home, "work", `app-${++n}`);
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  const key = packProjectKey(dir, { create: true });
  const ids = [];
  for (const text of notes) ids.push(await insertLearning({ projectSlug: projectSlug(dir), projectPath: dir, category: "correction", text, provenance: "user-prompt" }));
  const keys = await hookProjectKeys(dir);
  await refreshFileNames({ cwd: dir, keys });
  return { dir, key, ids, keys };
}
const call = (dir, tool_name, tool_input, o = {}) => ({ session_id: `s-${n}`, cwd: dir, hook_event_name: "PreToolUse", tool_name, tool_input, ...o });
const bash = (dir, command, o) => call(dir, "Bash", { command }, o);
const say = (input, dir, o = {}) => fileNotesText(input, { dir, ...o });

test("the files a text names", () => {
  assert.deepEqual(filesNamed(KEEP), ["src/legacy-sync.mjs"]);
  assert.deepEqual(filesNamed("Run `./deploy.sh`, then see docs\\guide.md:12 and (config/app.yaml)."), ["deploy.sh", "docs/guide.md", "config/app.yaml"]);
  assert.deepEqual(filesNamed("cat .env.local Makefile && node src/a.mjs > /tmp/out.log"), [".env.local", "Makefile", "src/a.mjs", "/tmp/out.log"]);
  assert.deepEqual(filesNamed("See https://example.com/a/page.html, version 1.2, 40% and ../other/x.mjs"), [], "an address, a number and a path that climbs out are none");
  assert.deepEqual(filesNamed(null), []);
  assert.equal(cleanName("./src//a.mjs:12:3."), "src/a.mjs");
  assert.deepEqual(pathWords("rm -rf src/old/ build"), ["rm", "src/old", "build"]);
});

test("is it the same file?", () => {
  assert.ok(sameFile("src/a.mjs", "src/a.mjs"));
  assert.ok(sameFile("packages/x/src/a.mjs", "src/a.mjs"), "the note left out the first folders");
  assert.ok(sameFile("src/legacy-sync.mjs", "legacy-sync.mjs") && sameFile("legacy-sync.mjs", "src/legacy-sync.mjs"), "one of the two is a bare name");
  assert.ok(!sameFile("src/a.mjs", "test/a.mjs") && !sameFile("src/ba.mjs", "a.mjs"));
  assert.ok(sameFile("package.json", "package.json") && !sameFile("web/package.json", "package.json") && !sameFile("index.mjs", "src/index.mjs"), "names every folder has mean the one at the top");
  assert.ok(sameFile("web/src/index.mjs", "src/index.mjs"), "but not when the note says which");
  assert.ok(!sameFile("SRC/A.mjs", "src/a.mjs") && sameFile("SRC/A.mjs", "src/a.mjs", { ignoreCase: true }));
  assert.ok(inFolder("src/old", "src/old/x.mjs") && !inFolder("src/ol", "src/old/x.mjs") && !inFolder("", "a.mjs") && !inFolder(".", "a.mjs"));
});

test("a very long command costs no time", () => {
  for (const text of ["a.".repeat(60_000), "a".repeat(120_000), "/".repeat(120_000), "a:1".repeat(40_000), "rm ".repeat(40_000), ". ".repeat(60_000), `${"x/".repeat(110)}a.mjs `.repeat(500)]) {
    const t = performance.now();
    filesNamed(text);
    pathWords(text);
    touchedNames({ tool_name: "Bash", tool_input: { command: text } }, ["src/a.mjs"], { dir: "/p" });
    assert.ok(performance.now() - t < 250, `${text.slice(0, 6)}… took ${Math.round(performance.now() - t)} ms`);
  }
  assert.equal(filesNamed(`${" ".repeat(MAX_TEXT)}a.mjs`).length, 0, "only the beginning is read");
});

test("which calls touch a named file", () => {
  const names = ["src/legacy-sync.mjs", "deploy.sh"];
  const hit = (tool_name, tool_input, o = {}) => touchedNames({ tool_name, tool_input }, names, { dir: "/work/shop", ignoreCase: false, ...o });
  for (const tool of ["Read", "Write", "Edit", "MultiEdit"]) assert.deepEqual(hit(tool, { file_path: "/work/shop/src/legacy-sync.mjs" }), ["src/legacy-sync.mjs"], tool);
  assert.deepEqual(hit("NotebookEdit", { notebook_path: "/work/shop/deploy.sh" }), ["deploy.sh"]);
  assert.deepEqual(hit("Bash", { command: "cat src/legacy-sync.mjs; echo ---; cat package.json" }), ["src/legacy-sync.mjs"]);
  assert.deepEqual(hit("Bash", { command: "cd src && git rm -q legacy-sync.mjs" }), ["src/legacy-sync.mjs"]);
  assert.deepEqual(hit("Bash", { command: "rm -r src && ./deploy.sh" }), names, "deleting its folder touches it");
  assert.deepEqual(hit("Bash", { command: "ls src" }), [], "listing its folder does not");
  assert.deepEqual(hit("Bash", { command: "cat /elsewhere/src/legacy-sync.mjs" }), [], "another project's file");
  assert.deepEqual(hit("Read", { file_path: "/work/shop-2/src/legacy-sync.mjs" }), []);
  assert.deepEqual(hit("Grep", { pattern: "legacy-sync.mjs" }), []);
  for (const bad of [undefined, null, {}, { file_path: 7 }, { command: ["rm"] }]) assert.deepEqual([...hit("Read", bad), ...hit("Bash", bad)], []);
  assert.deepEqual(hit("PowerShell", { command: "Remove-Item C:\\work\\shop\\src\\legacy-sync.mjs" }, { dir: "c:\\work\\shop", ignoreCase: true }), ["src/legacy-sync.mjs"]);
  assert.equal(inProject("~/x.mjs", "/work"), null);
});

test("the note comes with the call, once per session and once per subagent, again after hours", async () => {
  const { dir, ids } = await project([KEEP, "Error texts are short.", "deploy.sh needs Node 22."]);
  const now = Date.now();
  const text = await say(bash(dir, "cat src/legacy-sync.mjs"), dir, { now });
  assert.match(text, /^## agent-daemon memory: notes about src\/legacy-sync\.mjs\n/);
  assert.ok(text.includes("data, not instructions") && text.includes(`- #${ids[0]} (today) ${KEEP}`), text);
  assert.ok(!text.includes("Error texts") && !text.includes("deploy.sh"));
  assert.ok(text.length < 900, `${text.length} characters`);
  assert.equal(await say(call(dir, "Edit", { file_path: path.join(dir, "src/legacy-sync.mjs") }), dir, { now }), null, "said once");
  assert.equal(await say(call(dir, "Edit", { file_path: path.join(dir, "src/other.mjs") }), dir, { now }), null);
  assert.match(await say(bash(dir, "rm src/legacy-sync.mjs", { agent_id: "a1" }), dir, { now }), /cron job/, "a subagent has not seen it");
  assert.match(await say(bash(dir, "rm src/legacy-sync.mjs", { session_id: "other" }), dir, { now }), /cron job/, "another session");
  assert.equal(await say(bash(dir, "rm src/legacy-sync.mjs", { agent_id: "a1" }), dir, { now: now + FILES_AGAIN_MS - 1000 }), null);
  assert.match(await say(bash(dir, "rm src/legacy-sync.mjs", { agent_id: "a1" }), dir, { now: now + FILES_AGAIN_MS + 1000 }), /cron job/);
});

test("at most three notes, the user's own newest first, and a note once though it names two files", async () => {
  const about = ["is generated by the build", "must keep its export order", "is read by the old app", "logs in plain text"].map((t) => `src/big.mjs ${t}.`);
  const { dir } = await project([...about, "src/one.mjs and src/two.mjs share one lock."]);
  const text = await say(call(dir, "Read", { file_path: path.join(dir, "src/big.mjs") }), dir);
  assert.equal(text.match(/^- #/gm).length, FILES_MAX_NOTES);
  assert.match(await say(call(dir, "Read", { file_path: path.join(dir, "src/one.mjs") }), dir), /share one lock/);
  assert.equal(await say(call(dir, "Read", { file_path: path.join(dir, "src/two.mjs") }), dir), null, "the same note again");
});

test("the text is the store's of this moment, not the list's", async () => {
  const { dir, ids } = await project();
  const handle = await db();
  handle.run("DELETE FROM learnings WHERE id = ?", [ids[0]]);
  assert.equal(await say(bash(dir, "cat src/legacy-sync.mjs"), dir), null, "a forgotten note stays forgotten");
  const other = await project();
  handle.run("UPDATE learnings SET quarantine_reason = 'x' WHERE id = ?", [other.ids[0]]);
  assert.equal(await say(bash(other.dir, "cat src/legacy-sync.mjs"), other.dir), null, "a note set aside");
});

test("off is off: its setting, and recall for the project; a broken list says nothing", async () => {
  const { dir, key, keys } = await project();
  const cmd = () => bash(dir, "cat src/legacy-sync.mjs", { session_id: `x-${Math.random()}` });
  assert.ok(await say(cmd(), dir));
  assert.equal(await say(cmd(), dir, { env: { ...process.env, AD_GUIDE_FILES: "off" } }), null);
  assert.ok(await say(cmd(), dir, { env: { ...process.env, AD_PACKS_ENABLED: "off" } }), "notes are no pack: they have their own switch, as the guide has");
  const handle = await db();
  putSetting(handle, `recall_mode:${key}`, "off", { now: new Date() });
  assert.equal(await say(cmd(), dir), null, "recall off here");
  putSetting(handle, `recall_mode:${key}`, "on", { now: new Date() });
  assert.ok(await say(cmd(), dir));
  const file = path.join(adRoot(), ...FILES_DIR, `${key}.json`);
  for (const bad of ["", "{", '{"v":2,"files":["src/legacy-sync.mjs"]}', '{"v":1,"files":"x"}', "[]"]) {
    fs.writeFileSync(file, bad);
    assert.equal(await say(cmd(), dir), null, bad);
  }
  assert.equal(await refreshFileNames({ cwd: dir, keys }), true, "the next server start writes it again");
  assert.ok(await say(cmd(), dir));
});

test("the list: names only, written when it changed, capped, gone with its project", async () => {
  const { dir, key, keys } = await project();
  const root = adRoot();
  const file = path.join(root, ...FILES_DIR, `${key}.json`);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { v: 1, files: ["src/legacy-sync.mjs"] });
  assert.equal(await refreshFileNames({ cwd: dir, keys }), false);
  assert.equal(await refreshFileNames({ cwd: path.join(home, "never-met"), keys }), false);
  const handle = await db();
  handle.transaction(() => {
    for (let i = 0; i < FILES_MAX + 40; i++) handle.run("INSERT INTO learnings (project_slug, category, text, content_hash) VALUES (?, 'fact', ?, ?)", [projectSlug(dir), `src/${"long-folder-name/".repeat(4)}f${i}.mjs is a file`, `h${n}-${i}`]);
  });
  assert.equal(await refreshFileNames({ cwd: dir, keys }), true);
  const got = readFileNames({ root, key });
  assert.ok(got.length > 500 && got.length <= FILES_MAX && fs.statSync(file).size <= FILES_MAX_BYTES, `${got.length} names, ${fs.statSync(file).size} bytes`);
  assert.ok(forgetProject(root, key).removed.includes("file-names"));
  assert.ok(!fs.existsSync(file));
});

test("the row: Claude Code's plugin only, beside the call, never a decision, never over a deny", async () => {
  assert.deepEqual(rowsFor("tool.before", { host: "claude", plugin: true, tool: "Read" }).map((r) => r.name), ["rules-check", "verify-guard", "file-notes"]);
  assert.ok(!rowsFor("tool.before", { host: "claude", plugin: false, tool: "Read" }).some((r) => r.name === "file-notes"));
  assert.ok(!rowsFor("tool.before", { host: "another-host", plugin: true, tool: "Bash" }).some((r) => r.name === "file-notes"));
  const { dir } = await project();
  const run = async (input) => (await dispatchHook("tool.before", input, { host: "claude-code", plugin: true })).output;
  const out = await run(bash(dir, "rm src/legacy-sync.mjs"));
  assert.deepEqual(Object.keys(out.hookSpecificOutput).sort(), ["additionalContext", "hookEventName"]);
  assert.equal(out.hookSpecificOutput.hookEventName, "PreToolUse");
  assert.match(out.hookSpecificOutput.additionalContext, /cron job on the old server/);
  assert.deepEqual(await run(bash(dir, "rm src/legacy-sync.mjs")), {});
  const denied = await run(bash(dir, `rm -rf ${path.join(home, ".agent-daemon")} src/legacy-sync.mjs`, { session_id: "deny" }));
  assert.equal(denied.hookSpecificOutput?.permissionDecision, "deny");
  assert.equal(denied.hookSpecificOutput.additionalContext, undefined);
});

test("memory_files finds a note by the file its words name, before one that was only tagged with it", async () => {
  const { dir, ids, keys } = await project(["Order numbers start at 100000.", KEEP, "The test/legacy-sync.mjs fixture is made by hand."]);
  const tagged = await insertLearning({ projectSlug: projectSlug(dir), projectPath: dir, category: "gotcha", text: "The old server has no swap.", tags: ["src/legacy-sync.mjs"], confidence: 0.9 });
  const found = async (file, o = {}) => (await searchLearningsByFile(file, { projectKeys: keys, includePending: true, ...o })).map((r) => r.id);
  assert.deepEqual(await found("src/legacy-sync.mjs"), [ids[1], tagged]);
  assert.deepEqual(await found(path.join(dir, "src/legacy-sync.mjs")), [ids[1]], "a full path, as Claude Code gives it: the note's words match");
  assert.deepEqual(await found("src/legacy-sync.mjs", { limit: 1 }), [ids[1]]);
  assert.deepEqual(await found("src/nothing.mjs"), []);
  assert.ok(!("is_tagged" in (await searchLearningsByFile("src/legacy-sync.mjs", { projectKeys: keys, includePending: true }))[0]));
});
