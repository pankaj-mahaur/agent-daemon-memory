// The memory installer (P5.3): one command adds ad's memory server to the
// hosts it finds, shows the plan first, keeps a backup and a ledger, and
// removes exactly what it added. Memory stays local (~/.agent-daemon/episodic.db).
//
//   install({hosts, yes, dryRun, capture, adopt, ...ctx}) → exit code (0 all ok, 2 partial, 1 nothing done)
//   uninstall({hosts, purgeData, force, ...ctx}) → exit code
//   status({json}) → exit code
//
// Two ways in, one code path:
//   npx agent-daemon-memory install  copies the package to adRoot()/memory/dist/<version>/
//   ad memory install                registers this clone instead
// Either way every host starts the stable launcher, adRoot()/memory/launch/run.mjs
// serve …, which runs the newest registered copy (L3, D4).
// Hosts never start the server through npx, and get the absolute node path (GUI
// hosts often lack the shell's PATH).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { getContext, PACKAGE_ROOT } from "../env/context.mjs";
import { PRODUCT, pinnedCommand, command as pinned } from "../product.mjs";
import { yesToPurge } from "../security/user-only.mjs";
import { findOnPath, resolveCommand } from "../safe-spawn.mjs";
import { HOSTS, SERVER_NAME, claudePluginEnabled, codexHasAdHooks, deadLegacyHooks, hostById, packsIn, packsOf, withPacks, withoutPacks } from "./hosts.mjs";
import { backup, inspect, sha256, writeChecked } from "./fsx.mjs";
import { readLedger, writeLedger } from "./ledger.mjs";
import { projectBlockStatus } from "../packs/project-setup.mjs";
import { dropItem, mergeV1, openLedger2ForWrite, readLedger2, uninstallReport, writeLedger2 } from "./ledger2.mjs";
import { MANIFEST, cmpVersion, distsFile, launchDir, launcherFile, readDists, readGuard, registerDist, setHostDisabled, unregisterDist, writeGuard } from "../memory/launch/dists.mjs";
import { copyIntact, expectedTree, manifestSha, sameTree, treeHashes, writeManifest } from "./guard-copy.mjs";
import { SETUP_HOSTS, claudeSettingsFile, launcherReferences, parseSettings, removeSettingsItems, removeTomlItems, setup, pendingWhat, setupPending, setupWork, withLedgerLock } from "./setup.mjs";
import { codexConfigFile, codexHooksFile, safeToml } from "./setup-codex.mjs";
import { ourHandlers } from "../hooks/routes.mjs";
import { COMMAND_HOSTS, invocation } from "./command-skills.mjs";
import { engineShipped } from "../memory/verify-discovery.mjs";
import { createRequire } from "node:module";
import { jsonEntry, planJsonAdd, planJsonRemove } from "./edit-json.mjs";
import { isDeepStrictEqual } from "node:util";
import { planTomlAdd, planTomlRemove, tomlBlock } from "./edit-toml.mjs";
import { claudeAdd, claudeGet, claudeRemove, claudeShownArgs, claudeSnippet } from "./claude-cli.mjs";
import { isVersionedNodePath, meetsMin, resolveNodeCommand } from "../install/node-path.mjs";
import { workDir } from "../env/workdir.mjs";
import { PACK_STATE_REL, PACK_STORES, purgeAll, uninstallLeftovers } from "../packs/stores.mjs";

/** The folder holding this code's package.json: the npm package's root, or the clone's runtime/. */
export { PACKAGE_ROOT };
export const CAPTURES = ["auto", "hooks", "tools"];

export function packageInfo(root = PACKAGE_ROOT) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    return { name: j.name, version: j.version, engines: j.engines };
  } catch {
    return { name: null, version: "0.0.0" };
  }
}

const entrySha = (entry) => sha256(Buffer.from(JSON.stringify(entry)));

/** The run's context; every part injectable for tests. */
export function makeContext(o = {}) {
  const env = o.env ?? process.env;
  const home = o.home ?? os.homedir();
  const root = o.root ?? adRoot({ env, homedir: () => home });
  const pkg = packageInfo(o.packageRoot ?? PACKAGE_ROOT);
  const viaLauncher = o.viaLauncher ?? getContext().viaLauncher;
  let nodeCommand = o.node ? { command: o.node } : null;
  const nodeOf = () => (nodeCommand ??= resolveNodeCommand({ env, home, platform: o.platform ?? process.platform, engines: pkg.engines?.node }));
  return {
    env,
    home,
    root,
    get node() { return nodeOf().command; },
    get nodeWarning() { return nodeOf().warning ?? null; },
    viaLauncher,
    // Every entry starts the stable launcher (L3, D4): `run.mjs serve` runs the newest
    // installed copy (npm or this clone), so an update never changes an entry.
    target: o.target ?? launcherFile(root),
    targetIsLauncher: o.target === undefined,
    packageRoot: o.packageRoot ?? PACKAGE_ROOT,
    version: pkg.version,
    engines: pkg.engines?.node,
    installedBy: viaLauncher ? "npx" : "ad",
    resolve: o.resolve ?? ((name) => {
      const r = resolveCommand(name, { env, overrideVar: name === "claude" ? "AD_CLAUDE_BIN" : undefined });
      // On POSIX the bare name always "resolves": a host counts as installed only when it is on PATH.
      if (r.via === "posix" && !findOnPath(name, { env })) return null;
      return r.cmd ? r : null;
    }),
    out: o.out ?? ((l) => console.log(l)),
    ask: o.ask ?? (async () => ""),
    display: (p) => (p.startsWith(home + path.sep) ? `~${p.slice(home.length).replace(/\\/g, "/")}` : p),
    claudeOpts: { env },
    /** A real terminal on stdin and stdout (setup's own step needs one). */
    isTTY: o.isTTY ?? (() => Boolean(process.stdin.isTTY && process.stdout.isTTY)),
    /**
     * Rules exist (L7 D13): removing or lowering tool.before or the marker then needs the review
     * token and a yes. The snapshot's count, or guards.active (a missing snapshot never
     * lets uninstall lower enforcement tokenless).
     */
    rulesExist:
      o.rulesExist ??
      (async () => {
        const G = await import("../hooks/guards.mjs");
        return G.readActive({ root }) !== null || (G.loadGuards({ root }).snapshot?.ruleCount ?? 0) > 0;
      }),
    /** → true once the review gate (review.mjs, the review service's token) passed in the user's own terminal. */
    confirmReview:
      o.confirmReview ??
      (async () => {
        const { confirmInOwnTerminal } = await import("../review.mjs");
        const g = await (o.ownTerminal ?? confirmInOwnTerminal)({ ask: o.ask ?? (async () => ""), out: o.out ?? ((l) => console.log(l)), env, isTTY: o.isTTY ?? (() => Boolean(process.stdin.isTTY && process.stdout.isTTY)) });
        if (!g.ok) return false;
        // It lowers enforcement while rules exist: one plain question.
        const { yesNo } = await import("../security/user-only.mjs");
        return yesNo({ question: "Remove or lower ad's rules check while rules exist?", yes: o.yes === true, ...(o.ask ? { ask: o.ask } : {}) });
      }),
    claudeVersion: o.claudeVersion ?? (async () => (await import("../hooks/hook-doctor.mjs")).claudeCodeVersion()),
    /** What the user types for a verb: the pinned npx command, or ad's own from a clone. */
    command: (verb) => (viaLauncher ? pinnedCommand(verb, pkg.version) : `ad memory ${verb}`),
    lockWaitMs: o.lockWaitMs,
    platform: o.platform ?? process.platform,
    beforeWrite: o.beforeWrite,
    noSetup: o.noSetup,
    /** `update` (update.mjs): refresh what is set up, ask nothing, add nothing the user didn't have. */
    updating: o.updating === true,
    /** Only a host that injects it may install from a project's own node_modules copy. */
    allowProjectInstall: o.allowProjectInstall ?? getContext().allowProjectInstall,
  };
}

/**
 * How the policy and rules verbs are typed on this route, as the hook's notices name them
 * (the guards snapshot's cmd): the npx package, or ad's own from a clone (`ad safety off`,
 * `ad rules pause --all`: those verbs aren't under `ad memory`).
 */
export const verbBase = (ctx) => (ctx.viaLauncher ? pinned("", ctx.version || undefined).trim() : "ad");

/* ------------------------------------------------------------------ */
/* The copies the launcher runs                                        */
/* ------------------------------------------------------------------ */

/** The newest npm copy the stable launcher runs (its version), or null. */
export function currentDist(root) {
  const npm = readDists(distsFile(root)).dists.filter((d) => d.route === "npm" && d.version);
  return npm.sort((x, y) => cmpVersion(y.version, x.version))[0]?.version ?? null;
}

