// `update`: an agent may bring memory that is already set up to a newer version. It refreshes what is there, without a
// terminal, and takes no choice. In-process with a temp home and an explicit root: the built package itself follows the
// account's own home whatever HOME says, so it is never started here.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { build } = await import("../scripts/build-memory-package.mjs");
const { makeContext, install } = await import("../src/memory-install/install.mjs");
const { update } = await import("../src/memory-install/update.mjs");
const { commandGate } = await import("../src/memory-install/cli.mjs");
const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const tmp = (name) => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), name)));
  made.push(d);
  return d;
};

const OLD = "3.0.1";
const NEW = "3.0.2";
const pkg = {};
before(() => {
  const dir = tmp("ad-update-pkg-");
  const first = path.join(dir, OLD);
  build({ out: first });
  const next = path.join(dir, NEW);
  fs.cpSync(first, next, { recursive: true });
  for (const [v, d] of [[OLD, first], [NEW, next]]) {
    for (const rel of ["package.json", "dist/package.json"]) {
      const file = path.join(d, rel);
      if (fs.existsSync(file)) fs.writeFileSync(file, `${JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), version: v }, null, 2)}\n`);
    }
    pkg[v] = path.join(d, "dist");
  }
});

/** A home with Codex and Cursor on it, and what a run of each version does there. */
function world() {
  const home = tmp("ad-update-home-");
  const root = path.join(home, "memory-root");
  for (const d of [".codex", ".cursor", ".claude"]) fs.mkdirSync(path.join(home, d));
  const env = { HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.join(home, ".claude"), CODEX_HOME: path.join(home, ".codex"), APPDATA: path.join(home, ".config"), PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  const options = (v, lines, tty) => ({
    env, home, root, packageRoot: pkg[v], viaLauncher: true, allowProjectInstall: true, node: "node", resolve: () => null,
    out: (l) => lines.push(String(l)), isTTY: () => tty, claudeVersion: async () => null, rulesExist: () => false, lockWaitMs: 50,
  });
  return {
    home, root,
    read: (rel) => (fs.existsSync(path.join(home, rel)) ? fs.readFileSync(path.join(home, rel), "utf8") : null),
    launcher: () => JSON.parse(fs.readFileSync(path.join(root, "memory", "launch", "product.json"), "utf8")).version,
    async install(v, opts = {}, tty = false) {
      const lines = [];
      const ctx = makeContext({ ...options(v, lines, tty), noSetup: !tty, consentedImport: async () => null });
      ctx.consentedImport = async () => null;
      return { code: await install({ ctx, yes: true, noFlows: true, ...opts }), out: lines.join("\n") };
    },
    async update(v, args = [], opts = {}) {
      const lines = [];
      return { code: await update({ ...options(v, lines, false), dryRun: args.includes("--dry-run"), ...opts }, args), out: lines.join("\n") };
    },
  };
}

test("an agent's install stays refused and names update; update itself is not the user's alone", () => {
  const env = { AD_TOOL_SHELL: "1" };
  for (const cmd of ["install", "setup", "repair"]) assert.match(commandGate(cmd, { env }), /agent's own shell.*Nothing changed.* update here/);
  assert.match(commandGate("uninstall", { env }), /agent's own shell/);
  assert.doesNotMatch(commandGate("uninstall", { env }), /update here/);
  assert.equal(commandGate("update", { env }), null);
});

test("update does nothing where memory isn't set up, or runs from a clone or from ad", async () => {
  const w = world();
  const r = await w.update(NEW);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /isn't set up from the npm package here/);
  for (const opts of [{ viaLauncher: false }, { asAd: true }]) assert.match((await w.update(NEW, [], opts)).out, /updating ad updates it/);
  assert.equal(w.read(".cursor/mcp.json"), null);
  assert.equal(fs.existsSync(w.root), false);
});

test("an update moves the launcher to the new version and leaves every other choice alone", async () => {
  const w = world();
  const first = await w.install(OLD, { hosts: ["cursor"], capture: "hooks" });
  assert.equal(first.code, 0, first.out);
  assert.equal(w.launcher(), OLD);
  const entry = w.read(".cursor/mcp.json");
  assert.match(entry, /"hooks"/);

  const dry = await w.update(NEW, ["--dry-run"]);
  assert.equal(dry.code, 0, dry.out);
  assert.equal(w.launcher(), OLD);

  const r = await w.update(NEW);
  assert.equal(r.code, 0, r.out);
  assert.ok(r.out.includes(`Updated ${OLD} to ${NEW}`), r.out);
  assert.equal(w.launcher(), NEW);
  // the capture picked at the install is kept, and Codex and Claude Code, which were not set up, still are not
  assert.equal(w.read(".cursor/mcp.json"), entry);
  assert.equal(w.read(".codex/config.toml"), null);
  assert.equal(w.read(".claude/settings.json"), null);

  const again = await w.update(NEW);
  assert.equal(again.code, 0, again.out);
  assert.match(again.out, /was already set up/);
});

test("an update never goes back to an older version, takes no choices, and puts no removed entry back", async () => {
  const w = world();
  assert.equal((await w.install(NEW, { hosts: ["cursor"] })).code, 0);
  const older = await w.update(OLD);
  assert.equal(older.code, 1, older.out);
  assert.match(older.out, /newer than this/);
  assert.equal(w.launcher(), NEW);
  for (const args of [["--host", "codex"], ["--capture", "tools"], ["--adopt"], ["--catalog"], ["--flows"]]) {
    const r = await w.update(NEW, args);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /takes only --dry-run/);
  }
  assert.equal(w.read(".codex/config.toml"), null);
  fs.writeFileSync(path.join(w.home, ".cursor", "mcp.json"), "{}\n");
  const gone = await w.update(NEW);
  assert.match(gone.out, /no memory entry there now, so none is added/);
  assert.equal(w.read(".cursor/mcp.json"), "{}\n");
});

test("an update refreshes the hooks setup wrote, without a terminal, and makes no key", async () => {
  const w = world();
  const first = await w.install(OLD, { hosts: ["codex", "claude-code"], noPlugin: true }, true);
  const files = [".codex/hooks.json", ".claude/settings.json"];
  for (const f of files) assert.match(String(w.read(f)), /session\.start/, `${f}\n${first.out}`);
  const dir = path.join(w.root, "memory");
  const keys = () => fs.readdirSync(dir).filter((f) => f.endsWith(".key")).map((f) => [f, fs.readFileSync(path.join(dir, f), "hex")]);
  for (const [f] of keys()) fs.rmSync(path.join(dir, f));
  // a hook line an older version wrote differently is brought up to date, and the user's own stays
  const settings = JSON.parse(w.read(files[1]));
  settings.hooks.Stop = [...(settings.hooks.Stop ?? []), { hooks: [{ type: "command", command: "echo mine" }] }];
  fs.writeFileSync(path.join(w.home, files[1]), `${JSON.stringify(settings, null, 2)}\n`);
  const r = await w.update(NEW);
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /Finish in a terminal|\/plugin/);
  assert.equal(w.launcher(), NEW);
  for (const f of files) assert.match(w.read(f), /session\.start/);
  assert.match(w.read(files[1]), /echo mine/);
  assert.deepEqual(keys(), []);
});

test("an update brings Codex's flow files and every skill's version stamp along, and adds no flow that wasn't there", async () => {
  const stamps = (w) => {
    const dir = path.join(w.home, ".codex", "skills");
    // memory's skills carry a stamp; flow's folders and agent files are in flow's own record
    const own = fs.readdirSync(dir).map((n) => [n, path.join(dir, n, ".ad-skill.json")]).filter(([, f]) => fs.existsSync(f)).map(([n, f]) => [n, JSON.parse(fs.readFileSync(f, "utf8")).version]);
    const record = path.join(w.root, "flows", "ledger.json");
    const flow = fs.existsSync(record) ? JSON.parse(fs.readFileSync(record, "utf8")).items.map((i) => [`flow:${i.file}`, i.version]) : [];
    return Object.fromEntries([...own, ...flow]);
  };
  const w = world();
  const first = await w.install(OLD, { hosts: ["codex"], noPlugin: true, noFlows: false, flows: true }, true);
  assert.equal(first.code, 0, first.out);
  const before = stamps(w);
  assert.ok(Object.keys(before).some((n) => n.startsWith("flow:")), Object.keys(before).join(" "));
  const r = await w.update(NEW);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(stamps(w), Object.fromEntries(Object.keys(before).map((n) => [n, NEW])));

  const plain = world();
  await plain.install(OLD, { hosts: ["codex"], noPlugin: true }, true);
  const had = Object.keys(stamps(plain));
  const p = await plain.update(NEW);
  assert.equal(p.code, 0, p.out);
  assert.doesNotMatch(p.out, /flow adds|Also add/);
  assert.deepEqual(Object.keys(stamps(plain)), had);
});
