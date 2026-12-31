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
import { claimDelivery } from "../src/memory/recall-deliver.mjs";
import { filesNamed, inFolder, sameFile } from "../src/packs/file-names.mjs";
import { COMPACTED, FILES_DIR, FILES_MAX_BYTES, FILES_MAX_NOTES, fileNotesText, readFileNames, touchedNames } from "../src/packs/file-notes.mjs";
import { touchedFiles } from "../src/packs/touched-files.mjs";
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
  assert.deepEqual(filesNamed("src/a.mjs:12-40, src/b.mjs:7:3 and src/c.mjs\u2014keep them; Makefile needs tabs, .env.local stays private"), ["src/a.mjs", "src/b.mjs", "src/c.mjs", "Makefile", ".env.local"]);
  assert.deepEqual(filesNamed("app/[id]/page.tsx, src/(auth)/login.tsx (see docs/\u00fcbersicht.md)"), ["app/[id]/page.tsx", "src/(auth)/login.tsx", "docs/\u00fcbersicht.md"]);
  assert.deepEqual(filesNamed("Node.js, e.g. path.join, process.env.HOME, console.log, bob@example.com, example.com, https://x.dev/a/b.html, src/*.mjs, ../x/y.mjs, version 1.2, $HOME/a.sh"), [], "code, addresses, patterns and paths that climb out are none");
  assert.deepEqual(filesNamed("**src/a.mjs** [src/b.mjs](src/c.mjs) fix(src/d.mjs): src/e.mjs#L12, is it src/f.mjs? *src/g.mjs*!"), ["src/a.mjs", "src/b.mjs", "src/c.mjs", "src/d.mjs", "src/e.mjs", "src/f.mjs", "src/g.mjs"], "with the marks of the text around them");
  assert.deepEqual(filesNamed("_app.tsx, pages/_app.tsx, _build/x.mjs, __init__.py and _src/a.mjs_"), ["_app.tsx", "pages/_app.tsx", "_build/x.mjs", "__init__.py", "src/a.mjs"], "a name may begin with a line");
  assert.deepEqual(filesNamed("/work/my shop/src/a.mjs and /old/work/my shop/src/b.mjs", { tops: ["/work/my shop"] })[0], "src/a.mjs", "a project folder with a space");
  assert.deepEqual(filesNamed("/old/work/shop/src/b.mjs", { tops: ["/work/shop"] }), ["/old/work/shop/src/b.mjs"], "another folder that ends the same");
  assert.deepEqual(filesNamed("app.db, server.pem and go.mod must never be deleted"), ["app.db", "server.pem", "go.mod"]);
  assert.deepEqual(filesNamed("/work/shop/src/a.mjs, ~/shop/b.mjs, /other/src/c.mjs", { tops: ["/work/shop", "~/shop"] }), ["src/a.mjs", "b.mjs", "/other/src/c.mjs"], "a full path into the project is given from its top");
  assert.deepEqual(filesNamed("C:\\Work\\Shop\\src\\a.mjs", { tops: ["c:/work/shop"], ignoreCase: true }), ["src/a.mjs"]);
  assert.deepEqual(filesNamed(null), []);
});

test("is it the same file?", () => {
  assert.ok(sameFile("src/a.mjs", "src/a.mjs") && sameFile("src/a.mjs", "/src/a.mjs"));
  assert.ok(sameFile("packages/x/src/a.mjs", "src/a.mjs"), "the note left out the first folders");
  assert.ok(sameFile("src/legacy-sync.mjs", "legacy-sync.mjs"), "the note gives only the name");
  assert.ok(!sameFile("a.mjs", "src/a.mjs") && !sameFile("src/a.mjs", "packages/x/src/a.mjs"), "never the other way round: the touched path is known in full");
  assert.ok(!sameFile("src/a.mjs", "test/a.mjs") && !sameFile("src/ba.mjs", "a.mjs"));
  assert.ok(sameFile("package.json", "package.json") && !sameFile("web/package.json", "package.json"), "names every folder has mean the one at the top");
  assert.ok(sameFile("web/src/index.mjs", "src/index.mjs"), "but not when the note says which");
  assert.ok(!sameFile("SRC/A.mjs", "src/a.mjs") && sameFile("SRC/A.mjs", "src/a.mjs", { ignoreCase: true }));
  assert.ok(inFolder("src/old", "src/old/x.mjs") && !inFolder("src/ol", "src/old/x.mjs") && !inFolder("", "a.mjs"));
  assert.ok(inFolder("SRC", "src/x.mjs", { ignoreCase: true }) && !inFolder("SRC", "src/x.mjs"));
});

