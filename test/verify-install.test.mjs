// Verification pack, install polish (plan P8, D12): the pack's six skills as the second
// host gets them (rendered for the launcher, copied with a marker and a sha per folder,
// upgraded only when unmodified, removed only when marked), the dist's pack data, doctor's
// verify rows (each state, nothing read outside the install's own folders) and the state
// formats a plugin update can leave behind. Temp homes only; no test stand-ins (the
// whole-setup flow, which needs them, is in verify-install-flow.test.mjs).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeSealedSettings } from "../testkit/sealed-settings.mjs";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { makeContext } = await import("../src/memory-install/install.mjs");
const K = await import("../src/memory-install/codex-skills.mjs");
const V = await import("../src/memory-install/verify-pack.mjs");
const D = await import("../src/memory-install/doctor-verify.mjs");
const L = await import("../src/memory-install/ledger2.mjs");
const dists = await import("../src/memory/launch/dists.mjs");
const ST = await import("../src/verify/state.mjs");
const { verifyStatus } = await import("../src/verify/status.mjs");
const { writeEvidence } = await import("../src/verify/evidence.mjs");
const { writeVerifyPack } = await import("../scripts/build-memory-package.mjs");
const HP = await import("../scripts/build-host-packages.mjs");
const { PRODUCT } = await import("../src/product.mjs");

const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const tmp = (p) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};

const PACK = ["verify-change", "verify-tests", "verify-quality", "verify-security", "verify-ui", "verify-ship"];
const REPO_PACK = path.join(REPO, "skills", "verify");
const COMMAND_NAMES = ["remember", "recall", "report", "forget", "restore", "mode", "wrap-up", "verify-run", "verify-report", "verify-plan", "verify-trust", "packs", "handoff", "plan", "map"].map((c) => `${PRODUCT.package}-${c}`);

// A small stand-in for the package's verify-pack folder: revision `rev` changes every file.
function fakePackage(rev, { version = "1.0.0" } = {}) {
  const pkg = tmp("ad-vp-pkg-");
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: PRODUCT.package, version, type: "module" }));
  for (const s of PACK) {
    const dir = path.join(pkg, "verify-pack", s);
    fs.mkdirSync(path.join(dir, "references"), { recursive: true });
    fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${s}\ndescription: "Does ${s} things. More."\n---\n# ${s} rev ${rev}\n\nRun: node "\${CLAUDE_PLUGIN_ROOT}/server/verify.mjs" plan\n`);
    fs.writeFileSync(path.join(dir, "references", "ref.md"), `ref of ${s} rev ${rev}\n`);
  }
  return pkg;
}

function home() {
  const h = tmp("ad-vp-home-");
  const codex = path.join(h, ".codex");
  fs.mkdirSync(codex, { recursive: true });
  const adRoot = path.join(h, "ad");
  const env = { HOME: h, USERPROFILE: h, CODEX_HOME: codex, CLAUDE_CONFIG_DIR: path.join(h, ".claude"), AD_ROOT: adRoot, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  const lines = [];
  const ctxFor = (packageRoot) => makeContext({ env, home: h, root: adRoot, viaLauncher: true, platform: "linux", resolve: () => null, out: (l) => lines.push(String(l)), ask: async () => "", packageRoot, lockWaitMs: 50 });
  return { h, env, adRoot, lines, text: () => lines.join("\n"), ctxFor, skills: path.join(codex, "skills"), dir: (n) => path.join(codex, "skills", n) };
}
const ledgerItems = (t, kind = "skill-dir") => L.readLedger2(t.adRoot).items.filter((i) => i.kind === kind);
const snap = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]));

/* ---------------------------------------------------------------- the rendering */

