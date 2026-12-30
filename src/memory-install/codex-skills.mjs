// Codex's command skills (MCP launch plan L3, Decision 20): setup writes
// $CODEX_HOME/skills/<package>-remember|recall|report (SKILL.md, agents/openai.yaml)
// with ad's publish marker (.ad-skill.json: name, version, sha256 of the folder),
// and records each folder as a ledger v2 `skill-dir` item. Uninstall removes a folder
// only when it still carries the marker and nobody changed it (ledger2 removalDecision);
// a folder of that name that isn't ad's, or that the user edited, is never overwritten.
// The verification pack's six skills (verification plan D12) go the same way, beside the
// command skills: ad's marker and sha per folder, an upgrade replaces only ad's unchanged
// folders, uninstall removes only marked ones. Unlike the typed command skills they are
// model-invocable (allow_implicit_invocation: true). The packs' skills (src/packs/skills.mjs) go the same way: the plan pack's router is
// implicit, its typed skills are not.
// Codex also reads ~/.agents/skills: doctor flags a name in both (listed twice).

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { COMMANDS, codexSkillName, invocation, renderCommandSkill } from "./command-skills.mjs";
import { codexHome } from "./setup-codex.mjs";
import { openLedger2ForWrite, removalDecision, upsertItem, writeLedger2 } from "./ledger2.mjs";
import { launcherFile } from "../memory/launch/dists.mjs";
import { VERIFY_PACK_SKILLS, packSource, renderPackSkill } from "./verify-pack.mjs";
import { packSkillSource, packSkills, packSkillsFor, readPackSkill, stampVersion } from "../packs/skills.mjs";
import { PRODUCT } from "../product.mjs";

export const SKILL_MARKER = ".ad-skill.json";