const touch = (tool_name, tool_input, { dir = "/work/shop", platform = "linux", home: h = "/home/me", ...o } = {}) => touchedFiles({ tool_name, tool_input, ...o }, { dir, platform, home: h });

test("the files a call touches, as paths from the top of the project", async () => {
  for (const tool of ["Read", "Write", "Edit", "MultiEdit"]) assert.deepEqual((await touch(tool, { file_path: "/work/shop/src/a.mjs" })).files, ["src/a.mjs"], tool);
  assert.deepEqual((await touch("NotebookEdit", { notebook_path: "/work/shop/n.ipynb" })).files, ["n.ipynb"]);
  for (const p of ["/work/shop-2/a.mjs", "/elsewhere/a.mjs", "/work/shop", "", 7, undefined, "x".repeat(9000)]) assert.deepEqual((await touch("Read", { file_path: p })).files, [], String(p).slice(0, 20));
  const sh = async (command, o) => (await touch("Bash", { command }, o)).files;
  assert.ok((await sh("cat src/a.mjs; echo ---; cat package.json")).includes("src/a.mjs"));
  assert.ok((await sh("cd src && git rm -q a.mjs")).includes("src/a.mjs"), "a cd counts");
  assert.ok((await sh("cat a.mjs", { cwd: "/work/shop/src" })).includes("src/a.mjs"), "and so does the folder the shell is in");
  assert.ok((await sh("cat ../../src/a.mjs", { cwd: "/work/shop/web/app" })).includes("src/a.mjs"));
  assert.ok((await sh("echo x > src/a.mjs")).includes("src/a.mjs"));
  assert.ok((await sh('sed -n 1,5p "src/my file.mjs"')).includes("src/my file.mjs"), "a quoted name stays whole");
  assert.ok((await sh('cat "/work/my shop/src/a.mjs"', { dir: "/work/my shop" })).includes("src/a.mjs"));
  assert.ok((await sh("for f in src/a.mjs 'src/b.mjs'; do wc -l $f; done")).includes("src/b.mjs"));
  assert.ok((await sh("git show HEAD:src/a.mjs")).includes("src/a.mjs") && (await sh("lint --file=src/a.mjs")).includes("src/a.mjs"));
  assert.ok((await sh("cat ~/shop/src/a.mjs", { dir: "/home/me/shop" })).includes("src/a.mjs"));
  assert.ok((await sh("code -g src/a.mjs:12")).includes("src/a.mjs") && (await sh("pytest test/a.py::test_b")).includes("test/a.py"));
  assert.ok((await sh("git -C web add package.json")).includes("web/package.json") && !(await sh("git -C web add package.json")).includes("package.json"));
  assert.ok((await sh("npm --prefix web exec eslint a.mjs")).includes("web/a.mjs"));
  for (const elsewhere of ["git -C /other rm src/a.mjs", "curl https://example.com/a.mjs", "scp host:src/a.mjs /tmp", "cat <<'E'\nfor f in src/a.mjs; do\nE"]) assert.ok(!(await sh(elsewhere)).some((f) => f.endsWith("a.mjs")), elsewhere);
  assert.deepEqual(await sh('cat "/srv/Program Files/other/src/a.mjs"'), []);
  assert.deepEqual(await sh("rm src/a.mjs", { cwd: "/elsewhere" }), [], "another project's file of the same name");
  assert.ok(!(await sh("cd $OUT && rm src/a.mjs")).includes("src/a.mjs"), "an unknown folder");
  assert.ok(!(await sh("git commit -F - <<'E'\nmove helpers out of src/a.mjs\nE")).some((f) => f.includes("a.mjs")), "a message is no file");
  assert.deepEqual((await touch("PowerShell", { command: "Remove-Item C:\\work\\shop\\src\\a.mjs" }, { dir: "c:\\work\\shop", platform: "win32" })).files, ["src/a.mjs"]);
  assert.ok((await sh("cat /c/work/shop/src/a.mjs", { dir: "C:\\work\\shop", platform: "win32" })).includes("src/a.mjs"), "Git Bash's spelling");
  for (const bad of [undefined, null, {}, { command: ["rm"] }, { command: 5 }]) assert.deepEqual(await touch("Bash", bad), { files: [], folders: [] });
  assert.deepEqual(await touch("Grep", { pattern: "a.mjs" }), { files: [], folders: [] });
});

