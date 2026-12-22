// `packs project-setup` (reads only) and `packs project-apply` (writes one file): the short block in a
// project's instruction file that says when to use this plugin's tools and skills.
//
//   project-setup [--host claude-code|codex|other] [--file <name>] [--here] [--fresh] [--remove] [--replace] [--json]
//   project-apply <the same options> --expect <hash>
//
// The plan picks the folder and the file, detects what is installed, renders the block from the fixed
// lines (project-block.mjs) and prints the apply line. apply recomputes the plan and writes only when
// its hash is the one that was shown, byte for byte around the block, and never in a read-only or
// plan-only work mode. Nothing read from a project reaches the block, and the output holds none of its
// text: detectors answer yes or no, file names and link targets come from a fixed list, and every
// reason is one of our own sentences. The folder's path, which a project can choose, is printed with
// control, separator and bidi characters escaped, so it stays on its own row.
//
// Imports stay free of npm packages: this is part of the plugin's server/.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { PRODUCT, command } from "../product.mjs";
import { adRoot } from "../ad-root.mjs";
import { writeFileAtomic } from "../atomic-write.mjs";
import { claudeConfigDir, codexHomeDir } from "../env/host-dirs.mjs";
import { gitRoots } from "../hooks/git-root.mjs";
import { neverValid } from "../memory/scope.mjs";
import { scanManaged } from "../memory/managed-blocks.mjs";
import { openContext } from "../wrapup/instr.mjs";
import { effectiveMode } from "../wrapup/config.mjs";
import { modeRecordState, readSessionMode } from "../work-mode-core.mjs";
import { packSettingsView } from "./settings.mjs";
import { mapStatus } from "./map/status.mjs";
import { LINE_IDS, addBlock, eolOf, findBlocks, judgeBlock, readBlock, removeBlock, renderBlock, replaceBlock } from "./project-block.mjs";

export const HOSTS = Object.freeze(["claude-code", "codex", "other"]);
const CLAUDE_FILES = ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"];
const AGENTS_FILES = ["AGENTS.md", ".claude/AGENTS.md"];
const FILES = { "claude-code": [...CLAUDE_FILES, ...AGENTS_FILES], codex: ["AGENTS.override.md", "AGENTS.md"] };
/** What --file may name. */
const NAMABLE = { "claude-code": [...CLAUDE_FILES, "AGENTS.md"], codex: FILES.codex };
/** The only files a link may lead to. */
const INSTRUCTION_FILES = new Set([...CLAUDE_FILES, ...AGENTS_FILES, ...FILES.codex]);
const MAX_BYTES = 512 * 1024;
const MAX_IMPORT_CHARS = 1024; // longer than any real path
const MAX_IMPORTS = 200;
const CODEX_DOC_BYTES = 32 * 1024; // Codex's project_doc_max_bytes default

/* ------------------------------------------------------------------ */
/* Files                                                                */
/* ------------------------------------------------------------------ */

const within = (dir, p) => {
  const rel = path.relative(dir, p);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
};
const realOr = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};

const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const escaped = (c) => c.split("").map((u) => `\\u${u.charCodeAt(0).toString(16).padStart(4, "0")}`).join("");
const printable = (s) => String(s).replace(HIDDEN, escaped);

const sameFile = (a, b) => {
  try {
    const [x, y] = [a, b].map((p) => fs.statSync(p, { bigint: true }));
    return x.dev === y.dev && x.ino === y.ino;
  } catch {
    return false;
  }
};

const USER_WIDE = "this is in your own Claude Code or Codex setup, so it would apply to every project";