test("the pack renders for the launcher: no plugin path left, references kept, implicit invocation on for the router only", () => {
  const launcher = "/h/ad/memory/launch/run.mjs";
  assert.equal(V.packSource(REPO), REPO_PACK, "a clone reads skills/verify");
  assert.deepEqual([...V.VERIFY_PACK_SKILLS], PACK);
  assert.deepEqual([...HP.VERIFY_PACK_SKILLS], PACK, "the plugin build ships the same six");
  for (const s of PACK) {
    const files = V.renderPackSkill(s, { src: REPO_PACK, launcher });
    const skill = files.find((f) => f.path === "SKILL.md").text;
    assert.ok(skill.startsWith("---"), `${s}: the frontmatter stays first`);
    assert.ok(skill.includes(`node "${launcher}" verify`), `${s}: the engine is the launcher's verify verb`);
    assert.doesNotMatch(skill.replace(/^> On this host.*$/m, ""), /CLAUDE_PLUGIN_ROOT|verify\.mjs|<engine>/, s);
    const refs = fs.existsSync(path.join(REPO_PACK, s, "references")) ? fs.readdirSync(path.join(REPO_PACK, s, "references")).filter((n) => n.endsWith(".md")).sort() : [];
    assert.deepEqual(files.filter((f) => f.path.startsWith("references/")).map((f) => f.path.slice(11)), refs, `${s}: every reference`);
    for (const f of files.filter((x) => x.path.startsWith("references/"))) assert.doesNotMatch(f.text, /CLAUDE_PLUGIN_ROOT|verify\.mjs/, `${s}/${f.path}`);
    const yaml = files.find((f) => f.path === "agents/openai.yaml").text;
    assert.match(yaml, new RegExp(`^policy:\\n {2}allow_implicit_invocation: ${s === V.ROUTER}$`, "m"), `${s}: only the router (verify-change) is model-invocable; the technique skills are read through it`);
    assert.match(yaml, /^ {2}display_name: ".*: .*"$/m);
  }
});