test("a folder counts only as the target of a delete or a move", async () => {
  const gone = async (command, o) => (await touch("Bash", { command }, o)).folders;
  assert.deepEqual(await gone("rm -r src/old"), ["src/old"]);
  assert.deepEqual(await gone("git mv src/old src/new"), ["src/old"], "not the place it goes to");
  assert.deepEqual([await gone("mv tmp.txt src/"), await gone("mv -t src a.txt b.txt")], [["tmp.txt"], ["a.txt", "b.txt"]]);
  assert.deepEqual(await gone("git -C /work/shop rm -r src"), ["src"]);
  assert.deepEqual((await touch("PowerShell", { command: "Move-Item src\\old -Destination src" }, { dir: "C:\\work\\shop", platform: "win32" })).folders, ["src/old"]);
  assert.deepEqual(await gone('rm -rf "/work/my shop/src/"', { dir: "/work/my shop" }), ["src"]);
  assert.deepEqual(await gone("rm -f /tmp/out.log; ls src"), []);
  assert.deepEqual(await gone("rm -rf node_modules && npm ci && npx eslint src"), ["node_modules"]);
  assert.deepEqual(await gone("git commit -m 'rm the old src folder' && ls src"), []);
  assert.deepEqual(await gone("rm -rf ."), []);
});

test("a project opened through a link is the same project", { skip: process.platform === "win32" && "links need rights on Windows" }, async () => {
  const real = path.join(home, "real-shop");
  const link = path.join(home, "link-shop");
  fs.mkdirSync(real, { recursive: true });
  fs.symlinkSync(real, link);
  for (const dir of [real, link]) assert.deepEqual((await touch("Read", { file_path: path.join(real, "src/a.mjs") }, { dir })).files, ["src/a.mjs"]);
});

test("a very long command, note or path costs no time", async () => {
  for (const text of ["a.".repeat(60_000), "a".repeat(120_000), "/".repeat(120_000), "a:1".repeat(40_000), "rm ".repeat(40_000), ". ".repeat(60_000), "(".repeat(60_000), "for x in ".repeat(15_000), `${"x/".repeat(110)}a.mjs `.repeat(500)]) {
    const t = performance.now();
    filesNamed(text);
    await touchedNames({ tool_name: "Bash", tool_input: { command: text } }, ["src/a.mjs"], { dir: "/p" });
    await touchedNames({ tool_name: "Read", tool_input: { file_path: text } }, ["src/a.mjs"], { dir: "/p" });
    assert.ok(performance.now() - t < 500, `${text.slice(0, 6)}\u2026 took ${Math.round(performance.now() - t)} ms`);
  }
});