// The folder of a dependency as this running code resolves it: under npx that is the
// package being installed, so the copy gets the very versions it was built with.
function dependencyFolder(name) {
  let p = path.dirname(createRequire(import.meta.url).resolve(name));
  for (let i = 0; i < 8 && p !== path.dirname(p); i++, p = path.dirname(p)) {
    try {
      if (JSON.parse(fs.readFileSync(path.join(p, "package.json"), "utf8")).name === name) return p;
    } catch {
      // not the package root yet
    }
  }
  throw new Error(`can't find the ${name} package`);
}

const versionOf = (dir) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version ?? null;
  } catch {
    return null;
  }
};

/**
 * An npm copy for the stable launcher: memory/dist/<version>, with the two parsers
 * its install, doctor and uninstall need (3.1.0's pkg/ copy runs only `serve`).
 * A version already in place is left alone, so a repair or re-install never opens a
 * window in which running hooks find no copy.
 */
function copyDist(ctx) {
  const distDir = path.join(ctx.root, "memory", "dist");
  const dest = path.join(distDir, ctx.version);
  // Run from a copy under memory/dist itself (the launcher's CLI route; real paths: a linked
  // home or root must not hide it): nothing to compare it with, so only a copy whose tree,
  // manifest and guard record agree goes on (L7 D10); never a fresh manifest over a tree
  // nobody checked.
  if (realish(ctx.packageRoot) === realish(dest) || inside(ctx.packageRoot, distDir)) {
    const g = readGuard(ctx.root);
    const agree = g.route === "npm" && realish(g.path) === realish(dest) && realish(ctx.packageRoot) === realish(dest) && manifestSha(dest) === g.manifestSha256 && copyIntact(dest);
    if (!agree) throw new Error(`the copy in ${dest} can't be checked from itself; run ${ctx.command("repair")} in your own terminal`);
    return dest;
  }
  const deps = Object.fromEntries(["jsonc-parser", "smol-toml"].map((name) => [name, dependencyFolder(name)]));
  // A copy of this version stays only when it is exactly the package being run (L7 D10): a
  // changed file, a planted one, or files rewritten together with their manifest are copied
  // over. Its manifest is written again when only that differs.
  if (versionOf(dest) === ctx.version && sameTree(treeHashes(dest), expectedTree(ctx.packageRoot, deps))) {
    if (!copyIntact(dest)) writeManifest(dest);
    return dest;
  }
  const tmp = `${dest}.tmp-${process.pid}`;
  // Leftovers of an interrupted install (old ones only: another install may be copying now).
  if (fs.existsSync(distDir)) {
    for (const d of fs.readdirSync(distDir).filter((n) => n.includes(".tmp-"))) {
      const p = path.join(distDir, d);
      if (Date.now() - fs.statSync(p).mtimeMs > 3_600_000) fs.rmSync(p, { recursive: true, force: true });
    }
  }
  fs.cpSync(ctx.packageRoot, tmp, { recursive: true, filter: (src) => !path.relative(ctx.packageRoot, src).split(path.sep).includes("node_modules") });
  for (const [name, dir] of Object.entries(deps)) fs.cpSync(dir, path.join(tmp, "node_modules", name), { recursive: true });
  fs.rmSync(path.join(tmp, MANIFEST), { force: true }); // a package never brings its own
  writeManifest(tmp);
  // A broken or changed copy of this version is moved aside, then replaced.
  const aside = fs.existsSync(dest) ? `${dest}.tmp-old-${process.pid}` : null;
  if (aside) fs.renameSync(dest, aside);
  try {
    fs.renameSync(tmp, dest);
  } catch (e) {
    if (aside) fs.renameSync(aside, dest);
    throw e;
  }
  try {
    if (aside) fs.rmSync(aside, { recursive: true, force: true });
  } catch {
    // busy: an old leftover the next install sweeps (it is named .tmp-)
  }
  return dest;
}

// After registering the new copy: other versions go except the newest one besides
// this, each on its own (a folder Windows keeps busy stays for the next install).
function pruneDists(ctx, keep, guardPath = null) {
  const distDir = path.join(ctx.root, "memory", "dist");
  let versions;
  try {
    versions = fs.readdirSync(distDir).filter((v) => !v.includes(".tmp-") && v !== keep && !(guardPath && realish(path.join(distDir, v)) === realish(guardPath)) && fs.statSync(path.join(distDir, v)).isDirectory());
  } catch {
    return;
  }
  for (const old of versions.sort((a, b) => cmpVersion(b, a)).slice(1)) {
    const p = path.join(distDir, old);
    try {
      unregisterDist(distsFile(ctx.root), { path: p });
      fs.rmSync(p, { recursive: true, force: true });
    } catch {
      // still in use: tried again next time
    }
  }
}

const sentinelExists = (root) => fs.existsSync(path.join(root, "guards.active"));

// A package installed in the current project's node_modules (the project lists it) is the
// project's to change — an `npm install` after editing package.json rewrites it, and no rule
// asks: never the guard's source, on either route (L7 D10). npx's cache and global installs
// sit apart from the folder the command runs in.
function refuseProjectInstall(ctx) {
  const parts = path.resolve(ctx.packageRoot).split(path.sep);
  const nm = parts.indexOf("node_modules"); // the outermost: pnpm nests its store inside the project's
  if (nm <= 0) return;
  // A trailing separator keeps a drive root a root ("C:" alone is that drive's current folder).
  const project = path.resolve(parts.slice(0, nm).join(path.sep) + path.sep);
  const cwd = ctx.cwd ?? workDir();
  if (realish(cwd) === realish(project) || inside(cwd, project)) throw new Error(`${ctx.packageRoot} is the install of the project in ${project}, which that project can change; run ${ctx.command("install")} from a folder outside it`);
}
const guardInUse = (root) => sentinelExists(root) || fs.existsSync(launcherFile(root)) || !readGuard(root).missing;
function launcherVersion(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, "product.json"), "utf8")).version ?? null;
  } catch {
    return null;
  }
}

/**
 * The stable launcher (L3, Decision 4): memory/launch/{dists.mjs, run.mjs,
 * product.json}, and this copy registered in dists.json (npm: a copy under
 * memory/dist/; the clone: the checkout itself). → the registered entry
 */
export function installLauncher(ctx, { now } = {}) {
  const dir = launchDir(ctx.root);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const put = (name, bytes) => {
    const tmp = path.join(dir, `${name}.tmp-${process.pid}`);
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, path.join(dir, name));
  };
  // No downgrade without the token while rules exist (L7 D10, S1): an older package keeps
  // the newer launcher and guard record (the token and a yes allow it, P3).
  const guard = readGuard(ctx.root);
  const newer = sentinelExists(ctx.root) && !ctx.allowGuardDowngrade ? [launcherVersion(dir), guard.version].find((v) => v && cmpVersion(v, ctx.version) > 0) : null;
  if (newer) ctx.out?.(`· the rules check stays at ${newer}: rules exist, and going back to ${ctx.version} needs your review in your own terminal`);
  // The copy first (checked against the package, or made from it; L7 D10): a copy that
  // can't be checked, or a source the project can change, stops here, before any launcher
  // file is written.
  if (!ctx.allowProjectInstall) refuseProjectInstall(ctx);
  let entry;
  if (ctx.viaLauncher) {
    const dest = copyDist(ctx);
    entry = { path: dest, version: ctx.version, route: "npm", hook: path.join(dest, "bin", "hook.mjs"), cli: path.join(dest, "cli.mjs") };
  } else {
    entry = { path: ctx.packageRoot, version: ctx.version, route: "clone", hook: path.join(ctx.packageRoot, "bin", "hook.mjs"), cli: path.join(ctx.packageRoot, "src", "memory-install", "cli.mjs") };
  }
  if (!newer) {
    // The manifest's hash first: one that can't be read now (a Windows lock) fails the
    // install before any launcher file changes, rather than leave a record every hook rejects.
    const sha = entry.route === "npm" ? manifestSha(entry.path) : null;
    if (entry.route === "npm" && !sha) throw new Error(`couldn't read ${path.join(entry.path, MANIFEST)}; try again`);
    // From the checked copy (npm) or the clone being run; dists.mjs first: a new run.mjs
    // never meets an older dists.mjs.
    for (const f of ["dists.mjs", "run.mjs"]) put(f, fs.readFileSync(path.join(entry.path, "src", "memory", "launch", f)));
    put("product.json", JSON.stringify({ package: PRODUCT.package, displayName: PRODUCT.displayName, version: ctx.version, route: entry.route }, null, 2) + "\n");
    // The guard record before pruning: the copy the old record named may go next.
    writeGuard(ctx.root, { route: entry.route, path: entry.path, version: ctx.version, manifestSha256: sha }, now ? { now } : {});
  }
  registerDist(distsFile(ctx.root), entry, now ? { now } : {});
  // Pruning never takes the copy the guard record names (a kept newer one included).
  if (ctx.viaLauncher) pruneDists(ctx, ctx.version, newer ? guard.path : null);
  return newer ? { ...entry, keptNewer: newer } : entry;
}