/** Is the folder one of the user's own host folders, or in one; or the file one of their instruction files? */
function userWide(dir, file, { env, home }) {
  const claude = [claudeConfigDir({ env, home }), path.join(home, ".claude")];
  const codex = [codexHomeDir({ env, home }), path.join(home, ".codex")];
  for (let d = dir; ; d = path.dirname(d)) {
    if ([...claude, ...codex].some((g) => sameFile(g, d))) return true;
    if (path.dirname(d) === d) break;
  }
  if (!file) return false;
  const theirs = [...claude.map((d) => [d, "CLAUDE.md"]), ...codex.flatMap((d) => [[d, "AGENTS.md"], [d, "AGENTS.override.md"]])];
  return theirs.some(([d, n]) => path.join(realOr(d), n) === file.real || sameFile(path.join(d, n), file.real));
}

/** One candidate file of the project folder → { name, abs, real, exists, linkTo, text, refused }. */
function openFile(dir, name) {
  const abs = path.join(dir, ...name.split("/"));
  const f = { name, abs, real: abs, exists: false, linkTo: null, text: "", refused: null };
  const no = (why) => Object.assign(f, { refused: why });
  try {
    fs.lstatSync(abs);
  } catch (e) {
    if (e.code !== "ENOENT") return no("it can't be read");
    const parent = path.dirname(abs);
    return parent !== dir && fs.existsSync(parent) && !within(dir, realOr(parent)) ? no("its folder is a link that leaves the project") : f;
  }
  f.exists = true;
  try {
    f.real = fs.realpathSync(abs);
  } catch {
    return no("it is a broken link");
  }
  if (!within(dir, f.real)) return no("it is a link that leaves the project");
  const rel = path.relative(dir, f.real).split(path.sep).join("/");
  // The project made the link: anything else (settings, a script, any other file) is not ours to append to.
  if (rel !== name) {
    if (!INSTRUCTION_FILES.has(rel)) return no("it is a link to a file that is not one of this folder's instruction files");
    f.linkTo = rel;
  }
  try {
    const st = fs.statSync(f.real);
    if (!st.isFile()) return no("it is not a regular file");
    if (st.size > MAX_BYTES) return no("it is over 512 KiB");
    f.text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(f.real));
  } catch (e) {
    return no(e instanceof TypeError ? "it is not UTF-8 text" : "it can't be read");
  }
  return f.text.includes("\0") ? no("it is not UTF-8 text") : f;
}

/** The text without fenced and inline code, in one pass: a long run of ` or ~ costs no more than any other. */
function outsideCode(text) {
  let fence = null;
  const kept = text.split("\n").filter((line) => {
    if (fence) {
      const c = /^\s{0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (c && c[1][0] === fence[0] && c[1].length >= fence.length) fence = null;
      return false;
    }
    fence = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? null;
    return !fence;
  });
  return kept.join("\n").replace(/`[^`\n]*`/g, " ");
}

/** The files a Claude file imports with @path, code left out. */
function importsOf(file) {
  const named = new Set();
  for (const [, token] of outsideCode(file.text).matchAll(/(?:^|\s)@([^\s`]+)/g)) {
    // Punctuation after a path is the sentence's. Trimmed by hand: a regex for it is quadratic.
    let end = token.length;
    while (end && ".,;:)]".includes(token[end - 1])) end--;
    if (end && end <= MAX_IMPORT_CHARS && token[0] !== "~") named.add(token.slice(0, end));
    if (named.size === MAX_IMPORTS) break;
  }
  return [...named].map((p) => realOr(path.resolve(path.dirname(file.abs), p)));
}

/** The files the host reads in this folder. Claude Code reads AGENTS.md only with no CLAUDE file, or through an import. */
function loadedFiles(host, files) {
  const there = files.filter((f) => f.exists);
  if (host === "codex") {
    const override = there.find((f) => f.name === "AGENTS.override.md");
    return override ? [override] : there;
  }
  const claude = there.filter((f) => CLAUDE_FILES.includes(f.name));
  if (!claude.length) return there;
  const reached = new Set([...claude.map((f) => f.real), ...claude.flatMap(importsOf)]);
  return there.filter((f) => CLAUDE_FILES.includes(f.name) || reached.has(f.real));
}

