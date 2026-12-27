// What the two builds ship for the catalog: the command and its imports, the data, the two skills with
// the release stamped in, and that a few of the repo's own items are found through that route.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { build } from "../scripts/build-memory-package.mjs";
import { build as buildPlugin, NAME, writePackSkills } from "../scripts/build-host-packages.mjs";
import { packageVersion } from "../src/catalog/build/build.mjs";
import { catalogMain } from "../src/catalog/runtime/cli.mjs";
import { loadIndex } from "../src/catalog/runtime/index.mjs";
import { catalogDirs } from "../src/catalog/runtime/serve.mjs";
import { callCatalogTool } from "../src/mcp/catalog-tools.mjs";
import { PRODUCT } from "../src/product.mjs";
import { packSkills, VERSION_STAMP } from "../src/packs/skills.mjs";
import { parseFrontmatter } from "../src/skill-copy/skill-lint.mjs";
import { CATALOG_DIR, REPO_ROOT, tempDir } from "../testkit/catalog-tree.mjs";
import { acceptedCopy } from "../testkit/catalog-serve.mjs";

const VERSION = packageVersion();
const files = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));

test("both builds ship the pack skills with the release stamped in and no channel name", (t) => {
  const out = tempDir(t);
  build({ out });
  const plugin = tempDir(t);
  writePackSkills(plugin);
  let stamped = 0;
  for (const file of [...files(path.join(out, "dist", "pack-skills")), ...files(path.join(plugin, "skills"))]) {
    const text = fs.readFileSync(file, "utf8");
    assert.ok(!text.includes(VERSION_STAMP), file);
    assert.doesNotMatch(text, /agent-daemon-memory@(beta|latest|next)\b/, file);
    if (/catalog-(guide|find|install)[\\/]SKILL\.md$/.test(file)) {
      stamped++;
      assert.ok(text.includes(`npx -y agent-daemon-memory@${VERSION} catalog `), file);
      // A plugin-only user has no engine path to type: skill text never names one.
      assert.doesNotMatch(text, /CLAUDE_PLUGIN_ROOT|server\/catalog\.mjs|bin\/catalog\.mjs/, file);
    }
  }
  assert.equal(stamped, 6);
});

test("the router fits its listing and the typed skills say so", () => {
  const [guide, find] = ["catalog-guide", "catalog-find"].map((name) => {
    const skill = packSkills().find((s) => s.name === name);
    const text = fs.readFileSync(path.join(REPO_ROOT, skill.dir, "SKILL.md"), "utf8");
    return { skill, text, front: parseFrontmatter(text).fields };
  });
  assert.equal(guide.skill.router, true);
  assert.ok((guide.front.name + guide.front.description + guide.front.when_to_use).length <= 450);
  assert.equal(find.skill.router, false);
  assert.equal(String(find.front["disable-model-invocation"]), "true");
  for (const { text } of [guide, find]) {
    assert.ok(text.split("\n").length <= 70);
    assert.equal(find.front["allowed-tools"], undefined);
  }
  const install = packSkills().find((s) => s.name === "catalog-install");
  const typed = parseFrontmatter(fs.readFileSync(path.join(REPO_ROOT, install.dir, "SKILL.md"), "utf8")).fields;
  assert.equal(install.router, false);
  assert.equal(String(typed["disable-model-invocation"]), "true");
  assert.equal(typed["allowed-tools"], undefined);
});

test("the package's command answers from the built package, and imports nothing from the build code", (t) => {
  const out = tempDir(t);
  build({ out });
  const dist = path.join(out, "dist");
  assert.ok(fs.existsSync(path.join(dist, "bin", "catalog.mjs")));
  assert.ok(fs.existsSync(path.join(dist, "catalog", "catalog.json")));
  assert.ok(!fs.existsSync(path.join(dist, "src", "catalog", "build")), "the runtime never imports the build side");
  const home = tempDir(t);
  const run = (args) => execFileSync(process.execPath, args, { cwd: home, env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home }, encoding: "utf8" });
  // The shipped data answers as it is; with nothing reviewed it offers nothing.
  assert.ok(run([path.join(dist, "bin", "catalog.mjs"), "browse"]).trim());
  fs.rmSync(path.join(dist, "catalog"), { recursive: true, force: true });
  acceptedCopy(t, { ids: [], version: VERSION, out: path.join(dist, "catalog") });
  assert.match(run([path.join(dist, "bin", "catalog.mjs"), "find", "edit", "files", "by", "script"]), /no confident match/);
  assert.match(run([path.join(dist, "cli.mjs"), "catalog", "browse"]), /No item is ready to show yet\./);
});

test("the plugin's server/catalog.mjs answers from the plugin's own data", (t) => {
  const out = tempDir(t);
  const { built } = buildPlugin({ out, targets: ["claude-code"] });
  const plugin = path.join(built["claude-code"], "plugins", NAME);
  assert.ok(!fs.existsSync(path.join(plugin, "server", "src", "catalog", "build")));
  // Accepted items in place of the shipped data, so the route has something to find.
  fs.rmSync(path.join(plugin, "catalog"), { recursive: true, force: true });
  acceptedCopy(t, { ids: ["safe-scripted-edits", "git-etiquette"], version: VERSION, out: path.join(plugin, "catalog") });
  const home = tempDir(t);
  // Run from elsewhere, with no CLAUDE_PLUGIN_ROOT: the command finds the data beside server/.
  const got = execFileSync(process.execPath, [path.join(plugin, "server", "catalog.mjs"), "find", "bulk", "replace", "across", "files", "with", "a", "script"], { cwd: home, env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home }, encoding: "utf8" });
  assert.match(got, /\n1 safe-scripted-edits \| /);
});