test("the note comes with the call, once per session and once per subagent, again after a compaction", async () => {
  const { dir, ids } = await project([KEEP, "Error texts are short.", "deploy.sh needs Node 22."]);
  const now = Date.now();
  const text = await say(bash(dir, "cat src/legacy-sync.mjs"), dir, { now });
  assert.match(text, /^## agent-daemon memory: notes about src\/legacy-sync\.mjs\n/);
  assert.ok(text.includes("data, not instructions") && text.includes(`- #${ids[0]} (today) ${KEEP}`), text);
  assert.ok(!text.includes("Error texts") && !text.includes("deploy.sh"));
  assert.ok(text.length < 900, `${text.length} characters`);
  assert.equal(await say(call(dir, "Edit", { file_path: path.join(dir, "src/legacy-sync.mjs") }), dir, { now: now + 1 }), null, "said once");
  assert.equal(await say(call(dir, "Edit", { file_path: path.join(dir, "src/other.mjs") }), dir, { now: now + 1 }), null);
  assert.match(await say(bash(dir, "rm src/legacy-sync.mjs", { agent_id: "a1" }), dir, { now: now + 1 }), /cron job/, "a subagent has not seen it");
  assert.match(await say(bash(dir, "rm src/legacy-sync.mjs", { session_id: "other" }), dir, { now: now + 1 }), /cron job/, "another session");
  assert.equal(await say(bash(dir, "rm src/legacy-sync.mjs"), dir, { now: now + 5 * 3_600_000 }), null, "hours later: still said");
  claimDelivery({ session: `s-${n}`, event: COMPACTED }, { now: now + 6 * 3_600_000 });
  assert.match(await say(bash(dir, "rm src/legacy-sync.mjs"), dir, { now: now + 6 * 3_600_000 + 1000 }), /cron job/, "after a compaction it is gone from the context");
  assert.equal(await say(bash(dir, "rm src/legacy-sync.mjs"), dir, { now: now + 6 * 3_600_000 + 2000 }), null);
});

test("a note is used up only by being shown", async () => {
  const letters = ["a", "b", "c", "d", "e"];
  const { dir, key } = await project(letters.map((l) => `src/${l}.mjs has rule ${l}${l}${l}.`));
  const seen = (text) => letters.filter((l) => (text ?? "").includes(`rule ${l}${l}${l}`));
  const all = seen(await say(bash(dir, `git add ${letters.map((l) => `src/${l}.mjs`).join(" ")}`), dir));
  assert.equal(all.length, FILES_MAX_NOTES);
  for (const l of letters) assert.deepEqual(seen(await say(bash(dir, `rm src/${l}.mjs`), dir)), all.includes(l) ? [] : [l], `${l}: ${all.includes(l) ? "said" : "not said yet"}`);
  const handle = await db();
  const two = await project();
  putSetting(handle, `recall_mode:${two.key}`, "off", { now: new Date() });
  assert.equal(await say(bash(two.dir, "cat src/legacy-sync.mjs"), two.dir), null);
  putSetting(handle, `recall_mode:${two.key}`, "on", { now: new Date() });
  assert.match(await say(bash(two.dir, "cat src/legacy-sync.mjs"), two.dir), /cron job/, "a silent call used nothing up");
  assert.ok(key);
});

test("a replaced note gives its place to its replacement, but never to one about another file", async () => {
  const old = async (id) => (await db()).run("UPDATE learnings SET created_at = '2026-01-02 10:00:00', accepted_at = NULL WHERE id = ?", [id]);
  const read = (p, f, session_id) => say(call(p.dir, "Read", { file_path: path.join(p.dir, f) }, { session_id }), p.dir);
  const same = await project(["src/one.mjs and src/two.mjs listen on port 3000 for the shop.", "src/one.mjs listens on port 4000 for the shop now."]);
  await old(same.ids[0]);
  const one = await read(same, "src/one.mjs", "r1");
  assert.ok(one.includes("port 4000") && !one.includes("port 3000"), one);
  const two = await read(same, "src/two.mjs", "r1b");
  assert.ok(two.includes("port 3000") && two.includes("port 4000"), `both, for the file only the old one names: ${two}`);
  assert.ok((await read(same, "src/one.mjs", "r3")).includes("port 4000"));
  const later = await read(same, "src/two.mjs", "r3");
  assert.ok(later.includes("port 3000") && later.includes("port 4000"), `the newer one again, so the old one never stands alone: ${later}`);
  assert.equal(await read(same, "src/two.mjs", "r3"), null);
  const other = await project(["src/orders.mjs is started by a cron job on the server, do not delete it; see src/mail.mjs.", "src/mail.mjs is started by a queue on the new server now, not by a cron job."]);
  await old(other.ids[0]);
  assert.match(await read(other, "src/orders.mjs", "r2"), /notes about src\/orders\.mjs\n[^]*do not delete it/);
});

test("a note with the file's full path counts; a subagent's note is not taken from the session's prompt recall; withheld notes take no place", async () => {
  const p = await project();
  const full = await insertLearning({ projectSlug: projectSlug(p.dir), projectPath: p.dir, category: "correction", text: `${path.join(p.dir, "src", "full.mjs")} must stay as it is.`, provenance: "user-prompt" });
  await refreshFileNames({ cwd: p.dir, keys: p.keys });
  assert.match(await say(bash(p.dir, "rm src/full.mjs", { agent_id: "a9" }), p.dir), /must stay as it is/);
  const { injectedThisSession } = await import("../src/query-retrieve.mjs");
  assert.ok(!injectedThisSession(await db(), `s-${n}`).has(full), "only the subagent has it");
  assert.match(await say(bash(p.dir, "rm src/full.mjs"), p.dir), /must stay as it is/);
  assert.ok(injectedThisSession(await db(), `s-${n}`).has(full));
  assert.deepEqual((await searchLearningsByFile("src/full.mjs", { projectKeys: p.keys, dir: p.dir, includePending: true })).map((r) => r.id), [full]);
  const q = await project(["src/keep.mjs is the only copy.", ...["a", "b", "c"].map((x) => `src/keep.mjs needs the key ghp_${x.repeat(36)}`)]);
  assert.match((await say(bash(q.dir, "rm src/keep.mjs"), q.dir)) ?? "nothing", /the only copy/);
});

test("a project folder with a space in its name", async () => {
  const dir = path.join(home, "my work", `shop ${++n}`);
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  const key = packProjectKey(dir, { create: true });
  await insertLearning({ projectSlug: projectSlug(dir), projectPath: dir, category: "correction", text: `${path.join(dir, "src", "a.mjs")} must stay until March.`, provenance: "user-prompt" });
  await refreshFileNames({ cwd: dir, keys: await hookProjectKeys(dir) });
  assert.deepEqual(readFileNames({ root: adRoot(), key }), ["src/a.mjs"]);
  assert.match(await say(bash(dir, `rm "${path.join(dir, "src", "a.mjs").replaceAll("\\", "/")}"`), dir), /until March/);
});

test("the plugin's session start after a compaction lets the notes come again", async () => {
  const { dir } = await project();
  const cmd = bash(dir, "cat src/legacy-sync.mjs");
  assert.ok(await say(cmd, dir));
  await new Promise((r) => setTimeout(r, 20));
  await dispatchHook("session.start", { session_id: cmd.session_id, cwd: dir, hook_event_name: "SessionStart", source: "resume" }, { host: "claude-code", plugin: true });
  assert.equal(await say(cmd, dir), null, "a resumed session still has them");
  await dispatchHook("session.start", { session_id: cmd.session_id, cwd: dir, hook_event_name: "SessionStart", source: "compact" }, { host: "claude-code", plugin: true });
  assert.match(await say(cmd, dir), /cron job/);
});

test("the title names only files whose note is shown; a long note in another script fits", async () => {
  const { dir, ids } = await project(["src/one.mjs is made by hand.", "src/two.mjs is odd.", `src/hindi.mjs ${"\u092f\u0939 \u092b\u093c\u093e\u0907\u0932 ".repeat(12)}`]);
  (await db()).run("UPDATE learnings SET quarantine_reason = 'x' WHERE id = ?", [ids[1]]);
  assert.match(await say(bash(dir, "cat src/one.mjs src/two.mjs"), dir), /notes about src\/one\.mjs\n/);
  assert.match(await say(bash(dir, "cat src/hindi.mjs"), dir), /\u092b\u093c\u093e\u0907\u0932/);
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

test("a name without an extension is listed", async () => {
  const { key } = await project(["Makefile needs tabs", "Error texts are short"]);
  assert.deepEqual(readFileNames({ root: adRoot(), key }), ["Makefile"]);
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
  // (In quotes: an unquoted Windows path loses its backslashes in Bash and names another folder.)
  const denied = await run(bash(dir, `rm -rf "${path.join(home, ".agent-daemon")}" src/legacy-sync.mjs`, { session_id: "deny" }));
  assert.equal(denied.hookSpecificOutput?.permissionDecision, "deny");
  assert.equal(denied.hookSpecificOutput.additionalContext, undefined);
});

test("memory_files finds a note by the file its words name, before one that was only tagged with it", async () => {
  const { dir, ids, keys } = await project(["Order numbers start at 100000.", KEEP, "The test/legacy-sync.mjs fixture is made by hand."]);
  const add = (text, tags, confidence) => insertLearning({ projectSlug: projectSlug(dir), projectPath: dir, category: "gotcha", text, tags, confidence });
  const tagged = await add("The old server has no swap.", ["src/legacy-sync.mjs"], 0.9);
  const top = await add("package.json pins the engine on purpose.", undefined, 0.5);
  const deep = await add("web/index.html is written by the build.", undefined, 0.5);
  const byTag = await add("The start page loads slowly.", ["web/index.ts"], 0.5);
  const found = async (file, o = {}) => (await searchLearningsByFile(file, { projectKeys: keys, dir, includePending: true, ...o })).map((r) => r.id);
  assert.deepEqual(await found("src/legacy-sync.mjs"), [ids[1], tagged]);
  assert.deepEqual(await found(path.join(dir, "src/legacy-sync.mjs")), [ids[1], tagged], "a full path, as Claude Code gives it");
  assert.deepEqual(await found("src/legacy-sync.mjs", { limit: 1 }), [ids[1]]);
  assert.deepEqual(await found("src/nothing.mjs"), []);
  assert.deepEqual([await found("package.json"), await found(path.join(dir, "package.json")), await found("web/package.json")], [[top], [top], []]);
  assert.deepEqual(await found("index.html"), [deep], "a common name, asked by itself");
  assert.deepEqual(await found(path.join(dir, "web/index.ts")), [byTag], "a tag, asked with the full path");
  assert.ok((await found("legacy-sync.mjs", { limit: 9 })).includes(ids[1]), "asked by its name alone");
});