const hasBlock = (f) => !f.refused && f.exists && (({ blocks, problem }) => blocks.length > 0 || problem !== null)(findBlocks(f.text));
const oncePerFile = (list) => list.filter((f, i) => list.findIndex((g) => g.real === f.real) === i);

/** Is CLAUDE.local.md named by this project's own ignore files? (The user's global excludes aren't read.) */
function ignoresLocal(dir) {
  const roots = gitRoots(dir);
  const files = [path.join(dir, ".gitignore"), ...(roots ? [path.join(roots.top, ".gitignore"), path.join(roots.main, ".git", "info", "exclude")] : [])];
  return files.some((f) => {
    try {
      return /^[ \t]*(?:\*\*\/|\/)?(?:CLAUDE\.local\.md|\*\.local\.md)[ \t]*\r?$/m.test(fs.readFileSync(f, "utf8"));
    } catch {
      return false;
    }
  });
}

/* ------------------------------------------------------------------ */
/* What is installed                                                    */
/* ------------------------------------------------------------------ */

const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};

/** The Claude Code plugin's folder when this copy is its server/, else null. */
function ownPluginRoot() {
  const server = fileURLToPath(new URL("../../", import.meta.url));
  const root = path.dirname(server);
  return path.basename(server) === "server" && fs.existsSync(path.join(root, ".claude-plugin", "plugin.json")) ? root : null;
}

/** The folders whose skills a session on this host can use. */
function skillFolders(host, { env, home }) {
  if (host === "codex") return [path.join(codexHomeDir({ env, home }), "skills")];
  if (host !== "claude-code") return [];
  const dir = claudeConfigDir({ env, home });
  const out = [path.join(dir, "skills")];
  const own = ownPluginRoot();
  if (own) out.push(path.join(own, "skills"));
  const off = readJson(path.join(dir, "settings.json"))?.enabledPlugins ?? {};
  for (const [id, records] of Object.entries(readJson(path.join(dir, "plugins", "installed_plugins.json"))?.plugins ?? {})) {
    if (!id.startsWith(`${PRODUCT.plugin}@`) || off[id] === false) continue;
    for (const r of [records].flat()) if (typeof r?.installPath === "string") out.push(path.join(r.installPath, "skills"));
  }
  return out;
}

/** → { ids (lines this machine has something for), leftOut: [{id, why}] }. */
function detect(dir, { env, home, host }) {
  const view = Object.fromEntries(packSettingsView({ env }).map((s) => [s.key, s.value]));
  const packs = view["packs.enabled"] !== "off";
  const folders = skillFolders(host, { env, home });
  const skill = (name) => (folders.some((d) => fs.existsSync(path.join(d, name, "SKILL.md"))) ? null : `no ${name} skill here`);
  // Each returns null when the line is on, else why it is left out.
  const why = {
    handoff: () => (!packs ? "packs are off" : view["handoff.draft"] === "off" && view["handoff.inject"] === "off" ? "handoff is off" : null),
    map: () => (!packs ? "packs are off" : mapStatus({ cwd: dir, env, root: adRoot({ env }) }).state === "accepted" ? null : "no accepted project map"),
    plan: () => (!packs ? "packs are off" : view["plan.gate"] === "off" ? "the plan gate is off" : skill("plan-change")),
    catalog: () => (!packs ? "packs are off" : skill("catalog-guide")),
    "catalog-own": () => (!packs ? "packs are off" : skill("catalog-guide")),
    verify: () => skill("verify-change"),
    "wrap-up": () => (effectiveMode({ env }) === "off" ? "wrap-up is off" : null),
  };
  const ids = ["search", "correct", "owner"];
  const leftOut = [];
  for (const [id, check] of Object.entries(why)) {
    let reason;
    try {
      reason = check();
    } catch {
      reason = "its setting could not be read";
    }
    if (reason) leftOut.push({ id, why: reason });
    else ids.push(id);
  }
  return { ids: LINE_IDS.filter((i) => ids.includes(i)), leftOut };
}

