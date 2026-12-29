// The library items adopted into the flows packs (plan 12, M2): two new packs, `playbooks` and
// `habits`, all typed only. Goldens and static checks only (evals come in M7). Needs nothing from the
// flows port: it reads the sources and the goldens directly and renders with a small mirror of the
// pack renderer. When the port's src/flows/packs.mjs is present, the mirror is checked against it and
// its own pack checks run too, so the two can't drift.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { RESERVED } from "../scripts/check-flows-personal.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKS = path.join(ROOT, "flows", "packs");
const GOLDEN = path.join(ROOT, "test", "golden", "flows", "packs");
const KINDS = { preset: "presets", workflow: "workflows", skill: "skills" };
const KEYS = ["name", "description", "argument-hint"];
const MENU_CAP = 15; // typed commands per plugin (plan 12, v16.1)

// What each new pack must hold, and the class of every item. The class is always `pack`:
// a typed item of its own plugin. None is model-invocable (that class is memory, verify-change and next only).
const EXPECT = {
  playbooks: { preset: ["adopt-repo", "bake-off", "bearings", "incident", "research", "wrap-up"], workflow: ["commit-ship", "nudge-loop", "recon", "spike"] },
  habits: { workflow: ["backlog-grooming", "competitor-teardown", "layman-debrief", "long-run-continuity", "progress-check", "spend-guard", "stakeholder-message"] },
};
const RENAMED = { session: "bearings", "status-snapshot": "progress-check" };

const parse = (text) => {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text.replace(/\r\n/g, "\n"));
  assert.ok(m, "front matter");
  const front = {};
  for (const line of m[1].split("\n")) {
    const k = /^([\w-]+):\s*(.*)$/.exec(line);
    assert.ok(k, `front matter line: ${line}`);
    front[k[1]] = k[2].startsWith('"') ? JSON.parse(k[2]) : k[2];
  }
  return { front, body: m[2] };
};
const tidy = (s) => s.replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "") + "\n";
const q = (s) => JSON.stringify(String(s));

function load(name) {
  const meta = JSON.parse(fs.readFileSync(path.join(PACKS, name, "pack.json"), "utf8"));
  const items = [];
  for (const [kind, folder] of Object.entries(KINDS)) {
    const d = path.join(PACKS, name, folder);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).filter((x) => x.endsWith(".md")).sort()) {
      const { front, body } = parse(fs.readFileSync(path.join(d, f), "utf8"));
      items.push({ id: f.slice(0, -3), kind, front, body: body.replace(/\r\n/g, "\n"), file: `${folder}/${f}` });
    }
  }
  return { name, ...meta, provenance: meta.items, items };
}

/** The pack renderer's output for one pack: skills/<id>/SKILL.md for every item, all typed only. */
function render(pack) {
  const out = {};
  for (const it of pack.items) {
    const head = ["---", `name: ${it.front.name}`, `description: ${q(it.front.description)}`];
    if (it.front["argument-hint"]) head.push(`argument-hint: ${q(it.front["argument-hint"])}`);
    head.push("disable-model-invocation: true", "---", "");
    out[`skills/${it.front.name}/SKILL.md`] = tidy(head.join("\n") + it.body.replace(/^\n+/, ""));
  }
  return Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
}