/* ------------------------------------------------------------------ */
/* Planning                                                            */
/* ------------------------------------------------------------------ */

const captureFor = (ctx, host, capture) => (capture && capture !== "auto" ? capture : host.defaultCapture(ctx));

function selected(ctx, ids) {
  if (!ids?.length) return HOSTS;
  const unknown = ids.filter((id) => !hostById(id));
  if (unknown.length) throw new Error(`unknown host: ${unknown.join(", ")} (known: ${HOSTS.map((h) => h.id).join(", ")})`);
  return ids.map(hostById);
}

// A path with links resolved as far as it exists (a junction or symlink can't hide where it points).
function realish(p) {
  let head = path.resolve(p);
  const tail = [];
  while (!fs.existsSync(head) && path.dirname(head) !== head) {
    tail.unshift(path.basename(head));
    head = path.dirname(head);
  }
  try {
    head = fs.realpathSync.native(head);
  } catch {
    // unreadable: as given
  }
  return path.join(head, ...tail);
}
const inside = (child, parent) => {
  const fold = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
  const base = fold(realish(parent));
  // A root (`/`, `C:\`) already ends in the separator.
  return fold(realish(child)).startsWith(base.endsWith(path.sep) ? base : base + path.sep);
};

/** Our entry as the host's file holds it now (parsed), or undefined. */
async function fileEntry(host, text) {
  if (host.driver === "json") return jsonEntry(text).entry;
  try {
    const { parse } = await import("smol-toml");
    const e = parse(text)?.mcp_servers?.[SERVER_NAME];
    return e === undefined ? undefined : JSON.parse(JSON.stringify(e));
  } catch {
    return undefined;
  }
}

// --catalog adds "catalog" to the entry's --packs, --no-catalog takes only that value out; without either, what ad
// wrote or the entry holds stays (so a flag removed by hand comes back). present: the entry's packs, null when not read.
function wantedPacks(catalog, present, recorded) {
  const now = present ?? packsOf(recorded);
  if (!(catalog ?? (now.includes("catalog") || packsOf(recorded).includes("catalog")))) return now.filter((p) => p !== "catalog");
  return now.includes("catalog") ? now : [...now, "catalog"];
}

async function planHost(ctx, host, { capture, adopt, catalog, ledger, pluginRoute }) {
  const cap = captureFor(ctx, host, capture);
  const rec = ledger.hosts[host.id];
  const item = { host, capture: cap };
  // The planned entry, set again once the host's own entry (and so its packs) has been read.
  const plan = (present) => {
    item.entry = host.entry(ctx, cap, wantedPacks(catalog, present, rec?.entry));
    item.hadCatalog = (present ?? packsOf(rec?.entry)).includes("catalog");
    return item.entry;
  };
  let entry = plan(null);
  if (host.driver === "cli") {
    const plugin = claudePluginEnabled(ctx.home, ctx.env);
    if (plugin) return { ...item, action: "plugin", reason: plugin };
    const det = host.detect(ctx);
    if (det.manualOnly) return { ...item, action: "manual", reason: det.why, snippet: claudeSnippet(entry) };
    const resolved = ctx.resolve("claude");
    const got = await claudeGet(resolved, null, ctx.claudeOpts);
    item.resolved = resolved;
    if (got.error) return { ...item, action: "refuse", reason: got.error, snippet: claudeSnippet(entry) };
    const shown = got.present ? claudeShownArgs(got.out) : null;
    const present = shown && packsIn(shown);
    entry = plan(present);
    // One route per host: the plugin brings the server and the hooks, so install adds no entry of its own.
    if (!got.present && pluginRoute) return { ...item, action: "plugin-route" };
    if (!got.present) return { ...item, action: "add", otherScope: got.otherScope };
    if (rec?.driver === "cli" && rec.argsSha256 === entrySha(entry) && (!present || isDeepStrictEqual(present, packsOf(entry)))) return { ...item, action: "same" };
    // Only an entry ad itself added is replaced (Claude Code keeps no copy of a removed one).
    if (rec?.driver === "cli") return { ...item, action: "update" };
    return { ...item, action: "refuse", reason: `Claude Code already has a user-scope server named ${PRODUCT.mcpServerKey} that ad didn't add`, snippet: claudeSnippet(entry) };
  }
  const file = host.file(ctx);
  if (inside(file, ctx.root)) return { ...item, action: "refuse", reason: "that config is ad's own engine home, which ad sets up itself", file };
  const t = inspect(file);
  Object.assign(item, { file, target: t });
  if (t.readOnly) return { ...item, action: "refuse", reason: "the file is read-only", snippet: snippetFor(host, entry) };
  // Text ad would re-encode must not change: a file that isn't UTF-8 is left alone.
  if (t.exists && !Buffer.from(t.text, "utf8").equals(t.bytes)) return { ...item, action: "refuse", reason: "it isn't UTF-8 text, so ad can't edit it without changing other bytes", snippet: snippetFor(host, entry) };
  // Ad's entry counts as ad's only while it is what ad wrote (--packs aside, which is carried over): any other hand edit is kept.
  const current = await fileEntry(host, t.text);
  entry = plan(current === undefined ? null : packsOf(current));
  const ours = rec?.driver === "file" && rec.entry ? withoutPacks(rec.entry) : null;
  const owned = adopt || Boolean(ours && (isDeepStrictEqual(withoutPacks(current), ours) || onlyNodeMoved(withoutPacks(current), ours)));
  const edit = host.driver === "toml" ? planTomlAdd(t.text, entry, { owned }) : planJsonAdd(t.text, entry, { owned });
  return { ...item, ...edit, snippet: edit.action === "refuse" ? snippetFor(host, entry) : undefined };
}

/**
 * ad's own entry whose Node path alone changed (a synced config, a version manager's
 * path): every other field is what ad wrote, so repair may put a good Node back.
 */
function onlyNodeMoved(current, ours) {
  if (!current || !ours || typeof current !== "object" || typeof current.command !== "string") return false;
  if (current.command === ours.command || !isVersionedNodePath(current.command)) return false;
  return isDeepStrictEqual({ ...current, command: ours.command }, ours);
}

function snippetFor(host, entry) {
  if (host.driver === "toml") return tomlBlock(entry).trimEnd();
  if (host.driver === "json") return JSON.stringify({ mcpServers: { [SERVER_NAME]: entry } }, null, 2);
  return claudeSnippet(entry);
}

function planLine(ctx, p) {
  const name = p.host.name.padEnd(12);
  const who = ctx.appId === "ad" ? "ad's hooks" : "The memory hooks";
  // Codex runs its hooks only once trusted in /hooks: the record tools stay on beside them (auto saves nothing while they capture).
  const codexHooks = p.capture !== "hooks" && p.host.id === "codex" && codexHasAdHooks(ctx.home, ctx.env);
  const capNote =
    p.capture === "hooks" ? `${who} already capture here, so the record tools stay off.`
    : codexHooks ? `${who} capture here once trusted in /hooks; the record tools stay on and save nothing while they do.`
    : `No ${ctx.appId === "ad" ? "ad hooks" : "memory hooks"} here, so capture uses the record tools.`;
  switch (p.action) {
    case "add":
    case "update": {
      const how = p.host.driver === "cli" ? `${p.action === "add" ? "add" : "update"} the memory server with \`claude mcp add\` (user scope).` : `${p.action === "add" ? "add to" : "update in"} ${ctx.display(p.file)} (backup first).`;
      const link = p.target?.symlink ? ` It is a link to ${p.target.realFile}.` : "";
      const packNote = packsOf(p.entry).includes("catalog") ? " Catalog tools on (--packs catalog)." : p.hadCatalog ? " Catalog tools off." : "";
      return `  ${name} ${how}${link} ${capNote}${packNote}`;
    }
    case "same":
      return `  ${name} already set up.`;
    case "manual":
      return `  ${name} ${p.reason}: add it yourself (shown below).`;
    case "plugin-route":
      return `  ${name} adds nothing: the plugin (the /plugin lines below) brings the memory server and the hooks. One route per host; for the server and hooks without the plugin: ${ctx.command("install --host claude-code --no-plugin")}.`;
    case "plugin":
      return `  ${name} leaves it: ${PRODUCT.displayName} is already enabled here as a plugin (${p.reason}). One route per host.`;
    default:
      return `  ${name} won't change it: ${p.reason}.`;
  }
}