/* ------------------------------------------------------------------ */
/* The plan                                                             */
/* ------------------------------------------------------------------ */

/**
 * What `project-apply` would do here. Reads only.
 * → { host, refused, state, action: "add"|"replace"|"remove"|"print"|"none", file, ids, leftOut,
 *     extra, notes, warnings, block, next (the file's new text), expect }
 */
export function planProjectSetup({ cwd = process.cwd(), env = process.env, home = os.homedir(), host = "claude-code", file = null, here = false, fresh = false, remove = false, replace = false } = {}) {
  const plan = { host, refused: null, state: null, action: "none", file: null, ids: [], leftOut: [], extra: [], notes: [], warnings: [], block: null, next: null, expect: null, elsewhere: false, ask: false };
  if (host === "other") {
    const found = detect(realOr(cwd), { env, home, host });
    return Object.assign(plan, found, { action: "print", block: renderBlock(found.ids) });
  }
  const session = realOr(cwd);
  const names = FILES[host];
  let dir = here ? session : (gitRoots(session)?.top ?? session);
  // A subfolder that was set up on its own keeps being the one that is updated.
  if (!here && !file && session !== dir && names.some((n) => hasBlock(openFile(session, n)))) dir = session;
  const never = neverValid(dir, { env, home });
  if (never) return Object.assign(plan, { refused: `this folder can't hold project setup: it is ${never}` });

  const found = detect(dir, { env, home, host });
  plan.leftOut = found.leftOut;
  plan.ids = found.ids;
  const refuse = (why) => Object.assign(plan, { refused: why, block: renderBlock(found.ids) });
  if (userWide(dir, null, { env, home })) return refuse(USER_WIDE);

  const files = names.map((n) => openFile(dir, n));
  const get = (n) => files.find((f) => f.name === n);
  const loaded = loadedFiles(host, files);
  // Removing looks everywhere; anything else only at what the host reads.
  const holders = oncePerFile((remove ? files : loaded).filter(hasBlock));
  let target;
  if (file) {
    target = get(file);
    // A block in a file the host doesn't read would do nothing (removing one from there is fine).
    if (!remove && file === "AGENTS.md" && host === "claude-code" && !loaded.includes(target) && files.some((f) => f.exists && CLAUDE_FILES.includes(f.name)))
      return refuse("Claude Code doesn't read AGENTS.md here (no CLAUDE file imports it), so a block there would do nothing");
    if (!remove && file === "AGENTS.md" && host === "codex" && get("AGENTS.override.md").exists) return refuse("Codex reads AGENTS.override.md in place of AGENTS.md here, so a block in AGENTS.md would do nothing");
    const other = holders.find((h) => h.real !== target.real);
    if (!remove && other && !hasBlock(target)) {
      plan.notes.push(`already set up in ${other.name}: no second copy is added`);
      target = other;
      plan.elsewhere = true;
    }
  } else if (holders.length > 1) return refuse(`${holders.map((h) => h.name).join(" and ")} both hold the block: name one with --file`);
  else if (holders.length) target = holders[0];
  else if (host === "codex") target = get("AGENTS.override.md").exists ? get("AGENTS.override.md") : get("AGENTS.md");
  else target = get("CLAUDE.md").exists ? get("CLAUDE.md") : get(".claude/CLAUDE.md").exists ? get(".claude/CLAUDE.md") : get("CLAUDE.md");

  // A refused link's destination is the project's own text: it isn't reported.
  plan.file = { name: target.name, abs: target.abs, real: target.refused ? target.abs : target.real, exists: target.exists, linkTo: target.linkTo };
  if (userWide(dir, target, { env, home })) return refuse(USER_WIDE);
  if (target.refused) return refuse(`${target.name}: ${target.refused}`);
  if (target.linkTo) plan.notes.push(`${target.name} is a link to ${target.linkTo}: that file is the one changed`);

  const text = target.text;
  const { spans } = scanManaged(text);
  const ad = spans.filter((s) => s.kinds.some((k) => k !== "memory"));
  if (ad.some((s) => s.end === Infinity && !s.kinds.includes("memory"))) return refuse(`${target.name}: an ad block in it is never closed, so nothing can be added safely`);
  if (ad.some((s) => s.kinds.includes("memory"))) return refuse(`${target.name}: this block and an ad block sit inside each other; fix the file first`);
  const { blocks, problem } = findBlocks(text);
  if (problem === "twice") return refuse(`${target.name} holds two of these blocks (or two start markers); fix the file first`);
  if (problem) return refuse(`${target.name}: one of the block's two markers is missing; fix the file first`);
  if (/^<<<<<<< /m.test(text) && /^>>>>>>> /m.test(text)) return refuse(`${target.name} has unresolved merge markers: finish the merge first`);

  const eol = eolOf(text);
  const block = blocks[0] ?? null;
  if (block) {
    const read = readBlock(block);
    const judged = judgeBlock(read, found.ids, { fresh });
    Object.assign(plan, { state: judged.state, ids: judged.ids, extra: judged.extra });
    if (plan.elsewhere) plan.extra = [];
    else {
      if ((read.edited || read.foreign > 0) && (remove || judged.state === "edited")) {
        const n = read.foreign;
        const what = n ? `${n} line${n === 1 ? "" : "s"} between the markers ${n === 1 ? "is" : "are"} not from this plugin's template` : "the block was changed by hand";
        plan.notes.push(`${what}: replacing or removing the block loses ${n > 1 ? "them" : "that"}`);
        // The user's own words: nothing drops them until they have said so (--replace).
        plan.ask = !replace;
      }
      if (!remove && (judged.state === "outdated" || judged.state === "edited")) plan.block = renderBlock(judged.ids);
      if (!plan.ask && (remove || plan.block)) {
        plan.action = remove ? "remove" : "replace";
        plan.next = remove ? removeBlock(text, block) : replaceBlock(text, block, renderBlock(judged.ids, { eol }));
      }
    }
  } else {
    plan.state = "absent";
    if (remove) {
      plan.notes.push("there is no block here: nothing to remove");
    } else {
      const open = openContext(text);
      if (open) return refuse(`${target.name}: ${open}, so a block added at the end would do nothing`);
      plan.action = "add";
      plan.block = renderBlock(found.ids);
      let base = text;
      // Claude Code stops reading AGENTS.md by itself once a CLAUDE file exists: a first one imports it.
      // A committed CLAUDE.md is judged without CLAUDE.local.md, which teammates don't have.
      const hiding = target.name === "CLAUDE.local.md" ? CLAUDE_FILES : ["CLAUDE.md", ".claude/CLAUDE.md"];
      const agents = AGENTS_FILES.filter((n) => get(n)?.exists);
      if (host === "claude-code" && !target.exists && hiding.includes(target.name) && !hiding.some((n) => get(n).exists) && agents.length) {
        // Claude Code resolves an import from the folder of the file that holds it.
        base = `${agents.map((n) => `@${path.posix.relative(path.posix.dirname(target.name), n)}`).join("\n")}\n`;
        plan.notes.push("the first line imports this project's AGENTS.md: without it Claude Code would stop reading it once this file exists. An AGENTS.md in a subfolder or a parent folder needs a CLAUDE.md that names it");
      }
      plan.next = addBlock(base, renderBlock(found.ids, { eol }), eol);
      if (target.name === "CLAUDE.local.md" && !ignoresLocal(dir)) plan.notes.push("CLAUDE.local.md is not listed in this project's .gitignore: unless your global git ignore has it, it can be committed");
    }
  }
  if (plan.next !== null) {
    plan.expect = createHash("sha256").update(`${target.real}\0${target.exists ? text : "\0new"}\0${plan.next}`).digest("hex").slice(0, 12);
    const end = findBlocks(plan.next).blocks[0]?.end;
    if (host === "codex" && end !== undefined && Buffer.byteLength(plan.next.slice(0, end)) > CODEX_DOC_BYTES)
      plan.warnings.push("Codex reads 32 KiB of project instructions by default, and the block ends past that, so it would not be loaded: move it higher or raise project_doc_max_bytes");
  }
  return plan;
}