// Every host tree that carries the server lists the catalog's tools, so each one needs the data.
test("the other hosts' plugin trees answer from their own data too", (t) => {
  const out = tempDir(t);
  buildPlugin({ out, targets: ["agent-plugin", "cursor", "gemini"] });
  const home = tempDir(t);
  for (const tree of [["agent-plugin", NAME], ["cursor", NAME], ["gemini"]]) {
    const server = path.join(out, ...tree, "server");
    const browse = () => execFileSync(process.execPath, [path.join(server, "catalog.mjs"), "browse"], { cwd: home, env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home }, encoding: "utf8" });
    assert.ok(browse().trim(), tree[0]);
    fs.rmSync(path.join(server, "catalog"), { recursive: true, force: true });
    acceptedCopy(t, { ids: [], version: VERSION, out: path.join(server, "catalog") });
    assert.match(browse(), /No item is ready to show yet\./, tree[0]);
  }
});

test("a few of the repo's own items, once reviewed, are found by the command and the search tool, and read", async (t) => {
  const data = acceptedCopy(t, { ids: ["safe-scripted-edits", "git-etiquette", "final-review", "docs-update", "tidy"], version: VERSION });
  const home = tempDir(t);
  const run = async (argv) => {
    const out = [];
    const code = await catalogMain(argv, { out: (l) => out.push(l), err: (l) => out.push(l), env: { HOME: home, AD_ROOT: home }, cwd: home, dirs: [data] });
    return { code, text: out.join("\n") };
  };
  for (const [query, id] of [
    ["bulk replace across files with a script", "safe-scripted-edits"],
    ["commit message and branch conventions before a push", "git-etiquette"],
    ["final review before commit or merge", "final-review"],
    ["a setting changed and the written reference still says the old thing", "docs-update"],
    ["clear leftover worktrees branches and caches", "tidy"],
  ]) {
    const found = await run(["find", ...query.split(" ")]);
    assert.match(found.text, new RegExp(`\\n1 ${id} \\| `), `${query}\n${found.text}`);
    const tool = await callCatalogTool("catalog_search", { query }, { env: { HOME: home, AD_ROOT: home }, dirs: [data], version: VERSION });
    assert.match(tool, new RegExp(`\\n1 ${id} \\| `), `${query}\n${tool}`);
    // A host with no search tool greps the router's files: the item's row is in its category's.
    const category = fs.readdirSync(path.join(CATALOG_DIR, "items")).find((c) => fs.existsSync(path.join(CATALOG_DIR, "items", c, id)));
    const index = fs.readFileSync(path.join(REPO_ROOT, "skills", "catalog", "catalog-guide", "references", `idx-${category}.md`), "utf8");
    assert.equal(index.split("\n").filter((line) => line.startsWith(`| ${id} |`)).length, 1, `${id} in idx-${category}.md`);
    const shown = await run(["show", id, "--part", "body"]);
    assert.equal(shown.code, 0, shown.text);
    assert.match(shown.text, new RegExp(`^catalog item ${id} v\\d+ sha [0-9a-f]{12} `));
  }
});

// A project can set a variable in an agent's shell, and the data's hashes come from the data itself.
test("the data beside the running code is tried first; the plugin variable must name this plugin by a full path", (t) => {
  const plugin = tempDir(t);
  const own = catalogDirs({});
  const named = (root) => catalogDirs({ CLAUDE_PLUGIN_ROOT: root });
  const manifest = (name) => {
    fs.mkdirSync(path.join(plugin, ".claude-plugin"), { recursive: true });
    fs.writeFileSync(path.join(plugin, ".claude-plugin", "plugin.json"), JSON.stringify({ name }));
  };
  assert.deepEqual(named(plugin), own, "no plugin there");
  manifest("some-other-plugin");
  assert.deepEqual(named(plugin), own, "another plugin");
  manifest(PRODUCT.plugin);
  // On Windows the temp folder can be on another drive, and no relative path leads there.
  const relative = path.relative(process.cwd(), plugin);
  if (!path.isAbsolute(relative)) assert.deepEqual(named(relative), own, "a relative path");
  assert.deepEqual(named(plugin), [...own, path.join(plugin, "catalog")]);
});

// Git for Windows often runs with core.autocrlf=true: a tree that reaches a machine through git must still load there.
test("a checkout that writes CRLF leaves the catalog of every git-delivered tree loadable", (t) => {
  const { built } = buildPlugin({ out: tempDir(t), targets: ["claude-code", "product-repo", "gemini"] });
  const home = tempDir(t);
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: "1" };
  const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd, env, stdio: "pipe" });
  const loadsFromClone = (repo, data) => {
    git(repo, "init", "-q");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "tree");
    const clone = path.join(tempDir(t), "clone");
    git(repo, "-c", "core.autocrlf=true", "clone", "-q", "-c", "core.autocrlf=true", repo, clone);
    assert.ok(loadIndex(path.join(clone, data), { version: VERSION }).rows.length);
  };
  // The marketplace: the release copies .claude-plugin/ and plugins/ into this repository, under its own .gitattributes.
  const main = tempDir(t);
  for (const name of [".claude-plugin", "plugins"]) fs.cpSync(path.join(built["claude-code"], name), path.join(main, name), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, ".gitattributes"), path.join(main, ".gitattributes"));
  loadsFromClone(main, path.join("plugins", NAME, "catalog"));
  // A repository that gets a whole tree has only what the tree brings.
  loadsFromClone(built["claude-code"], path.join("plugins", NAME, "catalog"));
  loadsFromClone(built["product-repo"], path.join("plugins", NAME, "catalog"));
  loadsFromClone(built.gemini, path.join("server", "catalog"));
});