/* ------------------------------------------------------------------ */
/* install                                                             */
/* ------------------------------------------------------------------ */

/**
 * install: the MCP entries (under the ledger lock), then setup's hook and marker
 * items (Decision 12) — in a terminal; without one, "finish in a terminal" and exit 2
 * when setup has work for a host found here.
 */
export async function install(opts = {}) {
  const ctx = opts.ctx ?? makeContext(opts);
  // M6: an explicit --flows that Claude Code can't honour (memory uses its MCP entry) is said before anything
  // changes, with the way out. With Codex also asked for, memory runs and flow goes to Codex only (exit 2).
  const FI = await import("./flows-install.mjs");
  let flowsOpts = opts;
  let unhonoured = false;
  const blocked = FI.flowsRouteBlocked(ctx, opts);
  if (blocked) {
    ctx.out(blocked);
    if (!FI.flowsHostsPresent(ctx, opts.hosts).codex) {
      ctx.out("--flows wasn't honoured and nothing was changed.");
      return 1;
    }
    flowsOpts = { ...opts, hosts: ["codex"] };
    unhonoured = true;
  }
  if (!opts.dryRun) await cleanEnforceStep(ctx);
  const code = await installMemory({ ...opts, ctx });
  // The flow plugin is offered after memory's own steps (a repair never offers it).
  if (code === 1 || (opts.verb === "repair" && !opts.flows)) return code;
  const f = await FI.flowsStep(ctx, flowsOpts).catch((e) => {
    ctx.out(`✗ flow: ${e.message}`);
    return 2;
  });
  return f === 0 && !unhonoured ? code : 2;
}

/** The removed `flows enforce` left a wider hook matcher: put back (flows/enforce-cleanup.mjs). A problem is said, never fatal. */
export async function cleanEnforceStep(ctx) {
  try {
    const { cleanEnforce } = await import("../flows/enforce-cleanup.mjs");
    for (const l of (await cleanEnforce({ home: ctx.home, env: ctx.env, root: ctx.root })).lines) ctx.out(`· ${l}`);
  } catch (e) {
    ctx.out(`· hooks: the matcher an older \`flows enforce\` widened wasn't put back (${e.message})`);
  }
}

async function installMemory(opts) {
  const ctx = opts.ctx;
  // engines.node, before anything is written: an older node can't run the store (node:sqlite) or the hooks.
  const engines = packageInfo(ctx.packageRoot).engines?.node;
  const nodeVersion = opts.nodeVersion ?? process.versions.node;
  if (engines && !meetsMin(nodeVersion, engines)) {
    ctx.out(`✗ ${PRODUCT.package} needs Node ${engines}; this is Node ${nodeVersion}. Install a newer Node (https://nodejs.org), then run install again. Nothing was changed.`);
    return 1;
  }
  let mcp;
  try {
    // A dry run writes nothing, not even the lock folder.
    mcp = opts.dryRun ? await installMcp(ctx, opts) : await withLedgerLock(ctx, () => installMcp(ctx, opts));
  } catch (e) {
    ctx.out(`✗ ${e.message}`);
    return 1;
  }
  // --no-setup (scripts, CI): the MCP entries only, with their own exit code.
  if (mcp.stop || opts.noSetup || ctx.noSetup) return mcp.code;
  for (const s of mcp.setupPlans.filter((x) => x.w.none)) for (const n of s.w.notes) ctx.out(n);
  const todo = mcp.setupPlans.filter((s) => s.writes.length);
  if (!todo.length) {
    if (ctx.isTTY() && mcp.code !== 1 && !ctx.updating) await consentedImport(ctx, opts);
    return mcp.code;
  }
  if (!ctx.isTTY() && !ctx.updating) {
    ctx.out(`Finish in a terminal (the hooks need one): ${ctx.command(opts.noPlugin ? "setup --no-plugin" : "setup")}`);
    return mcp.code === 1 ? 1 : 2;
  }
  const code = await setup({ ctx, hosts: todo.map((s) => s.id), noPlugin: opts.noPlugin });
  // After a setup that did something (1: nothing was done, so there is nothing to build on).
  if (code !== 1 && !ctx.updating) await consentedImport(ctx, opts);
  return code === mcp.code ? code : 2;
}

/**
 * L4b's consented rule import (L3, Decision 26): after setup and only in a terminal, so
 * L4b adds no new install screen. memory/import-flow.mjs asks its own question (never
 * answered by --yes) and saves nothing without it. ctx.consentedImport lets a test see
 * where it runs. A context built with its own env (a test's) never reaches the default
 * store, which follows process.env.
 */
export async function consentedImport(ctx, opts = {}) {
  if (ctx.consentedImport) return ctx.consentedImport(opts);
  if (!ctx.isTTY?.() || ctx.env !== process.env || ctx.home !== os.homedir() || ctx.root !== adRoot({ env: process.env })) return null;
  const { runImport, IMPORT_TEXTS } = await import("../memory/import-flow.mjs");
  const base = ctx.installedBy === "npx" ? ctx.command("").trim() : "ad";
  // --yes answers install's own questions, never this one: a scripted install in a
  // terminal mustn't stop on it, so it only says how to do it later.
  if (opts.yes) {
    const cwd = opts.cwd ?? workDir();
    const { findProject } = await import("../mistakes/history.mjs");
    const { neverValid } = await import("../memory/scope.mjs");
    const o = { env: ctx.env, home: ctx.home };
    if (!neverValid(cwd, o) && !neverValid(findProject(cwd).root, o)) ctx.out(`\n${IMPORT_TEXTS.later(base)}`);
    return { code: 0, saved: false };
  }
  ctx.out("");
  return runImport({
    cwd: opts.cwd ?? workDir(),
    env: ctx.env,
    home: ctx.home,
    out: ctx.out,
    ask: ctx.ask,
    isTTY: ctx.isTTY,
    // npx: the pinned package command; from ad: `ad mistakes`, `ad review`.
    base,
  });
}

// What setup would write for each host found here (nothing is written).
async function pendingSetup(ctx, ids, opts) {
  const out = [];
  for (const id of ids) {
    const w = await setupWork(ctx, id, { noPlugin: opts.noPlugin });
    if (!w) continue;
    out.push({ id, w, writes: await setupPending(ctx, id, w) });
  }
  return out;
}