/** For doctor and uninstall: { state, file, reason } of this folder's block, or null when there is no project here. */
export function projectBlockStatus({ cwd = process.cwd(), env = process.env, home = os.homedir(), host = "claude-code" } = {}) {
  const session = realOr(cwd);
  const dir = gitRoots(session)?.top ?? session;
  if (neverValid(dir, { env, home }) || userWide(dir, null, { env, home })) return null;
  const p = planProjectSetup({ cwd, env, home, host });
  return { state: p.refused ? "refused" : p.state, file: p.file?.name ?? null, reason: p.refused };
}

/* ------------------------------------------------------------------ */
/* Output and the write                                                 */
/* ------------------------------------------------------------------ */

const program = (verb) => {
  const own = ownPluginRoot();
  return own ? `node "${path.join(own, "server", "packs.mjs").replace(/\\/g, "/")}" ${verb}` : command(`packs ${verb}`);
};

const optionsOf = (o) =>
  [o.host && o.host !== "claude-code" ? `--host ${o.host}` : "", o.file ? `--file ${o.file}` : "", ...["here", "fresh", "remove", "replace"].map((k) => (o[k] ? `--${k}` : ""))].filter(Boolean);

function doLine(p, o) {
  if (p.refused) return "tell the user the reason. No edit; they can place the block themselves.";
  if (p.action === "print") return "give the user this block to paste. Nothing is checked or written for this host.";
  if (p.action === "add") return "show the user this block, then run the apply line. Don't edit the file yourself and don't change the block.";
  if (p.action === "replace") return "show the user this block (it replaces the one in the file), then run the apply line. Don't edit the file yourself.";
  if (p.action === "remove") return "run the apply line: it takes out the block and nothing else. Then say the plugin stays installed.";
  if (p.elsewhere) return `say it is already set up in ${p.file.name}. No edit.`;
  if (p.ask && o.remove) return "removing the block also drops what was added or changed in it. Tell the user and ask: keep it (the default, do nothing) or remove it all (run this command again with --replace added).";
  if (p.state === "newer") return "a newer version of the plugin wrote this block: tell the user to upgrade the plugin. No edit.";
  if (o.remove) return "say there is nothing to remove. No edit.";
  if (p.state === "edited") return "the block was changed by hand. Tell the user what differs from this one and ask: keep it (the default, do nothing) or replace it (run this command again with --replace).";
  return "say it is already set up and up to date. No edit.";
}