const yamlString = (v) => JSON.stringify(v);
function firstSentence(skillMd) {
  const m = /^description:\s*(.+)$/m.exec(skillMd);
  if (!m) return null;
  let d = m[1].trim();
  try {
    d = JSON.parse(d);
  } catch {
    d = d.replace(/^["']|["']$/g, "");
  }
  return `${String(d).split(". ")[0].replace(/\.$/, "")}.`;
}

/**
 * One pack skill's files for the skills folder: the source files plus agents/openai.yaml (implicit use only for the pack's router).
 * Throws on a Claude Code path in the text (a pack skill names tools by bare names and holds no engine path).
 */
export function renderPackRegistrySkill(skill, { src, version = null }) {
  // (the package's copy arrives stamped; a clone's still has the placeholder)
  const files = readPackSkill(src).map((f) => ({ ...f, text: stampVersion(f.text, version) }));
  for (const f of files) {
    const left = /\$\{CLAUDE_PLUGIN_ROOT\}[^\s`"']*/.exec(f.text);
    if (left) throw new Error(`${skill.name}/${f.path}: "${left[0]}" is a Claude Code path`);
  }
  // Claude Code's tool pre-approval line means nothing here.
  files[0] = { path: "SKILL.md", text: files[0].text.replace(/^allowed-tools:.*\r?\n/m, "") };
  files.push({
    path: "agents/openai.yaml",
    text: ["interface:", `  display_name: ${yamlString(`${PRODUCT.displayName}: ${skill.name}`)}`, `  short_description: ${yamlString(firstSentence(files[0].text) ?? `${PRODUCT.displayName}'s ${skill.name} skill.`)}`, "policy:", `  allow_implicit_invocation: ${skill.router}`, ""].join("\n"),
  });
  return files;
}

export const codexSkillsRoot = (ctx) => path.join(codexHome(ctx), "skills");
const agentsSkillsRoot = (ctx) => path.join(ctx.home, ".agents", "skills");

const sha = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
// One hash for a folder's files (the marker aside): each relative path and its bytes' hash.
export const filesSha = (files) =>
  sha(
    files
      .map((f) => [f.path, sha(Buffer.isBuffer(f.bytes) ? f.bytes : Buffer.from(f.text, "utf8"))])
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([p, h]) => `${p}\n${h}\n`)
      .join(""),
  );

/** The folder's files as they are now (the marker left out; flows passes its own). */
export function readFolder(dir, marker = SKILL_MARKER) {
  const out = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && e.name === marker) continue;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else out.push({ path: r, bytes: fs.readFileSync(path.join(d, e.name)) });
    }
  };
  walk(dir, "");
  return out;
}

function readMarker(dir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, SKILL_MARKER), "utf8"));
    return m && typeof m === "object" ? m : null;
  } catch {
    return null;
  }
}

/** A skill folder as uninstall weighs it: { sha256, marker } (marker: ad's, for this name). */
export function liveSkill(dir, name) {
  if (!fs.existsSync(dir)) return undefined;
  const m = readMarker(dir);
  return { sha256: filesSha(readFolder(dir)), marker: m?.name === name };
}

/** What the user types for a planned skill: the command's `$name`, or the pack skill's own name. */
export const skillLabel = (p) => (p.command ? invocation("codex", p.command) : `$${p.name}`);

/**
 * What setup does with each skill (the command skills, then the verification pack's)
 * → [{ name, dir, action, why?, files?, item?, command | pack }]
 * action: add | update (ad's folder, an older version) | same | keep (not ad's, or changed)
 */
export function planCodexSkills(ctx) {
  const root = codexSkillsRoot(ctx);
  const launcher = launcherFile(ctx.root);
  const src = packSource(ctx.packageRoot);
  const wanted = [
    ...COMMANDS.map((command) => ({ command, name: codexSkillName(command), render: () => renderCommandSkill("codex", command, { version: ctx.version, launcher, command: ctx.command }) })),
    ...(src ? VERIFY_PACK_SKILLS.map((pack) => ({ pack, name: pack, render: () => renderPackSkill(pack, { src, launcher }) })) : []),
    // The packs' own skills (packs/<pack>/index.mjs `skills`): the plan pack's router and typed skills. One that has no source here is left out.
    // (a Claude-only one, plan-review, is left out: Codex has no subagents to run it)
    ...packSkillsFor("codex").flatMap((skill) => {
      const from = packSkillSource(ctx.packageRoot, skill);
      return from ? [{ pack: skill.name, name: skill.name, render: () => renderPackRegistrySkill(skill, { src: from, version: ctx.version }) }] : [];
    }),
  ];
  return wanted.map(({ command, pack, name, render }) => {
    const dir = path.join(root, name);
    const files = render();
    const item = { kind: "skill-dir", file: dir, locator: { name }, value: { sha256: filesSha(files) }, preExisted: false };
    const base = { command, pack, name, dir };
    if (!fs.existsSync(dir)) return { ...base, action: "add", files, item };
    const marker = readMarker(dir);
    const live = filesSha(readFolder(dir));
    // ad wrote it (its marker, this name) and nobody changed it since.
    if (marker?.name !== name) return { ...base, action: "keep", why: "a skill of that name that isn't ad's; left as it is" };
    if (marker.sha256 !== live) return { ...base, action: "keep", why: "you changed it, so it was left as it is" };
    // The same text under an older version's stamp is written again, or doctor calls it old for good.
    if (live === item.value.sha256 && marker.version === ctx.version) return { ...base, action: "same", item };
    return { ...base, action: "update", files, item };
  });
}

/** For install's "finish in a terminal": the skills setup would add or update. */
export function pendingCodexSkills(ctx) {
  try {
    return planCodexSkills(ctx)
      .filter((p) => p.action === "add" || p.action === "update")
      .map((p) => ({ kind: "skill-dir", action: p.action, file: p.dir, skill: skillLabel(p) }));
  } catch (e) {
    return [{ error: e.message }];
  }
}

function writeFolder(dir, files, { name, version, now }) {
  // An update replaces ad's folder whole (planCodexSkills checked it is ad's and unchanged),
  // so a file a newer version dropped doesn't linger and read as the user's change.
  fs.rmSync(dir, { recursive: true, force: true });
  for (const f of files) {
    const dest = path.join(dir, ...f.path.split("/"));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, f.text);
  }
  fs.writeFileSync(path.join(dir, SKILL_MARKER), JSON.stringify({ name, version, sha256: filesSha(files), publishedAt: now.toISOString() }, null, 2) + "\n");
}

/**
 * setup's Codex skills step (run under the ledger lock). → { code, changed }
 * code 2 when a folder couldn't be written; a folder kept as the user's is reported, not an error.
 */
export async function setupCodexSkills(ctx, { dryRun = false, now = new Date() } = {}) {
  const { out } = ctx;
  const plan = planCodexSkills(ctx);
  const label = (p) => `the skill ${skillLabel(p)}`;
  for (const p of plan.filter((x) => x.action === "keep")) out(`· Codex: ${label(p)}: ${ctx.display(p.dir)} is ${p.why}. To use ad's, remove that folder and run ${ctx.command("setup --host codex")} again`);
  if (dryRun) {
    for (const p of plan.filter((x) => x.action === "add" || x.action === "update")) out(`  would ${p.action} ${label(p)} in ${ctx.display(p.dir)}`);
    return { code: 0, changed: false };
  }
  // The skills folder didn't exist before ad's write: uninstall removes it once ad's folders leave it empty.
  const rootCreated = !fs.existsSync(codexSkillsRoot(ctx));
  const done = [];
  let failed = false;
  for (const p of plan) {
    if (p.action !== "add" && p.action !== "update") {
      if (p.action === "same") done.push(p);
      continue;
    }
    try {
      writeFolder(p.dir, p.files, { name: p.name, version: ctx.version, now });
      done.push(p);
      out(`✓ Codex: ${label(p)} ${p.action === "add" ? "added" : "updated"} in ${ctx.display(p.dir)}`);
    } catch (e) {
      failed = true;
      out(`✗ Codex: ${label(p)}: couldn't write ${ctx.display(p.dir)}: ${e.message}`);
    }
  }
  const opened = openLedger2ForWrite(ctx.root);
  if (opened.refuse) {
    out(`✗ ${opened.refuse}`);
    return { code: 2, changed: done.some((p) => p.action !== "same") };
  }
  for (const p of done) upsertItem(opened.ledger, { host: "codex", ...p.item, ...(rootCreated ? { fileCreated: true } : {}), version: ctx.version, now });
  await writeLedger2(ctx.root, opened.ledger);
  return { code: failed ? 2 : 0, changed: done.some((p) => p.action !== "same") };
}

/**
 * Uninstall: each recorded skill folder, removed when it is ad's and unchanged.
 * → [{ item, action: "removed"|"kept"|"gone", why?, how? }] (uninstall's directResults shape)
 */
export function removeCodexSkills(ctx, items) {
  const roots = [codexSkillsRoot(ctx)];
  const results = items.map((item) => {
    const live = liveSkill(item.file, item.locator?.name);
    const d = removalDecision(item, live, { skillRoots: roots });
    if (d.action === "gone") return { item, action: "gone" };
    if (d.action === "keep") return { item, action: "kept", why: d.why, how: `delete the folder ${ctx.display(item.file)}` };
    try {
      fs.rmSync(item.file, { recursive: true, force: true, maxRetries: 3 });
      return { item, action: "removed" };
    } catch (e) {
      return { item, action: "kept", why: `${ctx.display(item.file)}: ${e.message}; run uninstall again`, retry: true };
    }
  });
  if (items.some((i) => i.fileCreated)) {
    try {
      fs.rmdirSync(roots[0]); // only when empty
    } catch {}
  }
  return results;
}

// flows' skill folders carry this marker (src/flows/codex-host.mjs); read by name so this
// module doesn't import flows.
const FLOWS_SKILL_MARKER = ".flows-skill.json";
const flowsSkillNames = (ctx) => {
  try {
    return fs.readdirSync(codexSkillsRoot(ctx)).filter((n) => fs.existsSync(path.join(codexSkillsRoot(ctx), n, FLOWS_SKILL_MARKER)));
  } catch {
    return [];
  }
};

/** Our skill names Codex finds twice (its own folder and ~/.agents/skills): memory's and flows'. */
export function duplicateCodexSkills(ctx) {
  return [...COMMANDS.map(codexSkillName), ...VERIFY_PACK_SKILLS, ...packSkills().map((s) => s.name), ...flowsSkillNames(ctx)].filter((n) => fs.existsSync(path.join(codexSkillsRoot(ctx), n, "SKILL.md")) && fs.existsSync(path.join(agentsSkillsRoot(ctx), n, "SKILL.md")));
}