async function installMcp(ctx, opts) {
  const { out } = ctx;
  if (opts.capture && !CAPTURES.includes(opts.capture)) {
    out(`--capture must be one of ${CAPTURES.join(", ")}`);
    return { stop: true, code: 1 };
  }
  let hosts;
  try {
    hosts = selected(ctx, opts.hosts);
  } catch (e) {
    out(e.message);
    return { stop: true, code: 1 };
  }
  const found = hosts.filter((h) => h.detect(ctx).found);
  const missing = hosts.filter((h) => !found.includes(h));
  out(`${ctx.viaLauncher ? PRODUCT.package : "ad memory"} — ${opts.verb ?? "install"}`);
  out(`Found: ${found.map((h) => h.name).join(", ") || "none"}.${missing.length ? ` Not found: ${missing.map((h) => h.name).join(", ")}.` : ""}`);
  if (!found.length) {
    out("Nothing to set up. Install one of the hosts, or pass --host for one ad didn't find.");
    return { stop: true, code: 1 };
  }
  const ledger = readLedger(ctx.root);
  // --no-setup: no preview, no question on setup's behalf.
  const setupPlans = opts.noSetup || ctx.noSetup ? [] : await pendingSetup(ctx, found.map((h) => h.id).filter((id) => SETUP_HOSTS.includes(id) && (!ctx.updating || opts.setupHosts.includes(id))), opts);
  // Claude Code's prompt hook is added by this run's setup (in a terminal): it captures, so
  // the record tools stay off from the start (else doctor's capture.double right after install).
  const hooksComing = (id) => ctx.isTTY() && !opts.dryRun && setupPlans.some((s) => s.id === id && s.writes.some((r) => !r.error && r.event === "prompt.submit"));
  // Claude Code's plugin route (no --no-plugin, no ad hooks, no plugin yet, capture not forced, setup runs):
  // setup prints the /plugin lines, and the plugin brings the server, so install must not add one too.
  const autoCap = !opts.capture || opts.capture === "auto";
  const pluginRoute = autoCap && !opts.noPlugin && setupPlans.some((s) => s.id === "claude-code" && s.w.none);
  let plans = [];
  for (const h of found) plans.push(await planHost(ctx, h, { capture: autoCap && h.id === "claude-code" && hooksComing(h.id) ? "hooks" : opts.captureOf?.[h.id] ?? opts.capture, adopt: opts.adopt, catalog: opts.catalog, ledger, pluginRoute }));
  // An update brings only what is there: a host ad added no entry to gets none, and an entry the user took out stays out.
  if (ctx.updating) {
    plans = plans.filter((p) => ledger.hosts[p.host.id]);
    for (const p of plans.filter((x) => x.action === "add")) out(`  ${p.host.name.padEnd(12)} no memory entry there now, so none is added (install adds one)`);
    plans = plans.filter((p) => p.action !== "add");
  }
  for (const p of plans) out(planLine(ctx, p));
  // The plugin starts the server with its own fixed arguments, --packs catalog among them: the user's switch turns it off there.
  if (opts.catalog !== undefined && plans.some((p) => p.action === "plugin" || p.action === "plugin-route")) {
    out(
      opts.catalog
        ? `  --catalog changes nothing for the Claude Code plugin: it lists the catalog tools by itself. If you turned them off, run in your own terminal: ${ctx.command("packs config catalog.serve=on")}`
        : `  --no-catalog changes nothing for the Claude Code plugin. To turn the catalog tools off there, run: ${ctx.command("packs config catalog.serve=off")}`,
    );
  }
  // Older `ad hook …` entries whose `ad` doesn't resolve never run: capture above doesn't count on them.
  for (const d of deadLegacyHooks(ctx.home, ctx.env).filter((x) => found.some((h) => h.id === x.host))) {
    out(`  ${hostById(d.host).name.padEnd(12)} Found older \`ad hook …\` entries in ${d.files.map((f) => ctx.display(f)).join(", ")}: ${d.programs.map((x) => `\`${x}\``).join(", ")} not found on this shell's PATH, so they don't run. Remove them (doctor shows which) or install agent-daemon.`);
  }
  for (const s of setupPlans) {
    for (const r of s.writes) out(`  ${hostById(s.id).name.padEnd(12)} setup: ${r.error ? `won't change ${ctx.display(r.file ?? "its config")}: ${r.error}` : `${r.action} ${pendingWhat(r)} in ${ctx.display(r.file)}`}`);
  }
  out(`Memory stays on this computer: ${ctx.display(path.join(ctx.root, "episodic.db"))}. No account.`);
  const todo = plans.filter((p) => p.action === "add" || p.action === "update");
  if (opts.dryRun) {
    out("Dry run: nothing written.");
    for (const p of plans.filter((x) => x.snippet)) out(`\n${p.host.name}:\n${p.snippet}`);
    return { stop: true, code: 0 };
  }
  const setupAsks = ctx.isTTY() && setupPlans.some((s) => s.writes.length);
  if (todo.length || setupAsks) {
    const symlinked = todo.some((p) => p.target?.symlink);
    if (!opts.yes || symlinked) {
      const raw = await ctx.ask(symlinked && opts.yes ? "A config is a link (shown above). Write through it? [y/N] " : "Continue? [Y/n] ");
      if (raw == null) {
        out(`\nNo answer (the input ended): nothing changed. Run it in a terminal, or add --yes.`);
        return { stop: true, code: 1 };
      }
      const answer = String(raw).trim().toLowerCase();
      const ok = symlinked ? answer === "y" || answer === "yes" : answer === "" || answer === "y" || answer === "yes";
      if (!ok) {
        out("Nothing changed.");
        return { stop: true, code: 1 };
      }
    }
  }
  // Entries start the stable launcher (L3, D4), so it and this copy (an npm copy under
  // memory/dist/, or this clone) are in place before any entry is written; an upgrade
  // is a new copy even when every entry is unchanged. 3.1.0's pkg/ and bin/launch.mjs
  // are no longer written (its entries move to the launcher here; uninstall removes them).
  // L7 (D10): also whenever a launcher, a guard record or rules exist — the plugin route's
  // repair included, so a changed guard copy is checked and copied again.
  if (todo.length || plans.some((p) => p.action === "same") || guardInUse(ctx.root)) {
    try {
      const was = currentDist(ctx.root);
      const reg = installLauncher(ctx);
      // 3.1.0's launcher (memory/bin/launch.mjs) runs current.json's copy: while an
      // entry that wasn't moved still starts it, it runs this version too.
      const cur = path.join(ctx.root, "memory", "current.json");
      if (ctx.viaLauncher && fs.existsSync(cur) && !reg.keptNewer) {
        // Through a temp file: a 3.1.0 entry starting now reads the old file or the new one.
        const tmp = `${cur}.tmp-${process.pid}`;
        fs.writeFileSync(tmp, JSON.stringify({ version: ctx.version, path: reg.path }, null, 2) + "\n");
        fs.renameSync(tmp, cur);
      }
      if (ctx.viaLauncher && was !== ctx.version && !reg.keptNewer) out(`· the launcher now starts ${PRODUCT.package} ${ctx.version}`);
    } catch (e) {
      out(`✗ couldn't set up the launcher in ${ctx.display(launchDir(ctx.root))}: ${e.message}`);
      return { stop: true, code: 1 };
    }
  }

  let okCount = 0;
  let failCount = 0;
  const restart = [];
  for (const p of plans) {
    if (p.action === "same") {
      out(`· ${p.host.name}: already set up`);
      // ad's entry with no ledger record (a lost ledger, another AD_ROOT): record it,
      // without a byte restore (what was there before isn't known).
      const rec = ledger.hosts[p.host.id];
      if (!rec && p.host.driver !== "cli") {
        ledger.hosts[p.host.id] = { ...fileRecord(ctx, p, sha256(p.target.bytes)), preBytesSha256: undefined, originalBackup: null, restorable: false };
        await writeLedger(ctx.root, ledger);
      } else if (rec?.driver === "file" && rec.entry && !isDeepStrictEqual(rec.entry, p.entry) && isDeepStrictEqual(withoutPacks(rec.entry), withoutPacks(p.entry))) {
        // Its --packs changed by hand and is kept (or was taken off with --no-catalog): record what is there now.
        Object.assign(rec, { entry: p.entry, entrySha256: entrySha(p.entry) });
        await writeLedger(ctx.root, ledger);
      }
      okCount++;
      continue;
    }
    if (p.action === "plugin-route") {
      out(`· ${p.host.name}: nothing added; the plugin brings the memory server (run the /plugin lines)`);
      okCount++;
      continue;
    }
    if (p.action === "plugin") {
      out(`· ${p.host.name}: memory comes from the ${p.reason} plugin; nothing added`);
      okCount++;
      continue;
    }
    if (p.action === "manual" || p.action === "refuse") {
      out(`✗ ${p.host.name}: ${p.reason}; add this yourself:\n${p.snippet}`);
      failCount++;
      continue;
    }
    try {
      const rec = p.host.driver === "cli" ? await applyCli(ctx, p, ledger) : await applyFile(ctx, p, ledger);
      ledger.hosts[p.host.id] = rec;
      await writeLedger(ctx.root, ledger);
      out(`✓ ${p.host.name}: ${p.action === "add" ? "added" : "updated"}${rec.originalBackup && p.action === "add" ? ` (backup: ${ctx.display(rec.originalBackup)})` : ""}`);
      restart.push(p.host.name);
      okCount++;
    } catch (e) {
      out(`✗ ${p.host.name}: ${e.message}`);
      failCount++;
    }
  }
  for (const name of restart) out(`Restart ${name} to load it.`);
  // Verification discovery (verification plan D15): one line, for the hosts that have the command.
  const tip = verifyInstallLine(plans, { engine: ctx.verifyEngine ?? engineShipped() });
  if (tip) out(tip);
  // Installed again: a host uninstall turned off captures again (Decision 5).
  if (fs.existsSync(distsFile(ctx.root))) {
    for (const p of plans.filter((x) => ["add", "update", "same", "plugin", "plugin-route"].includes(x.action))) {
      try {
        setHostDisabled(distsFile(ctx.root), p.host.id, false);
      } catch (e) {
        out(`· couldn't turn ${p.host.name} back on in ${ctx.display(distsFile(ctx.root))}: ${e.message}`);
      }
    }
  }
  return { code: failCount === 0 ? 0 : okCount ? 2 : 1, setupPlans };
}

function fileRecord(ctx, p, postBytesSha256) {
  return {
    driver: "file",
    file: p.file,
    realFile: p.target.realFile,
    entryKey: SERVER_NAME,
    entry: p.entry,
    entrySha256: entrySha(p.entry),
    // Codex: ad appended the [mcp_servers] header too (uninstall takes it back).
    ...(p.placement ? { tomlPlacement: p.placement } : {}),
    postBytesSha256,
    version: ctx.version,
    capture: p.capture,
    installedBy: ctx.installedBy,
    installedAt: new Date().toISOString(),
  };
}