/** The plan as the agent reads it. */
export function renderPlan(p, o = {}, env = process.env) {
  const out = [`project setup (reads only; nothing is written)`];
  // The apply line is ours and is run as printed; every other row is escaped.
  const row = (k, v) => out.push(`${`${k}:`.padEnd(10)}${k === "apply" ? v : printable(v)}`);
  if (p.file) row("file", `${p.file.abs} (${p.file.exists ? "exists" : "new"})`);
  if (p.refused) row("refused", p.refused);
  if (p.state) row("state", p.state);
  if (p.ids.length && !p.refused) row("lines", p.ids.join(", "));
  const leftOut = p.leftOut.filter((l) => !p.ids.includes(l.id));
  if (leftOut.length && !p.refused) row("left out", leftOut.map((l) => `${l.id} (${l.why})`).join(", "));
  if (p.extra.length && !o.fresh && !o.remove) out.push(`not found here: ${p.extra.join(", ")}. Teammates may have these, so they are kept; to drop them, run this again with --fresh.`);
  for (const n of p.notes) row("note", n);
  for (const w of p.warnings) row("warning", w);
  row("do", doLine(p, o));
  if (p.expect) row("apply", `${program("project-apply")} ${[...optionsOf(o), `--expect ${p.expect}`].join(" ")}`);
  if (env.AD_TOOL_SHELL !== "1" && p.host !== "other" && !p.refused && !o.remove)
    row("setup", `Optional: \`${command("setup")}\` in your own terminal lets the review tell you from your agent and adds the check that runs your rules before a tool call. Restart the session afterwards.`);
  if (p.block) out.push("block:", p.block);
  return out.join("\n");
}

