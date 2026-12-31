// Canary renders: one invented item of every kind, rendered for every host that gets a form of it,
// byte for byte against its golden under test/golden/catalog/. A change to a renderer shows here as
// a diff to read (AD_UPDATE_GOLDEN=1 rewrites them).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getAnswer } from "../src/catalog/runtime/answers.mjs";
import { doctorRows, doctorText } from "../src/catalog/runtime/doctor.mjs";
import { renderInstall } from "../src/catalog/runtime/files.mjs";
import { commandForm, HOSTS } from "../src/catalog/runtime/hosts.mjs";
import { applyInstall, planInstall, planLines } from "../src/catalog/runtime/install.mjs";
import { refFor } from "../src/catalog/runtime/installed.mjs";
import { loadIndex } from "../src/catalog/runtime/index.mjs";
import { lookup } from "../src/catalog/runtime/serve.mjs";
import { planUse } from "../src/catalog/runtime/use.mjs";
import { markerFor } from "../src/catalog/runtime/write.mjs";
import { ownVersion } from "../src/memory/own-version.mjs";
import { assertGolden } from "../testkit/golden.mjs";
import { world } from "../testkit/catalog-install.mjs";
import { builtData, wordItem } from "../testkit/catalog-serve.mjs";
import { makeBundle } from "../testkit/catalog-tree.mjs";

const HOST_IDS = Object.keys(HOSTS);
const LIVE = HOST_IDS.filter((h) => HOSTS[h].live);
const [FIRST, SECOND] = LIVE;
const GOLDENS = fileURLToPath(new URL("golden/catalog/", import.meta.url));
const seen = [];

/** An item of `kind`; `front` adds front-matter lines, where an agent's tool list and model sit. */
const of = (kind, id, body, { refs = {}, front = {}, ...over } = {}) => {
  const item = wordItem(id, { kind, body, ...over });
  const lines = Object.entries(front).map(([k, v]) => `${k}: ${v}\n`).join("");
  return { ...item, md: item.md.replace("\n---\n", `\n${lines}---\n`), refs };
};

const WALK = "# Orchard walk\n\n## Steps\n\nCount first with <<item:orchard-check>>, then <<shipped:verify-change>>.\n\n```text\n<<item:orchard-check>>\n```";
const ITEMS = () => [
  wordItem("orchard-check", { body: "# Orchard check\n\n## Steps\n\nCount the crates, then <<shipped:verify-change>>." }),
  wordItem("crate-count", { delivery: "listed", body: "# Crate count\n\n## Steps\n\nWeigh one empty crate." }),
  of("skill", "basket-sort", "# Basket sort\n\n## Steps\n\nSort by label.\n\n## Variants\n\n| Stack | Read |\n|---|---|\n| django | references/stack-django.md |", { refs: { "stack-django": "# Django\n\nRead when: the project uses Django.\n" } }),
  of("workflow", "orchard-walk", WALK),
  of("preset", "orchard-preset", "# Orchard preset\n\n## Steps\n\nPick the rows to walk."),
  of("agent", "crate-refuter", "# Crate refuter\n\n## Role\n\nTries to refute one count.\n\n## Rules\n\n- Read only.", { needs: ["subagents"], front: { tools: "Read, Grep", model: "inherit" } }),
  of("rule", "crate-rule", "# Crate rule\n\n## Rule\n\nNever stack wet crates."),
  of("template", "basket-note", "# Basket note {basket}\n\n## Fill in\n\nThe count of {basket}."),
  of("learning", "crate-lessons", "# Crate lessons\n\n## Lessons\n\n| When | Symptom | Cause | Fix | Not when |\n|---|---|---|---|---|\n| weighing | totals drift | wet crates | dry them first | the crates are sealed |", { parent: "orchard-check" }),
  of("reference", "label-sheet", "# Label sheet\n\nRead when: two labels differ.", { parent: "orchard-check" }),
  of("reference", "loose-sheet", "# Loose sheet\n\nRead when: nothing else fits."),
];
const BUNDLE = makeBundle("orchard-set", ["orchard-check", "orchard-walk", "basket-note", "crate-rule"]);

function golden(name, actual) {
  seen.push(name);
  assertGolden(`catalog/${name}`, actual);
}
const folder = (files) => files.map((f) => `==> ${f.path} <==\n${f.text}`).join("");

function setup(t, { version = "9.9.9" } = {}) {
  const w = world(t);
  const data = builtData(t, ITEMS(), { version, bundles: [BUNDLE] });
  const index = loadIndex(data, { version });
  const item = (id) => {
    const { row } = lookup(index, id);
    return { row, record: index.item(id) };
  };
  return { w, data, index, item, ctx: () => w.ctx(data, { version }) };
}