/** Compare with a golden file; AD_UPDATE_GOLDEN=1 rewrites it (review the diff before committing). */
function golden(rel, actual) {
  const file = path.join(GOLDEN, rel);
  const text = actual.endsWith("\n") ? actual : `${actual}\n`;
  if (process.env.AD_UPDATE_GOLDEN === "1") {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    return;
  }
  assert.ok(fs.existsSync(file), `missing golden ${rel}; run with AD_UPDATE_GOLDEN=1 and review it`);
  assert.equal(text, fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n"), `golden ${rel} differs (AD_UPDATE_GOLDEN=1 rewrites it)`);
}

const LOADED = Object.fromEntries(Object.keys(EXPECT).map((n) => [n, load(n)]));
const TREES = Object.fromEntries(Object.entries(LOADED).map(([n, p]) => [n, render(p)]));

test("each new pack holds exactly the planned items", () => {
  for (const [name, want] of Object.entries(EXPECT)) {
    const p = LOADED[name];
    assert.equal(p.plugin, `flow-${name}`);
    const got = {};
    for (const it of p.items) (got[it.kind] ??= []).push(it.id);
    for (const k of Object.keys(got)) got[k].sort();
    assert.deepEqual(got, want, name);
  }
});

test("every item has a provenance record: own work, MIT, a source and a note", () => {
  for (const p of Object.values(LOADED)) {
    assert.equal(p.provenance.length, p.items.length, `${p.name}: one record per item`);
    for (const rec of p.provenance) {
      assert.deepEqual(Object.keys(rec).sort(), ["from", "id", "kind", "license", "note", "origin"], rec.id);
      assert.equal(rec.origin, "own", rec.id);
      assert.equal(rec.license, "MIT", rec.id);
      assert.match(rec.from, /^the project's own writing, 2026 \((?:presets|skills|workflows)\/[a-z-]+\)$/, rec.id);
      assert.match(rec.note, /^rewritten in this product's voice/, rec.id);
      assert.ok(p.items.some((it) => it.id === rec.id && it.kind === rec.kind), `${p.name}/${rec.id} has a source file`);
    }
  }
});

test("front matter: allowed keys only, name = file, bounded description, bounded size", () => {
  for (const p of Object.values(LOADED)) {
    for (const it of p.items) {
      const where = `${p.name}/${it.file}`;
      assert.deepEqual(Object.keys(it.front), KEYS, where);
      assert.equal(it.front.name, it.id, where);
      assert.match(it.id, /^[a-z][a-z0-9-]*$/, where);
      assert.ok(it.front.description.length <= 300, `${where}: description ${it.front.description.length} > 300`);
      assert.match(it.front.description, /Typed only\.$/, where);
      assert.ok(it.body.length <= 8000, `${where}: ${it.body.length} > 8000 characters`);
    }
  }
});

test("class: every item is a typed pack item; none is model-invocable, and each plugin stays under the menu cap", () => {
  for (const [name, tree] of Object.entries(TREES)) {
    assert.ok(Object.keys(tree).length <= MENU_CAP, `${name}: ${Object.keys(tree).length} typed commands > ${MENU_CAP}`);
    for (const [file, text] of Object.entries(tree)) {
      const { front } = parse(text);
      assert.equal(front["disable-model-invocation"], "true", `${name}/${file} must be typed only`);
    }
  }
  const all = Object.values(LOADED).flatMap((p) => p.items);
  assert.ok(all.every((it) => it.kind === "preset" || it.kind === "workflow"), "no item is of the self-triggering `skill` kind");
});

test("names: none is a host built-in or memory name; the two renamed items keep their new names", () => {
  const ids = Object.values(LOADED).flatMap((p) => p.items.map((it) => it.id));
  assert.deepEqual(ids.filter((id) => RESERVED.includes(id)), []);
  for (const [old, now] of Object.entries(RENAMED)) {
    assert.ok(!ids.includes(old), `${old} must not be shipped under its old name`);
    assert.ok(ids.includes(now), `${now} is shipped`);
  }
  assert.equal(new Set(ids).size, ids.length, "names are unique across the new packs");
});

test("every item states its defaults and its finish line, asks nothing, and prints (never runs) a push", () => {
  for (const p of Object.values(LOADED)) {
    for (const it of p.items) {
      const where = `${p.name}/${it.id}`;
      assert.match(it.body, /^## Done means$/m, `${where}: Done means`);
      assert.match(it.body, /^## Failure modes$/m, `${where}: Failure modes`);
      assert.match(it.body, /^## Defaults$|^\*\*Not when\*\*/m, `${where}: what to do where a choice is open`);
      assert.doesNotMatch(it.body, /^## Stop and ask$/m, where);
      // `git push` appears only inside a print block
      let inPrint = false;
      for (const line of it.body.split("\n")) {
        if (/^\s*```print\b/.test(line)) inPrint = true;
        else if (/^\s*```/.test(line)) inPrint = false;
        else if (/(?<![\w-])git\s+push(?![\w-])/.test(line)) assert.ok(inPrint, `${where}: git push outside a print block: ${line}`);
      }
      assert.doesNotMatch(it.body, /--no-verify|allow-once/, where);
    }
  }
});

test("goldens: every rendered pack file, the index and the notice", () => {
  for (const [name, tree] of Object.entries(TREES)) {
    for (const [file, text] of Object.entries(tree)) golden(`${name}/${file}`, text);
    golden(`${name}/INDEX`, Object.keys(tree).join("\n"));
    const notice = [
      `agent-daemon-memory flows: the ${name} pack`,
      "Copyright (c) test. MIT License (LICENSE).",
      "Built from https://example.invalid/repo (version 0.0.0). It bundles no code: its skills are Markdown.",
      "",
      "Provenance of each item (written in this product's voice; nothing is copied verbatim from a third party):",
      ...LOADED[name].provenance.map((p) => `- ${p.kind} ${p.id}: ${p.origin === "own" ? "the project's own work" : "adapted from a third-party source"}; from ${p.from}; ${p.license}${p.note ? `; ${p.note}` : ""}`),
    ].join("\n");
    golden(`${name}/NOTICE`, notice);
  }
});

test("goldens, no-workflows leg: the skill-only rendering of every item, with no script or workflow reference", () => {
  for (const [name, tree] of Object.entries(TREES)) {
    for (const [file, text] of Object.entries(tree)) {
      golden(`${name}/no-workflows/${file}`, text);
      const { front } = parse(text);
      assert.ok(!("script" in front) && !("context" in front), `${name}/${file}: a skill-only item carries no script or context key`);
      assert.doesNotMatch(text, /\{\{>|\bworkflow tool\b|enableWorkflows|\bscript:/i, `${name}/${file}: nothing that needs the workflow runtime`);
    }
    assert.ok(!Object.keys(tree).some((f) => f.startsWith("workflows/") || f.endsWith(".js")), `${name}: the tree holds no workflow scripts`);
    golden(`${name}/no-workflows/INDEX`, Object.keys(tree).join("\n"));
    // the fallback leg and the full leg are the same bytes for these items: there is nothing to drop
    for (const f of Object.keys(tree)) {
      assert.equal(fs.readFileSync(path.join(GOLDEN, name, "no-workflows", f), "utf8"), fs.readFileSync(path.join(GOLDEN, name, f), "utf8"), `${name}/${f}`);
    }
  }
});

test("the docs table names every shipped item with its class", () => {
  const doc = fs.readFileSync(path.join(ROOT, "docs", "flows-library.md"), "utf8");
  assert.match(doc, /^## Adopted from the library$/m);
  for (const p of Object.values(LOADED)) for (const it of p.items) assert.ok(doc.includes(`\`${it.id}\``), `docs/flows-library.md names ${it.id}`);
  for (const [old, now] of Object.entries(RENAMED)) assert.ok(doc.includes(`\`${old}\``) && doc.includes(`\`${now}\``), `the ${old} to ${now} mapping is recorded`);
  assert.match(doc, /AD_PRIVATE_DENYLIST/);
});

test("the docs tables cover every library item once: 25 presets, 18 workflows, 21 skills, each with a result and a class", () => {
  const doc = fs.readFileSync(path.join(ROOT, "docs", "flows-library.md"), "utf8").replace(/\r\n/g, "\n");
  const section = (title) => {
    const m = new RegExp(`^### ${title}[^\\n]*\\n([\\s\\S]*?)(?=^#{2,3} )`, "m").exec(doc);
    assert.ok(m, `section ${title}`);
    return m[1].split("\n").filter((l) => /^\|/.test(l) && !/^\|[-| ]+\|$/.test(l)).slice(1);
  };
  const CLASSES = ["model-invocable", "typed", "pack", "reference", "none"];
  for (const [title, count] of [["Presets", 25], ["Workflows", 18], ["Skills", 21]]) {
    const rows = section(title);
    let items = 0;
    for (const row of rows) {
      const cells = row.split("|").slice(1, -1).map((c) => c.trim());
      assert.equal(cells.length, 4, `four columns: ${row}`);
      assert.ok(CLASSES.includes(cells[2]), `${title}: class of "${cells[0]}" is ${cells[2]}`);
      assert.match(cells[1], /^(shipped|already built|covered|never)/, `${title}: result of "${cells[0]}"`);
      if (cells[1].startsWith("never")) assert.equal(cells[2], "none", "a never item has no class");
      if (/^shipped/.test(cells[1])) assert.ok(["pack", "typed"].includes(cells[2]), "a shipped new item is typed or a pack item");
      items += cells[0].startsWith("`") ? cells[0].split(",").length : 1;
    }
    assert.equal(items, count, `${title} table covers ${count} source items`);
  }
});

// The names the flows port already holds (core presets, blocks and the existing packs' items). The new
// packs must not take any of them; the pack checker repeats this against the real tree once the port is in.
const PORTED_NAMES = [
  "build", "iterate", "critique", "parallel", "fix", "project",
  "next", "prove", "plan", "retro", "apply", "undo", "evolve",
  "audit-sweep", "refactor", "tidy", "final-review", "git-accident-recovery", "git-etiquette", "safe-scripted-edits",
  "windows-safe-commands", "worktree-lifecycle", "server-change", "security-advisory-triage", "server-ops-safety",
  "web-app-security-patterns", "ui-build", "figma-page", "preview-share", "ship-it", "docs-update", "session-docs-sync",
];
test("names: none of the new items takes a name the flows port already holds", () => {
  const ids = Object.values(LOADED).flatMap((p) => p.items.map((it) => it.id));
  assert.deepEqual(ids.filter((id) => PORTED_NAMES.includes(id)), []);
  assert.ok(ids.length > 0);
});

test("when the flows port is present: the mirror renderer and the port's own pack checks agree", async (t) => {
  const mod = path.join(ROOT, "src", "flows", "packs.mjs");
  if (!fs.existsSync(mod)) return t.skip("src/flows/packs.mjs is not in this tree yet (lands with the port)");
  const real = await import(pathToFileURL(mod).href);
  for (const name of Object.keys(EXPECT)) {
    const pack = real.loadPack(name);
    assert.deepEqual(real.renderPack(pack), TREES[name], `${name}: renderPack matches the mirror`);
    assert.deepEqual(real.checkPack(pack, real.renderPack(pack), { others: [] }), [], name);
  }
});