/** Write what the plan says, only if it is still the plan that was shown. → { code, message } */
export async function applyProjectSetup(options, expect) {
  const env = options.env ?? process.env;
  const p = planProjectSetup(options);
  const no = (message) => ({ code: 1, message: printable(message) });
  if (p.refused) return no(`nothing was written: ${p.refused}`);
  if (p.next === null) return no(`nothing was written: there is nothing to change (state: ${p.state})`);
  if (p.expect !== expect) return no("nothing was written: the file or what is installed changed since the plan. Run project-setup again");
  const root = adRoot({ env });
  const session = env.CLAUDE_CODE_SESSION_ID || null;
  if (session && modeRecordState(session, { root }) === "corrupt") return no("nothing was written: this session's work mode can't be read, so it counts as read-only");
  const held = readSessionMode(options.cwd ?? process.cwd(), { root, session }).modes.find((m) => m === "read-only" || m === "plan-only");
  if (held) return no(`nothing was written: work mode ${held} is on for this session`);
  try {
    fs.mkdirSync(path.dirname(p.file.real), { recursive: true });
    await writeFileAtomic(p.file.real, p.next);
  } catch (e) {
    return no(`nothing was written: ${p.file.name} could not be replaced (${e?.code ?? "error"})`);
  }
  const done = { add: "added the block to", replace: "replaced the block in", remove: "took the block out of" }[p.action];
  return { code: 0, message: printable(`done: ${done} ${p.file.real}. Nothing else in the file changed. It takes effect in the next session.`) };
}

const USAGE = "usage: packs project-setup [--host claude-code|codex|other] [--file <name>] [--here] [--fresh] [--remove] [--replace] [--json]\n       packs project-apply <the same options> --expect <hash>   (project-setup prints the line)";

function parseArgs(argv, apply) {
  const o = { host: "claude-code", file: null, here: false, fresh: false, remove: false, replace: false, json: false, expect: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const flag = /^--(here|fresh|remove|replace|json)$/.exec(a)?.[1];
    if (flag && !(flag === "json" && apply)) o[flag] = true;
    else if (a === "--host") o.host = argv[++i];
    else if (a === "--file") o.file = argv[++i];
    else if (a === "--expect" && apply) o.expect = argv[++i];
    else return null;
  }
  if (!HOSTS.includes(o.host)) return null;
  if (o.file !== null && !NAMABLE[o.host]?.includes(o.file)) return null;
  if (apply && (!/^[0-9a-f]{12}$/.test(o.expect ?? "") || o.host === "other")) return null;
  return o;
}

export async function projectSetupMain(verb, argv, { out, err, env = process.env, cwd = process.cwd(), home = os.homedir() }) {
  const apply = verb === "project-apply";
  const o = parseArgs(argv, apply);
  if (!o) {
    err(USAGE);
    return 2;
  }
  const { json, expect, ...options } = o;
  if (apply) {
    const r = await applyProjectSetup({ ...options, cwd, env, home }, expect);
    (r.code ? err : out)(r.message);
    return r.code;
  }
  const p = planProjectSetup({ ...options, cwd, env, home });
  if (json) {
    const { next, ...shown } = p;
    // The same values, with what a JSON string leaves raw escaped too (the layout's own newlines stay).
    out(JSON.stringify(shown, null, 2).replace(HIDDEN, (c) => (c === "\n" ? c : escaped(c))));
  } else out(renderPlan(p, options, env));
  return p.refused ? 1 : 0;
}