test("skills, workflows, presets and agents as each host reads them", (t) => {
  const { item } = setup(t);
  const skill = (id, host, over) => folder(renderInstall(item(id), { form: "skill", host, ...over }));
  for (const host of LIVE) {
    golden(`skill-typed.${host}.md`, skill("orchard-check", host));
    golden(`skill-listed.${host}.md`, skill("crate-count", host, { listed: true }));
    golden(`skill-stack.${host}.md`, skill("basket-sort", host));
    golden(`preset.${host}.md`, skill("orchard-preset", host));
  }
  for (const host of HOST_IDS) {
    golden(`workflow.${host}.md`, skill("orchard-walk", host));
    golden(`agent.${host}.md`, folder(renderInstall(item("crate-refuter"), { form: "agent", host })));
  }
});

test("a rule as a file, as the printed lines and as a host without installs reads it", (t) => {
  const { ctx, index } = setup(t);
  const use = (req) => {
    const plan = planUse(ctx(), { ids: ["crate-rule"], ...req });
    assert.deepEqual(plan.refusals, []);
    return plan;
  };
  golden("rule.file.md", folder(use({ out: "docs/rules/crate-rule.md" }).actions.map((a) => ({ path: a.rel, text: a.text }))));
  for (const host of LIVE) golden(`rule.${host}.md`, use({ print: true, host }).print);
  golden("rule.other-hosts.md", getAnswer(index, { id: "crate-rule" }));
});

test("templates, lessons, references and the plans that write them", (t) => {
  const { ctx } = setup(t);
  const plan = (req) => {
    const p = planInstall(ctx(), req);
    assert.deepEqual(p.refusals, []);
    return p;
  };
  // The folder of a project's lessons is named after its path, which differs by machine.
  const files = (p, id) => folder(p.actions.find((a) => a.id === id).files).replace(/catalog-outbox\/[^/]+\//, "catalog-outbox/<project>/");
  golden("template.md", files(plan({ ids: ["basket-note"] }), "basket-note"));
  const withParent = plan({ ids: ["orchard-check", "crate-lessons", "label-sheet"] });
  golden("learning.attached.md", files(withParent, "crate-lessons"));
  golden("reference.attached.md", files(withParent, "label-sheet"));
  golden("learning.outbox.md", files(plan({ ids: ["crate-lessons"] }), "crate-lessons"));
  golden("reference.skill.md", files(plan({ ids: ["loose-sheet"] }), "loose-sheet"));
  golden("plan.txt", planLines(ctx(), plan({ ids: ["orchard-check"] })).join("\n"));
  golden("bundle-plan.txt", planLines(ctx(), plan({ bundle: "orchard-set" })).join("\n"));
});

test("link tokens: the item not installed, installed, and on the second host", (t) => {
  const { item } = setup(t);
  const walk = (host, installed) => folder(renderInstall(item("orchard-walk"), { form: "skill", host, ...(installed ? { refForItem: refFor(host, new Map([["orchard-check", "orchard-check"]])) } : {}) }));
  golden("links.not-installed.md", walk(FIRST, false));
  golden("links.installed.md", walk(FIRST, true));
  golden("links.second-host.md", walk(SECOND, true));
  assert.ok(walk(SECOND, true).includes(commandForm(SECOND, "orchard-check")));
});

test("the marker of an installed folder and the doctor rows", async (t) => {
  // Doctor compares the data's version with the program's own, so the data carries that one.
  const version = ownVersion();
  const { ctx } = setup(t, { version });
  const done = await applyInstall(ctx(), { ids: ["orchard-check"] });
  assert.equal(done.done, true);
  const [a] = done.actions;
  golden("marker.json", markerFor({ ...a, installedAt: "2026-12-20T00:00:00.000Z" }));
  const rows = doctorText(doctorRows(ctx(), { now: new Date("2026-12-20T00:00:00Z") }));
  golden("doctor.txt", rows.replaceAll(version, "<version>"));
  // The user's own off is named as theirs: it is what hides the tools in the Claude Code plugin.
  const off = ctx();
  const serve = doctorRows({ ...off, env: { ...off.env, AD_CATALOG_SERVE: "off" } }).find((r) => r.code === "catalog.serve");
  assert.match(serve.note, /^catalog\.serve=off \(your setting: the Claude Code plugin lists no catalog tools/);
});

test("every golden in the folder is one this file renders: 34 of them", () => {
  assert.equal(seen.length, 34);
  assert.deepEqual(fs.readdirSync(GOLDENS).sort(), [...seen].sort(), `a stray or missing golden in ${path.basename(GOLDENS)}`);
});