test("a pack text with an engine path that has no rewrite is an error, not a skill that runs a missing file", () => {
  const pkg = fakePackage(1);
  fs.writeFileSync(path.join(pkg, "verify-pack", "verify-change", "SKILL.md"), "---\nname: verify-change\ndescription: x\n---\nrun the engine from verify.mjs somewhere\n");
  assert.throws(() => V.renderPackSkill("verify-change", { src: path.join(pkg, "verify-pack"), launcher: "/l/run.mjs" }), /verify\.mjs" has no rewrite/);
  fs.writeFileSync(path.join(pkg, "verify-pack", "verify-change", "SKILL.md"), "---\nname: verify-change\ndescription: x\n---\nuse ${CLAUDE_PLUGIN_ROOT}/server/other.mjs\n");
  assert.throws(() => V.renderPackSkill("verify-change", { src: path.join(pkg, "verify-pack"), launcher: "/l/run.mjs" }), /CLAUDE_PLUGIN_ROOT/);
  assert.throws(() => V.renderPackSkill("nope", { src: REPO_PACK, launcher: "/l" }), /unknown pack skill/);
  assert.equal(V.packSource(tmp("ad-vp-empty-")), null, "no pack source: no pack skills, no error");
});

test("the npm dist carries the pack as data, rendered the same as from a clone", () => {
  const dist = tmp("ad-vp-dist-");
  const written = writeVerifyPack(dist);
  assert.ok(written.includes("verify-pack/verify-change/SKILL.md") && written.includes("verify-pack/verify-ship/SKILL.md"));
  assert.ok(written.every((f) => /^verify-pack\/(verify(-[a-z]+)?)\/(SKILL\.md|references\/[\w.-]+\.md)$/.test(f)), "only the six folders, only SKILL.md and references/*.md");
  assert.equal(V.packSource(dist), path.join(dist, "verify-pack"), "in the npm package the dist folder is the package root");
  for (const s of PACK) assert.deepEqual(V.renderPackSkill(s, { src: path.join(dist, "verify-pack"), launcher: "/l/run.mjs" }), V.renderPackSkill(s, { src: REPO_PACK, launcher: "/l/run.mjs" }), s);
});

test("the Claude Code plugin tree ships all six pack skills, their references and the verifier agent", () => {
  const out = path.join(tmp("ad-vp-plugin-"), "out");
  const { built } = HP.build({ out, targets: ["claude-code"] });
  const plugin = path.join(built["claude-code"], "plugins", HP.NAME);
  for (const s of PACK) {
    assert.ok(fs.existsSync(path.join(plugin, "skills", s, "SKILL.md")), s);
    const src = path.join(REPO_PACK, s, "references");
    if (fs.existsSync(src)) for (const n of fs.readdirSync(src).filter((x) => x.endsWith(".md"))) assert.ok(fs.existsSync(path.join(plugin, "skills", s, "references", n)), `${s}/${n}`);
  }
  assert.ok(fs.existsSync(path.join(plugin, "agents", "verifier.md")));
  assert.ok(fs.existsSync(path.join(plugin, "server", "verify.mjs")), "the engine the skills name");
  assert.match(fs.readFileSync(path.join(plugin, "skills", "verify-change", "SKILL.md"), "utf8"), /\$\{CLAUDE_PLUGIN_ROOT\}\/server\/verify\.mjs/, "the plugin keeps its own engine path");
});

/* ---------------------------------------------------------------- install, upgrade, uninstall */

test("install, upgrade and uninstall of the pack folders: only ad's unmodified folders are replaced, only marked ones removed", async () => {
  const t = home();
  const v1 = fakePackage(1, { version: "1.0.0" });
  // Before setup: a folder of a pack name that isn't ad's, and a skill of the user's own.
  fs.mkdirSync(t.dir("verify-quality"), { recursive: true });
  fs.writeFileSync(path.join(t.dir("verify-quality"), "SKILL.md"), "---\nname: verify-quality\ndescription: mine\n---\nmine\n");
  fs.mkdirSync(t.dir("my-own-skill"), { recursive: true });
  fs.writeFileSync(path.join(t.dir("my-own-skill"), "SKILL.md"), "mine too\n");
  const mine = snap(t.dir("verify-quality"));

  const ctx1 = t.ctxFor(v1);
  const r1 = await K.setupCodexSkills(ctx1);
  assert.deepEqual({ code: r1.code, changed: r1.changed }, { code: 0, changed: true }, t.text());
  assert.match(t.text(), /the skill \$verify-quality: .* is a skill of that name that isn't ad's; left as it is/);
  assert.deepEqual(snap(t.dir("verify-quality")), mine, "the foreign folder is untouched");
  const ours = PACK.filter((s) => s !== "verify-quality");
  for (const s of ours) {
    const files = snap(t.dir(s));
    assert.deepEqual(Object.keys(files).sort(), [".ad-skill.json", path.join("agents", "openai.yaml"), path.join("references", "ref.md"), "SKILL.md"].sort(), s);
    const marker = JSON.parse(files[".ad-skill.json"]);
    assert.deepEqual([marker.name, marker.version, marker.sha256], [s, "1.0.0", K.liveSkill(t.dir(s), s).sha256], `${s}: marker with name, version and the folder's sha`);
    assert.match(files["SKILL.md"], /rev 1/);
    assert.match(files["SKILL.md"], new RegExp(`node "${path.join(t.adRoot, "memory", "launch", "run.mjs").replace(/\\/g, "/").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}" verify plan`));
    assert.match(files[path.join("agents", "openai.yaml")], new RegExp(`allow_implicit_invocation: ${s === V.ROUTER}`));
  }
  for (const n of COMMAND_NAMES) assert.match(fs.readFileSync(path.join(t.dir(n), "agents", "openai.yaml"), "utf8"), /allow_implicit_invocation: false/, `${n}: the typed commands stay explicit`);
  assert.deepEqual(ledgerItems(t).map((i) => i.locator.name).sort(), [...COMMAND_NAMES, ...ours].sort(), "every folder ad wrote is ledgered, the foreign one is not");

  // Same package again: nothing changes.
  t.lines.length = 0;
  const before = Object.fromEntries(ours.map((s) => [s, snap(t.dir(s))]));
  assert.equal((await K.setupCodexSkills(ctx1)).changed, false);
  for (const s of ours) assert.deepEqual(snap(t.dir(s)), before[s], s);

  // The user edits one of ad's folders; a newer package (revision 2) arrives.
  fs.appendFileSync(path.join(t.dir("verify-ui"), "SKILL.md"), "\nmy own note\n");
  const edited = snap(t.dir("verify-ui"));
  t.lines.length = 0;
  const ctx2 = t.ctxFor(fakePackage(2, { version: "1.1.0" }));
  const r2 = await K.setupCodexSkills(ctx2);
  assert.deepEqual({ code: r2.code, changed: r2.changed }, { code: 0, changed: true }, t.text());
  for (const s of ours.filter((x) => x !== "verify-ui")) {
    assert.match(fs.readFileSync(path.join(t.dir(s), "SKILL.md"), "utf8"), /rev 2/, `${s}: an unmodified folder is replaced`);
    assert.equal(JSON.parse(fs.readFileSync(path.join(t.dir(s), ".ad-skill.json"), "utf8")).version, "1.1.0", s);
  }
  assert.deepEqual(snap(t.dir("verify-ui")), edited, "the modified folder is kept as the user left it");
  assert.match(t.text(), /the skill \$verify-ui: .* is you changed it, so it was left as it is/);
  assert.deepEqual(snap(t.dir("verify-quality")), mine);

  // Uninstall: the unmodified marked folders go; the edited one, the foreign one and the user's own stay.
  const results = K.removeCodexSkills(ctx2, ledgerItems(t));
  const by = (a) => results.filter((r) => r.action === a).map((r) => r.item.locator.name).sort();
  assert.deepEqual(by("kept"), ["verify-ui"]);
  assert.match(results.find((r) => r.action === "kept").why, /you changed it/);
  assert.deepEqual(by("removed"), [...COMMAND_NAMES, ...ours.filter((s) => s !== "verify-ui")].sort());
  for (const s of ours.filter((x) => x !== "verify-ui")) assert.ok(!fs.existsSync(t.dir(s)), `${s} removed`);
  assert.deepEqual(snap(t.dir("verify-ui")), edited, "kept");
  assert.deepEqual(snap(t.dir("verify-quality")), mine, "the folder that wasn't ad's is never removed");
  assert.equal(fs.readFileSync(path.join(t.dir("my-own-skill"), "SKILL.md"), "utf8"), "mine too\n", "nothing else in the skills folder is touched");
});

test("uninstall removes only folders that carry ad's marker: a record naming an unmarked folder, or one outside the skills folder, deletes nothing", async () => {
  const t = home();
  const ctx = t.ctxFor(fakePackage(1));
  await K.setupCodexSkills(ctx);
  // A user's folder that took the place of ad's after setup (no marker), with the ledger still naming it.
  fs.rmSync(t.dir("verify-tests"), { recursive: true, force: true });
  fs.mkdirSync(path.join(t.dir("verify-tests"), "references"), { recursive: true });
  fs.writeFileSync(path.join(t.dir("verify-tests"), "SKILL.md"), "the user's own verify-tests\n");
  // A folder outside the skills folder, with a marker and a forged record.
  const elsewhere = path.join(t.h, "projects", "verify-ui");
  fs.mkdirSync(elsewhere, { recursive: true });
  fs.writeFileSync(path.join(elsewhere, "SKILL.md"), "not a skill folder\n");
  fs.writeFileSync(path.join(elsewhere, K.SKILL_MARKER), JSON.stringify({ name: "verify-ui", sha256: K.liveSkill(elsewhere, "verify-ui").sha256 }));
  const opened = L.openLedger2ForWrite(t.adRoot);
  L.upsertItem(opened.ledger, { host: "codex", kind: "skill-dir", file: elsewhere, locator: { name: "verify-ui" }, value: { sha256: K.liveSkill(elsewhere, "verify-ui").sha256 } });
  await L.writeLedger2(t.adRoot, opened.ledger);
  // Identical files without ad's marker (a copy the user made): the sha alone would match, only the marker tells it is not ad's.
  fs.rmSync(path.join(t.dir("verify-security"), K.SKILL_MARKER));
  const unmarked = snap(t.dir("verify-tests"));
  const copy = snap(t.dir("verify-security"));
  const results = K.removeCodexSkills(ctx, ledgerItems(t));
  assert.deepEqual(snap(t.dir("verify-tests")), unmarked, "an unmarked folder is not deleted");
  assert.deepEqual(snap(t.dir("verify-security")), copy, "an unmarked folder with ad's exact files is not deleted either");
  assert.ok(fs.existsSync(path.join(elsewhere, "SKILL.md")), "a folder outside the skills folder is not deleted");
  const kept = results.filter((r) => r.action === "kept").map((r) => `${path.basename(path.dirname(r.item.file)) === "projects" ? "elsewhere" : r.item.locator.name}: ${r.why}`).sort();
  assert.equal(kept.length, 3, kept.join("\n"));
  assert.match(kept.join("\n"), /verify-security: it isn't ad's/);
  assert.match(kept.join("\n"), /verify-tests: it isn't ad's/);
  assert.match(kept.join("\n"), /elsewhere: it isn't in a host's skills folder/);
  for (const s of PACK.filter((x) => x !== "verify-tests" && x !== "verify-ui" && x !== "verify-security")) assert.ok(!fs.existsSync(t.dir(s)), `${s}: marked and unmodified, removed`);
});

test("a pack skill folder is named in the duplicate check, so a copy in the other skills folder is flagged", async () => {
  const t = home();
  const ctx = t.ctxFor(fakePackage(1));
  await K.setupCodexSkills(ctx);
  assert.deepEqual(K.duplicateCodexSkills(ctx), []);
  fs.cpSync(t.dir("verify-ship"), path.join(t.h, ".agents", "skills", "verify-ship"), { recursive: true });
  assert.deepEqual(K.duplicateCodexSkills(ctx), ["verify-ship"]);
});

test("a dry run names the pack skills it would add and writes nothing; no pack source: no pack skills", async () => {
  const t = home();
  const ctx = t.ctxFor(fakePackage(1));
  assert.deepEqual(await K.setupCodexSkills(ctx, { dryRun: true }), { code: 0, changed: false });
  assert.match(t.text(), /would add the skill \$verify-ui in /);
  assert.ok(!fs.existsSync(t.skills));
  assert.deepEqual(K.pendingCodexSkills(ctx).filter((p) => PACK.includes(path.basename(p.file))).map((p) => p.skill).sort(), PACK.map((s) => `$${s}`).sort());
  const bare = tmp("ad-vp-nopack-");
  fs.writeFileSync(path.join(bare, "package.json"), JSON.stringify({ name: PRODUCT.package, version: "1.0.0" }));
  const none = K.planCodexSkills(t.ctxFor(bare));
  assert.equal(none.filter((p) => p.pack).length, 0);
  assert.equal(none.length, COMMAND_NAMES.length);
});

/* ---------------------------------------------------------------- doctor */

const rowsOf = (t, ctx = t.ctxFor(undefined)) => D.verifyChecks(ctx);
const find = (rows, code, host) => rows.filter((r) => r.code === code && (host === undefined || r.host === host));

function pluginFixture(t, { skills = PACK, agent = true, engine = true, guard = true, version = "9.9.9" } = {}) {
  const root = path.join(t.h, ".claude", "plugins", "cache", "p");
  fs.mkdirSync(path.join(root, "server"), { recursive: true });
  if (engine) fs.writeFileSync(path.join(root, "server", "verify.mjs"), "// engine\n");
  for (const s of skills) {
    fs.mkdirSync(path.join(root, "skills", s), { recursive: true });
    fs.writeFileSync(path.join(root, "skills", s, "SKILL.md"), `---\nname: ${s}\n---\n`);
  }
  if (agent) {
    fs.mkdirSync(path.join(root, "agents"), { recursive: true });
    fs.writeFileSync(path.join(root, "agents", "verifier.md"), "---\nname: verifier\n---\n");
  }
  fs.mkdirSync(path.join(root, "hooks"), { recursive: true });
  fs.writeFileSync(path.join(root, "hooks", "hooks.json"), JSON.stringify({ hooks: guard ? { PreToolUse: [{ matcher: "^(Write|Edit|MultiEdit|NotebookEdit)$", hooks: [{ type: "command", command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/server/hook.mjs", "tool.before", "--host", "claude-code", "--plugin"] }] }] } : { SessionStart: [] } }));
  fs.mkdirSync(path.join(t.h, ".claude", "plugins"), { recursive: true });
  fs.writeFileSync(path.join(t.h, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ plugins: { [`${PRODUCT.plugin}@market`]: [{ scope: "user", installPath: root, version }] } }));
  return root;
}

async function hookEntry(t, host, event, { live = true } = {}) {
  const file = path.join(t.h, host === "codex" ? ".codex" : ".claude", `hooks-${event}.json`);
  const script = path.join(t.adRoot, "memory", "launch", "run.mjs");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, live ? JSON.stringify({ hooks: { x: [{ hooks: [{ type: "command", command: `node "${script}" hook ${event} --host ${host}` }] }] } }) : "{}\n");
  const opened = L.openLedger2ForWrite(t.adRoot);
  L.upsertItem(opened.ledger, { host, kind: "hook", file, locator: { hostEvent: "PreToolUse", event, script }, value: { type: "command", command: `node "${script}" hook ${event}` } });
  await L.writeLedger2(t.adRoot, opened.ledger);
}

test("doctor: nothing installed, no verify rows", () => {
  const t = home();
  const rows = rowsOf(t);
  assert.deepEqual(rows.filter((r) => r.code !== "verify.settings"), []);
  const s = find(rows, "verify.settings");
  assert.equal(s.length, 1);
  assert.deepEqual([s[0].ok, s[0].note.startsWith("guard on, recorder off")], [true, true]);
});

test("doctor, plugin route: engine, six skills with the agent, and the guard entry, each in both states", () => {
  const t = home();
  pluginFixture(t, { version: "9.9.9" });
  let rows = rowsOf(t);
  assert.deepEqual(find(rows, "verify.engine", "claude-code").map((r) => r.ok), [true]);
  const skills = find(rows, "verify.skills", "claude-code")[0];
  assert.equal(skills.ok, true);
  assert.match(skills.note, /^6\/6 pack skills and the verifier agent in the plugin \(9\.9\.9\)/);
  assert.match(skills.note, /the plugin is 9\.9\.9, this package \d/, "a version that differs from the package is named");
  assert.deepEqual(find(rows, "verify.guard", "claude-code").map((r) => r.ok), [true]);

  const t2 = home();
  pluginFixture(t2, { skills: PACK.slice(0, 4), agent: false, engine: false, guard: false });
  rows = rowsOf(t2);
  const bad = (code) => find(rows, code, "claude-code")[0];
  assert.equal(bad("verify.engine").ok, false);
  assert.match(bad("verify.engine").note, /update the plugin from Claude Code's \/plugin menu/);
  assert.equal(bad("verify.skills").ok, false);
  assert.match(bad("verify.skills").note, /^4\/6 pack skills, no verifier agent in the plugin: update the plugin/);
  assert.equal(bad("verify.guard").ok, false);
  assert.match(bad("verify.guard").note, /update the plugin/);
});

test("doctor, launcher route: the engine in the launcher's newest copy, present and missing", () => {
  const t = home();
  const root = t.adRoot;
  fs.mkdirSync(path.dirname(dists.launcherFile(root)), { recursive: true });
  fs.writeFileSync(dists.launcherFile(root), "// launcher\n");
  const copy = path.join(root, "memory", "dist", "1.0.0");
  dists.writeDists(dists.distsFile(root), { dists: [{ route: "npm", version: "1.0.0", hook: path.join(copy, "bin", "hook.mjs"), path: copy }], disabledHosts: [] });
  let r = find(rowsOf(t), "verify.engine")[0];
  assert.equal(r.ok, false);
  assert.match(r.note, /has no verification engine: run npx -y agent-daemon-memory@\S+ setup --host codex again/);
  fs.mkdirSync(path.join(copy, "bin"), { recursive: true });
  fs.mkdirSync(path.join(copy, "src", "verify"), { recursive: true });
  fs.writeFileSync(path.join(copy, "bin", "verify.mjs"), "//\n");
  fs.writeFileSync(path.join(copy, "src", "verify", "cli.mjs"), "//\n");
  r = find(rowsOf(t), "verify.engine")[0];
  assert.deepEqual([r.ok, r.note], [true, `the launcher's verify verb runs ${PRODUCT.package} 1.0.0`]);
  // A copy outside adRoot is never read.
  dists.writeDists(dists.distsFile(root), { dists: [{ route: "npm", version: "2.0.0", hook: "/x/hook.mjs", path: path.join(t.h, "elsewhere") }], disabledHosts: [] });
  assert.deepEqual(find(rowsOf(t), "verify.engine"), []);
});

test("doctor, second host's skill folders: current, changed by the user, not ad's, missing, older version", async () => {
  const t = home();
  const ctx = t.ctxFor(fakePackage(1, { version: "1.0.0" }));
  await K.setupCodexSkills(ctx);
  const row = (c = ctx) => find(D.verifyChecks(c), "verify.skills", "codex")[0];
  assert.deepEqual([row().ok, row().note.startsWith("6/6 pack skills current in ")], [true, true], row().note);
  fs.appendFileSync(path.join(t.dir("verify-ui"), "SKILL.md"), "\nmine\n");
  assert.deepEqual([row().ok, /verify-ui changed by you \(kept as it is\)/.test(row().note)], [true, true], row().note);
  fs.rmSync(t.dir("verify-ship"), { recursive: true, force: true });
  fs.mkdirSync(t.dir("verify-ship"), { recursive: true });
  fs.writeFileSync(path.join(t.dir("verify-ship"), "SKILL.md"), "theirs\n");
  assert.match(row().note, /verify-ship not ad's \(kept as it is\)/);
  fs.rmSync(t.dir("verify-tests"), { recursive: true, force: true });
  assert.deepEqual([row().ok, row().advice], [false, undefined], "a missing folder is a failure");
  assert.match(row().note, /missing: verify-tests: run npx -y agent-daemon-memory@1\.0\.0 setup --host codex$/);
  // A newer package than the folders: stale until setup runs again.
  const t2 = home();
  await K.setupCodexSkills(t2.ctxFor(fakePackage(1, { version: "1.0.0" })));
  const next = t2.ctxFor(fakePackage(1, { version: "1.1.0" }));
  const stale = find(D.verifyChecks(next), "verify.skills", "codex")[0];
  assert.deepEqual([stale.ok, stale.advice], [false, true], "an older version only: advice, not a failure");
  assert.match(stale.note, /0\/6 pack skills current .*6 from an older version \(1\.0\.0\).*: run npx -y agent-daemon-memory@1\.1\.0 setup --host codex$/);
});

test("doctor: the guard's hook entry per host, the settings and the recorder's entry", async () => {
  const t = home();
  const ctx = t.ctxFor(undefined);
  // A host with hooks recorded but no guard entry (an older setup).
  await hookEntry(t, "codex", "prompt.submit");
  let g = find(D.verifyChecks(ctx), "verify.guard", "codex")[0];
  assert.deepEqual([g.ok, /not installed: run npx -y agent-daemon-memory@\S+ setup --host codex$/.test(g.note)], [false, true], g.note);
  await hookEntry(t, "codex", "tool.before", { live: false });
  g = find(D.verifyChecks(ctx), "verify.guard", "codex")[0];
  assert.deepEqual([g.ok, /gone from the host's config/.test(g.note)], [false, true], g.note);
  await hookEntry(t, "codex", "tool.before");
  g = find(D.verifyChecks(ctx), "verify.guard", "codex")[0];
  assert.deepEqual([g.ok, g.note], [true, "the entry setup installed (tool.before) is in the host's config"]);

  // Settings: defaults, the guard off (the user's own choice: advice, never a failure), the recorder on.
  const set = () => find(D.verifyChecks(ctx), "verify.settings")[0];
  assert.match(set().note, /^guard on, recorder off \(change in your own terminal: npx -y agent-daemon-memory@\S+ verify config guard=on\|off recorder=on\|off\)/);
  fs.mkdirSync(path.join(t.adRoot, "verify"), { recursive: true });
  // (The user's loosening is sealed, as `verify config` writes it; an unsigned file can't loosen: see test/security-user-settings.test.mjs.)
  writeSealedSettings(t.adRoot, { guard: "off", recorder: "on" });
  assert.deepEqual([set().ok, set().advice], [false, true]);
  assert.match(set().note, /^the trust guard is off \(verify config\): turn it back on with npx -y agent-daemon-memory@\S+ verify config guard=on$/);
  let rec = find(D.verifyChecks(ctx), "verify.recorder", "codex")[0];
  assert.deepEqual([rec.ok, /recorder is on but its tool\.after entry isn't installed: run /.test(rec.note)], [false, true], rec.note);
  await hookEntry(t, "codex", "tool.after");
  rec = find(D.verifyChecks(ctx), "verify.recorder", "codex")[0];
  assert.deepEqual([rec.ok, rec.note], [true, "the recorder's entry (tool.after) is in the host's config"]);
  // Recorder off: no row for it.
  writeSealedSettings(t.adRoot, { guard: "on", recorder: "off" });
  assert.deepEqual(find(D.verifyChecks(ctx), "verify.recorder"), []);
  // The env can only tighten, as it does for the engine: AD_VERIFY_GUARD=off changes nothing.
  const envCtx = makeContext({ env: { ...t.env, AD_VERIFY_GUARD: "off" }, home: t.h, root: t.adRoot, viaLauncher: true, platform: "linux", resolve: () => null, out: () => {} });
  assert.equal(find(D.verifyChecks(envCtx), "verify.settings")[0].ok, true);
  // A settings file that loosens but isn't sealed (forged, or from before the seal) is ignored, and doctor says so.
  fs.writeFileSync(path.join(t.adRoot, "verify", "settings.json"), JSON.stringify({ guard: "off" }));
  assert.equal(find(D.verifyChecks(ctx), "verify.settings")[0].ok, true);
  assert.match(find(D.verifyChecks(ctx), "verify.settings.unsigned")[0].note, /this install didn't sign it.*ignored/);
});

test("doctor: the state folder's size, and a large one is advice, not a failure", () => {
  const t = home();
  const dir = path.join(t.adRoot, "verify");
  fs.mkdirSync(path.join(dir, "proj-a"), { recursive: true });
  fs.mkdirSync(path.join(dir, "proj-b"), { recursive: true });
  fs.writeFileSync(path.join(dir, "proj-a", "last-summary.md"), "x".repeat(4096));
  let r = find(D.verifyChecks(t.ctxFor(undefined)), "verify.state")[0];
  assert.equal(r.ok, true);
  assert.match(r.note, /: 4 KB, 2 projects \(summaries and evidence; uninstall --purge-data removes it\)$/);
  const fd = fs.openSync(path.join(dir, "proj-b", "big.json"), "w");
  fs.ftruncateSync(fd, D.STATE_WARN_BYTES + 1);
  fs.closeSync(fd);
  r = find(D.verifyChecks(t.ctxFor(undefined)), "verify.state")[0];
  assert.deepEqual([r.ok, r.advice], [false, true]);
  assert.match(r.note, /larger than expected \(evidence is pruned\): delete the folder, or run npx -y agent-daemon-memory@\S+ uninstall --purge-data$/);
});

test("doctor's verify rows read only the install's own folders, never the project being worked on", async () => {
  const t = home();
  pluginFixture(t);
  await K.setupCodexSkills(t.ctxFor(fakePackage(1)));
  await hookEntry(t, "codex", "tool.before");
  fs.mkdirSync(path.join(t.adRoot, "verify", "p"), { recursive: true });
  const ctx = t.ctxFor(undefined);
  const real = (p) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return path.resolve(p);
    }
  };
  const roots = [t.h, real(t.h)];
  const seen = [];
  const names = ["readFileSync", "existsSync", "statSync", "readdirSync", "openSync", "lstatSync", "readlinkSync", "realpathSync"];
  const orig = Object.fromEntries(names.map((n) => [n, fs[n]]));
  for (const n of names) fs[n] = function (p, ...rest) {
    if (typeof p === "string" || p instanceof URL) seen.push(path.resolve(String(p instanceof URL ? fileURLToPath(p) : p)));
    return orig[n].call(this, p, ...rest);
  };
  let rows;
  const cwd0 = process.cwd();
  try {
    process.chdir(REPO);
    rows = D.verifyChecks(ctx);
  } finally {
    process.chdir(cwd0);
    for (const n of names) fs[n] = orig[n];
  }
  assert.ok(rows.length >= 6, "the rows ran");
  const outside = seen.filter((p) => path.isAbsolute(p) && !roots.some((r) => p === r || p.startsWith(r + path.sep)));
  assert.deepEqual(outside, [], "every path read is inside the install's own folders (the temp home)");
});

/* ---------------------------------------------------------------- state formats */

test("state files of another format are ignored, never a crash (a plugin update can leave any)", () => {
  assert.equal(ST.STATE_FORMAT, 1);
  assert.deepEqual(ST.readableState({ a: 1 }), { a: 1 }, "no format: the first one");
  assert.deepEqual(ST.readableState({ format: 1 }), { format: 1 });
  for (const bad of [{ format: 2 }, { format: 99 }, { format: 0 }, { format: "1" }, { format: 1.5 }, { format: null }, [], "x", 5, null, undefined, true]) assert.equal(ST.readableState(bad), null, JSON.stringify(bad));

  const env = { AD_ROOT: tmp("ad-vp-state-") };
  const cwd = tmp("ad-vp-proj-");
  const opts = { env };
  // Run state: written with its format; a newer one, garbage and a wrong shape read as none.
  const st = ST.setRunState(cwd, "s1", { verdict: "pass" }, opts);
  assert.equal(st.format, 1);
  assert.equal(ST.getRunState(cwd, "s1", opts)?.verdict, "pass");
  const file = ST.runStatePath(cwd, "s1", opts);
  const write = (v) => fs.writeFileSync(file, typeof v === "string" ? v : JSON.stringify(v));
  for (const bad of [{ ...st, format: 99 }, "not json{", "[]", "\"str\"", "null", "5"]) {
    write(bad);
    assert.equal(ST.getRunState(cwd, "s1", opts), null, String(typeof bad === "string" ? bad : JSON.stringify(bad)));
  }
  assert.ok(fs.existsSync(file), "a newer plugin's file is left for it, not deleted");
  write({ ...st, format: undefined });
  assert.equal(ST.getRunState(cwd, "s1", opts)?.verdict, "pass", "a file from before the field existed still reads");

  // The bound session.
  const bound = path.join(ST.verifyDir(cwd, opts), "bound-session.json");
  ST.bindSession(cwd, "s2", opts);
  assert.equal(JSON.parse(fs.readFileSync(bound, "utf8")).format, 1);
  fs.writeFileSync(bound, JSON.stringify({ format: 7, sessionId: "s2", cwd: path.resolve(cwd), at: Date.now() }));
  assert.equal(ST.takeBoundSession(cwd, opts), null);

  // Status: last-run.json and recorded evidence in odd shapes.
  const lastRun = path.join(ST.verifyDir(cwd, opts), "last-run.json");
  const status = () => verifyStatus(cwd, { env });
  for (const bad of [JSON.stringify({ format: 3, at: Date.now(), verdict: "pass" }), "{{", "[]", "\"x\"", JSON.stringify({ verdict: 5, at: "x" }), JSON.stringify({ verdict: "pass" }), "null"]) {
    fs.writeFileSync(lastRun, bad);
    const s = status();
    assert.equal(s.verdict, null, bad);
    assert.match(s.text, /^No verify run for /);
  }
  fs.writeFileSync(lastRun, JSON.stringify({ at: Date.now(), verdict: "pass", budget: "agent", summary: "s.md" }));
  assert.equal(status().verdict, "pass", "an older file without a format still reads");
  const evDir = path.join(ST.verifyDir(cwd, opts), "evidence");
  fs.mkdirSync(evDir, { recursive: true });
  fs.writeFileSync(path.join(evDir, "z-newer.json"), JSON.stringify({ format: 9, budget: "recorder", results: [{ status: "pass" }] }));
  fs.writeFileSync(path.join(evDir, "y-junk.json"), "[1,2");
  fs.writeFileSync(path.join(evDir, "x-array.json"), "[]");
  assert.equal(status().recorded, null, "no readable recorded run: none, no crash");
  const written = writeEvidence(cwd, [], { budget: "recorder", ...opts });
  assert.equal(JSON.parse(fs.readFileSync(written, "utf8")).format, 1);
});