async function applyFile(ctx, p, ledger) {
  const prev = ledger.hosts[p.host.id];
  const t = inspect(p.file);
  // The plan was made from what the file held before the question: changed since
  // (the host or the user wrote it) → don't write over that.
  if (sha256(t.bytes) !== sha256(p.target.bytes)) throw new Error("the file changed while ad was asking; run install again");
  // The first install keeps the original bytes; upgrades and repairs keep that record.
  // A byte restore on uninstall stays possible only while nobody else changed the file
  // between ad's writes: else uninstall removes just ad's entry.
  const first = !prev || prev.driver !== "file";
  const originalBackup = first ? (t.exists ? backup(ctx.root, p.host.id, p.file, t.bytes) : null) : prev.originalBackup;
  const preBytesSha256 = first ? sha256(t.bytes) : prev.preBytesSha256;
  const restorable = first ? true : prev.restorable !== false && sha256(t.bytes) === prev.postBytesSha256;
  await writeChecked(t.realFile, p.text, t.bytes);
  // An update that lands under the [mcp_servers] header ad appended earlier: that header is still ad's.
  const placement = prev?.tomlPlacement === "table" && p.placement === "under" ? { tomlPlacement: "table" } : {};
  return { ...fileRecord(ctx, p, sha256(Buffer.from(p.text))), ...placement, preBytesSha256, originalBackup, restorable };
}

async function applyCli(ctx, p) {
  if (p.action === "update") await claudeRemove(p.resolved, ctx.claudeOpts);
  const r = await claudeAdd(p.resolved, p.entry, ctx.claudeOpts);
  if (r.code !== 0) throw new Error(`claude mcp add failed: ${r.out.trim().split("\n").pop()}`);
  const got = await claudeGet(p.resolved, ctx.target, ctx.claudeOpts);
  // Added (exit 0): recorded so uninstall can remove it, even when a project or local
  // entry of the same name wins in some folders (then get shows that one).
  if (!got.present) ctx.out(`  note: ${got.otherScope ? `Claude Code also has an ${PRODUCT.mcpServerKey} in its ${got.otherScope} scope, which wins where it applies` : "claude mcp get doesn't show the new entry"}`);
  return {
    driver: "cli",
    command: "claude",
    scope: "user",
    entryKey: SERVER_NAME,
    entry: p.entry,
    argsSha256: entrySha(p.entry),
    version: ctx.version,
    capture: p.capture,
    installedBy: ctx.installedBy,
    installedAt: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* uninstall                                                           */
/* ------------------------------------------------------------------ */

/** Uninstall leaves a project's setup block alone (it is the user's file): say where one is. No list of projects is kept. */
export function projectBlockNote(ctx, cwd) {
  try {
    for (const host of ["claude-code", "codex"]) {
      const s = projectBlockStatus({ cwd, env: ctx.env, home: ctx.home, host });
      if (s?.file && ["current", "outdated", "edited", "newer"].includes(s.state)) return `${s.file} in this folder still holds the ${PRODUCT.package} setup block: delete the lines between its two markers.`;
    }
  } catch {
    // the general line below
  }
  return `Projects you set up keep a block between the ${PRODUCT.package} markers in CLAUDE.md or AGENTS.md: delete it there.`;
}

export async function uninstall(opts = {}) {
  const ctx = opts.ctx ?? makeContext(opts);
  let code;
  // Before memory's own uninstall takes its records: does ad itself share this folder? (the same test as memory's purge)
  const adShared = Object.values(readLedger(ctx.root).hosts).some((h) => h.installedBy === "ad") || fs.existsSync(path.join(ctx.root, "engine")) || Boolean(ctx.resolve("ad"));
  try {
    code = await withLedgerLock(ctx, () => uninstallLocked(ctx, opts));
  } catch (e) {
    ctx.out(`✗ ${e.message}`);
    return 1;
  }
  // M6: what flow added goes too (its own ledger, outside memory's lock): ours only, a changed file kept.
  try {
    const { flowsUninstall } = await import("./flows-install.mjs");
    const f = await flowsUninstall(ctx, { hosts: opts.hosts, purgeData: opts.purgeData, force: opts.force, adShared, now: opts.now });
    return f === 0 ? code : code === 1 ? 1 : 2;
  } catch (e) {
    ctx.out(`✗ flow: ${e.message}`);
    return code === 1 ? 1 : 2;
  }
}

async function uninstallLocked(ctx, opts) {
  const { out } = ctx;
  const ledger = readLedger(ctx.root);
  // Who set up what, before this run removes it: ad's own entries mean ad shares the memory.
  const adOwned = Object.values(ledger.hosts).some((h) => h.installedBy === "ad");
  const wanted = opts.hosts?.length ? opts.hosts : null;
  const unknown = (wanted ?? []).filter((id) => !hostById(id));
  if (unknown.length) {
    out(`unknown host: ${unknown.join(", ")}`);
    return 1;
  }
  const ids = (wanted ?? Object.keys(ledger.hosts)).filter((id) => ledger.hosts[id]);
  // What ledger v2 holds before this run (with v1 merged in: a 3.1.0 install may have
  // written it since), for the summary at the end.
  const all = mergeV1(readLedger2(ctx.root), ledger).items;
  const before = all.filter((i) => i.source === "v1");
  // Files ad's writes created (Codex's config.toml): removed at the end when ad's removals leave them blank.
  const createdFiles = new Set([
    ...all.filter((i) => i.fileCreated && i.kind !== "skill-dir" && i.file && (!wanted || wanted.includes(i.host))).map((i) => i.file),
    ...ids.filter((id) => ledger.hosts[id].preBytesSha256 === null && ledger.hosts[id].file).map((id) => ledger.hosts[id].file),
  ]);
  // Items setup wrote (hooks, the marker): removed per item, by content.
  const direct = all.filter((i) => !i.source && (i.kind === "hook" || i.kind === "env" || i.kind === "allow" || i.kind === "skill-dir") && (!wanted || wanted.includes(i.host)));
  // F3 : the opt-in skills index goes with a whole uninstall.
  if (!wanted) {
    const { indexPath } = await import("../hooks/flows-skill-hints.mjs");
    const idx = indexPath(ctx.root);
    if (fs.existsSync(idx)) {
      fs.rmSync(idx, { force: true });
      out(`Removed the flows skills index (${ctx.display(idx)}).`);
    }
  }
  if (!ids.length && !direct.length && !opts.purgeData) {
    out("Nothing to remove: ad's installer didn't set up any host here.");
    return 0;
  }
  let fails = 0;
  // Per item, what really happened: removed, kept (and why), or already gone.
  const outcome = new Map();
  const mcpOf = (id) => before.find((i) => i.host === id && i.kind === "mcp");
  const skillOf = (id, name) => before.find((i) => i.host === id && i.kind === "skill-dir" && i.locator?.name === name);
  for (const id of ids) {
    const host = hostById(id);
    const rec = ledger.hosts[id];
    let msg;
    try {
      msg = rec.driver === "cli" ? await removeCli(ctx, rec) : await removeFile(ctx, host, rec);
    } catch (e) {
      out(`✗ ${host.name}: ${e.message}`);
      if (mcpOf(id)) outcome.set(mcpOf(id).id, { action: "kept", why: e.message });
      fails++;
      continue;
    }
    if (mcpOf(id)) outcome.set(mcpOf(id).id, { action: /gone already/.test(msg) ? "gone" : "removed" });
    try {
      // Skill folders ad published there (P5.7b), when nobody changed them: the host
      // record is their only record, and it goes next.
      for (const r of (await import("./published-skills.mjs")).removePublishedSkills(rec)) {
        if (r.line) out(`· ${host.name}: ${r.line}`);
        const item = skillOf(id, r.name);
        if (item) outcome.set(item.id, { action: r.action, why: r.why });
      }
      delete ledger.hosts[id];
      await writeLedger(ctx.root, ledger);
      out(`✓ ${host.name}: ${msg}`);
    } catch (e) {
      out(`✗ ${host.name}: ${e.message}`);
      fails++;
    }
  }

  // setup's items, one write per settings file. While rules exist, removing tool.before
  // or the marker needs the review token (asked once); the rest goes either way.
  const rulesExist = Boolean(await ctx.rulesExist());
  let tokenAnswer;
  const gate = { rulesExist, token: async () => (tokenAnswer ??= Boolean(await ctx.confirmReview())) };
  const directResults = [];
  const byFile = new Map();
  for (const i of direct) if (i.kind !== "skill-dir") byFile.set(i.file, [...(byFile.get(i.file) ?? []), i]);
  for (const [file, items] of byFile) {
    try {
      // config.toml (Codex's inline hooks, its marker) as text; JSON settings and hooks.json by structure.
      const res = /\.toml$/i.test(String(file)) ? await removeTomlItems(ctx, file, items, gate) : await removeSettingsItems(ctx, file, items, gate);
      directResults.push(...res);
      for (const n of res.notes ?? []) out(`· ${n}`);
    } catch (e) {
      for (const item of items) directResults.push({ item, action: "kept", why: `${ctx.display(file)}: ${e.message}; run uninstall again`, retry: true });
    }
  }
  // Codex's command skills (L3, D20): folders, removed by ad's marker and their content.
  const skillDirs = direct.filter((i) => i.kind === "skill-dir");
  if (skillDirs.length) directResults.push(...(await import("./codex-skills.mjs")).removeCodexSkills(ctx, skillDirs));
  for (const r of directResults) outcome.set(r.item.id, { action: r.action, why: r.why, how: r.how });
  const held = directResults.filter((r) => r.held);
  // The file was the problem (unreadable, busy, not written): those items stay ad's, to try again.
  const retries = directResults.filter((r) => r.retry);
  if (directResults.length) {
    const opened = openLedger2ForWrite(ctx.root);
    if (opened.refuse) out(`· ${opened.refuse}`);
    else {
      // Items kept for what they hold (you had it, you changed it) are the user's now;
      // ones the review gate held, or whose file couldn't be changed, stay ad's.
      for (const r of directResults) {
        if (!r.held && !r.retry) dropItem(opened.ledger, r.item.id);
        const li = r.held && r.created?.length ? opened.ledger.items.find((x) => x.id === r.item.id) : null;
        if (li) li.created = r.created;
      }
      await writeLedger2(ctx.root, opened.ledger);
    }
  }
  // Every host uninstalled here is off: a kept entry that still starts the launcher captures
  // nothing. While rules exist, turning off a host whose tool.before stays lowers that check,
  // so it needs the review token too.
  const off = [...new Set([...ids, ...direct.map((i) => i.host)])];
  const checkStays = new Set(directResults.filter((r) => r.action === "kept" && r.item.kind === "hook" && r.item.locator?.event === "tool.before").map((r) => r.item.host));
  // Also any launcher tool.before still in the settings that the ledger doesn't know of
  // (a ledger moved aside, a copy the user made).
  if (rulesExist) {
    for (const file of new Set([claudeSettingsFile(ctx), codexHooksFile(ctx), codexConfigFile(ctx), ...direct.map((i) => i.file).filter(Boolean)])) {
      try {
        const text = fs.readFileSync(file, "utf8");
        const root = /\.toml$/i.test(file) ? safeToml(text).doc : parseSettings(text).root;
        for (const o of ourHandlers(root?.hooks)) if (o.info.launcher && o.info.event === "tool.before") checkStays.add(o.info.host);
      } catch {
        // not there or unreadable: nothing found in it
      }
    }
  }
  if (fs.existsSync(distsFile(ctx.root))) {
    for (const h of off) {
      if (checkStays.has(h) && rulesExist && !(await gate.token())) {
        out(`· ${hostById(h)?.name ?? h} stays on: rules exist, and turning off its tool.before check needs your review`);
        continue;
      }
      try {
        setHostDisabled(distsFile(ctx.root), h, true);
      } catch (e) {
        out(`· couldn't mark ${h} as uninstalled in ${ctx.display(distsFile(ctx.root))}: ${e.message}`);
      }
    }
  }

  for (const f of createdFiles) {
    try {
      if (fs.statSync(f).isFile() && !fs.readFileSync(f, "utf8").replace(/^\u{FEFF}/u, "").trim()) fs.rmSync(f, { force: true });
    } catch {}
  }
  // No host uses the copied package any more: 3.1.0's launcher and its copies go too.
  if (!Object.keys(ledger.hosts).length && fs.existsSync(path.join(ctx.root, "memory", "bin"))) {
    for (const p of ["pkg", "bin", "current.json"]) fs.rmSync(path.join(ctx.root, "memory", p), { recursive: true, force: true });
    out(`· removed the launcher (${ctx.display(path.join(ctx.root, "memory", "bin", "launch.mjs"))}): an entry you added by hand that starts it stops working`);
  }
  // The stable launcher stays while anything still starts it (Decision 11).
  let launcherRefs = [];
  if (fs.existsSync(launchDir(ctx.root))) {
    launcherRefs = await launcherReferences(ctx, readLedger2(ctx.root).items.map((i) => i.file));
    if (!launcherRefs.length) {
      for (const p of [launchDir(ctx.root), path.join(ctx.root, "memory", "dist")]) {
        try {
          fs.rmSync(p, { recursive: true, force: true });
        } catch (e) {
          out(`· couldn't remove ${ctx.display(p)}: ${e.message}`);
        }
      }
    }
  }
  const removed = ids.length - fails;
  let purgeFailed = false;
  if (opts.purgeData) purgeFailed = Boolean(await purgeData(ctx, adOwned, opts));
  // The summary (L3, Decision 10): what went, what stayed and why, what is still on disk.
  const items = [...before, ...direct];
  const removedItems = items.filter((i) => outcome.get(i.id)?.action === "removed");
  const kept = items.filter((i) => outcome.get(i.id)?.action === "kept").map((item) => ({ item, why: outcome.get(item.id).why, how: outcome.get(item.id).how }));
  for (const line of uninstallReport({ removed: removedItems, kept, left: leftOnDisk(ctx, launcherRefs) }, { display: ctx.display })) out(line);
  if (held.length) out(`Run ${ctx.command("uninstall")} again in your own terminal to remove what the review gate kept.`);
  out(projectBlockNote(ctx, opts.cwd ?? workDir()));
  if (!fails && !purgeFailed && !held.length && !retries.length) return 0;
  return removed > 0 || directResults.some((r) => r.action === "removed") ? 2 : 1;
}

// What uninstall leaves on disk on purpose (your notes stay unless --purge-data).
const LEFT = [
  ["episodic.db", "your memory notes (remove with uninstall --purge-data)"],
  ["projects", "per-project journals and buffers"],
  ["verify", "verification summaries, evidence and settings (remove with uninstall --purge-data)"],
  [path.join("memory", "backups"), "copies of config files from before install changed them"],
  ["hooks", "the hook log and the hooks' small job files"],
  ["recall", "the context recall last sent, per session"],
  ["locks", "lock files"],
  ["projects.json", "the list of projects memory has seen"],
  [path.join("memory", "ledger.json"), "the record of what ad wrote (a later install reads it)"],
  [path.join("memory", "ledger-catalog.json"), "the record of the installed catalog items (the items stay where they are; uninstall --purge-data removes the record)"],
  [path.join("memory", "install-ledger.json"), "the older install record"],
  [path.join("memory", "switch.json"), "the rules check's on/off record"],
];

// Bytes under a folder (bounded: a huge tree is reported as at least what was counted).
function treeBytes(p, budget = { files: 20_000 }) {
  let n = 0;
  let st;
  try {
    st = fs.statSync(p);
  } catch {
    return 0;
  }
  if (st.isFile()) return st.size;
  if (!st.isDirectory()) return 0;
  let names = [];
  try {
    names = fs.readdirSync(p);
  } catch {
    return 0;
  }
  for (const name of names) {
    if (--budget.files < 0) break;
    n += treeBytes(path.join(p, name), budget);
  }
  return n;
}

// What the packs left (packs/stores.mjs uninstallLeftovers: every store, the key, the settings): data, so it stays until --purge-data.
const packLeftWhat = (rel) => {
  const store = PACK_STORES.find((s) => s.rel === rel);
  if (rel === PACK_STATE_REL) return "the packs' transient state: session-start markers, the skill index, the usage log's scratch (removed by uninstall --purge-data)";
  if (store) return `the ${store.pack} pack's ${{ log: "log", records: "records", dir: "copies" }[store.kind]} (remove with uninstall --purge-data)`;
  if (/\.key\.invalid\.\d+$/.test(rel)) return "a copy of an unfinished signing key kept when it was replaced (removed by uninstall --purge-data)";
  return /\.key$/.test(rel) ? "the key that signs the packs' records (removed with them by uninstall --purge-data)" : "the packs' switches (remove with uninstall --purge-data)";
};

function leftOnDisk(ctx, launcherRefs = []) {
  const out = [];
  for (const [rel, what] of LEFT) {
    const p = path.join(ctx.root, rel);
    if (fs.existsSync(p)) out.push({ path: p, bytes: treeBytes(p), what });
  }
  for (const rel of uninstallLeftovers(ctx.root)) {
    const p = path.join(ctx.root, ...rel.split("/"));
    // Already listed as part of a bigger entry above (hooks/ holds the settings' epoch): not twice.
    if (LEFT.some(([l]) => p === path.join(ctx.root, l) || p.startsWith(path.join(ctx.root, l) + path.sep))) continue;
    out.push({ path: p, bytes: treeBytes(p), what: packLeftWhat(rel) });
  }
  if (fs.existsSync(launchDir(ctx.root))) {
    out.push({ path: launchDir(ctx.root), bytes: 0, what: `the launcher, still started by ${launcherRefs.map(ctx.display).join(", ") || "an entry"}` });
    const dist = path.join(ctx.root, "memory", "dist");
    if (fs.existsSync(dist)) out.push({ path: dist, bytes: treeBytes(dist), what: "the copies the launcher runs" });
  }
  return out;
}

async function removeFile(ctx, host, rec) {
  const t = inspect(rec.file);
  if (!t.exists) return "its config is gone already";
  // Unchanged since ad wrote it, and nobody wrote it between ad's writes: put back
  // exactly what was there before.
  if (rec.restorable !== false && sha256(t.bytes) === rec.postBytesSha256) {
    if (rec.preBytesSha256 === null) {
      fs.rmSync(t.realFile, { force: true });
      return "removed (the file didn't exist before)";
    }
    const original = rec.originalBackup && fs.existsSync(rec.originalBackup) ? fs.readFileSync(rec.originalBackup) : null;
    if (original && sha256(original) === rec.preBytesSha256) {
      await writeChecked(t.realFile, original, t.bytes);
      return "restored the file as it was before";
    }
  }
  // Changed since: take out only ad's entry, from text ad can write back unchanged.
  if (!Buffer.from(t.text, "utf8").equals(t.bytes)) throw new Error(`it isn't UTF-8 text any more, so ad can't edit it without changing other bytes; remove ${PRODUCT.mcpServerKey} from ${ctx.display(rec.file)} yourself`);
  const removal = (entry) => (host.driver === "toml" ? planTomlRemove(t.text, { entry, headerAdded: rec.tomlPlacement === "table" }) : planJsonRemove(t.text, { entry }));
  let plan = removal(rec.entry);
  if (plan.action === "edited") {
    // Only --packs differs: still ad's entry. With a pack the user added it stays theirs, less ad's "catalog".
    const current = await fileEntry(host, t.text);
    if (isDeepStrictEqual(withoutPacks(current), withoutPacks(rec.entry))) {
      const theirs = packsOf(current).filter((p) => p !== "catalog" && !packsOf(rec.entry).includes(p));
      if (!theirs.length) plan = removal(current);
      else if (packsOf(current).includes("catalog")) {
        const less = withPacks(current, packsOf(current).filter((p) => p !== "catalog"));
        const kept = host.driver === "toml" ? planTomlAdd(t.text, less, { owned: true }) : planJsonAdd(t.text, less, { owned: true });
        if (kept.text !== undefined) {
          await writeChecked(t.realFile, kept.text, t.bytes);
          throw new Error(`you added --packs ${theirs.join(",")} to ad's entry, so it stays; ad took only catalog out of it`);
        }
      }
    }
  }
  if (plan.action === "absent") return "ad's entry is gone already";
  if (plan.action === "edited") throw new Error(plan.reason);
  if (plan.action === "refuse") throw new Error(`${plan.reason}; remove ${PRODUCT.mcpServerKey} from ${ctx.display(rec.file)} yourself`);
  await writeChecked(t.realFile, plan.text, t.bytes);
  return "removed ad's entry (everything else in the file is kept)";
}

async function removeCli(ctx, rec) {
  const resolved = ctx.resolve("claude");
  if (!resolved) throw new Error(`the claude command isn't on PATH: run \`claude mcp remove --scope user ${PRODUCT.mcpServerKey}\` yourself`);
  await claudeRemove(resolved, ctx.claudeOpts);
  const got = await claudeGet(resolved, null, ctx.claudeOpts);
  if (got.error) throw new Error(got.error);
  if (got.present) throw new Error(`claude mcp get still shows a user-scope ${PRODUCT.mcpServerKey}`);
  return `removed with \`claude mcp remove\`${got.otherScope ? ` (the ${got.otherScope}-scope one you added yourself stays)` : ""}`;
}

async function purgeData(ctx, adOwned, opts) {
  const { out } = ctx;
  const adEntries = adOwned;
  const fullAd = fs.existsSync(path.join(ctx.root, "engine")) || Boolean(ctx.resolve("ad"));
  if ((adEntries || fullAd) && !opts.force) {
    out("Memory data kept: ad itself uses the same memory. Uninstall ad first, or add --force.");
    return 1;
  }
  if (!(await yesToPurge({ question: `This deletes every memory note and everything verification kept (summaries, evidence, settings), and the plan, handoff, map and skill records the packs kept (with their key and settings) and the catalog's copies of installed items with its record of them, in ${ctx.display(ctx.root)}. Delete it?`, yes: opts.yes, ask: ctx.ask, env: ctx.env }))) {
    out("Not confirmed: memory data kept.");
    return 1;
  }
  for (const f of ["episodic.db", "episodic.db-wal", "episodic.db-shm"]) fs.rmSync(path.join(ctx.root, f), { force: true });
  fs.rmSync(path.join(ctx.root, "projects"), { recursive: true, force: true });
  // Verification state and evidence are data too: only here, after the same confirmation.
  fs.rmSync(path.join(ctx.root, "verify"), { recursive: true, force: true });
  // The packs' data: every store, then the key (only when no record is left), and the settings (packs/stores.mjs purgeAll).
  const packs = purgeAll(ctx.root, { key: true, settings: true });
  if (packs.removed.length) out(`The packs' records deleted (${packs.removed.join(", ")}).`);
  if (packs.keyKept === "key gone, records remain") {
    out("Memory notes and verification state deleted.");
    out(`The packs' key is gone and ${packs.recordsLeft} record${packs.recordsLeft === 1 ? "" : "s"} remain (${packs.failed.map((id) => `${id}: ${packs.reasons?.[id] ?? "error"}`).join(", ")}); doctor shows them as integrity failed. Run uninstall --purge-data again.`);
    return 1;
  }
  if (packs.failed.length || packs.keyKept === "records remain") {
    const why = packs.failed.map((id) => `${id} (${packs.reasons?.[id] ?? "error"})`).join(", ") || "a record was written meanwhile";
    out("Memory notes and verification state deleted.");
    out(`The packs' records remain, with their key: could not delete ${why}. Run uninstall --purge-data again.`);
    return 1;
  }
  out("Memory data and verification state deleted.");
  return 0;
}

/* ------------------------------------------------------------------ */
/* status                                                              */
/* ------------------------------------------------------------------ */

export function status(opts = {}) {
  const ctx = opts.ctx ?? makeContext(opts);
  const ledger = readLedger(ctx.root);
  // The newest copy the launcher runs (npx installs); none for a clone.
  const v = currentDist(ctx.root);
  const current = v ? { version: v } : null;
  if (opts.json) {
    ctx.out(JSON.stringify({ version: ctx.version, current, hosts: ledger.hosts }));
    return 0;
  }
  ctx.out(`${PRODUCT.package} ${ctx.version}${current ? ` (installed: ${current.version})` : ""}`);
  const ids = Object.keys(ledger.hosts);
  if (!ids.length) ctx.out("No hosts set up by the installer.");
  for (const id of ids) {
    const r = ledger.hosts[id];
    ctx.out(`  ${(hostById(id)?.name ?? id).padEnd(12)} ${r.driver === "cli" ? "claude mcp (user scope)" : ctx.display(r.file)}  capture ${r.capture}, ${r.version}, by ${r.installedBy}`);
  }
  return 0;
}

/** Install's discovery line for the verify-run command, in each host's typed form. */
export function verifyLine(hostIds) {
  const typed = [...new Set(hostIds)].map((id) => `\`${invocation(id, "verify-run")}\``);
  return `Tip: in a project, ${typed.join(" or ")} checks your diff (picks the right tests, runs them, reports evidence).`;
}

/** The discovery line install prints, or null: only for hosts that have the command, set up now, and only when the engine ships. */
export function verifyInstallLine(plans, { engine }) {
  if (!engine) return null;
  const ids = plans.filter((p) => COMMAND_HOSTS.includes(p.host?.id) && !["manual", "refuse"].includes(p.action)).map((p) => p.host.id);
  return ids.length ? verifyLine(ids) : null;
}
