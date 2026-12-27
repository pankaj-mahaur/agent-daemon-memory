// Install, update and uninstall across what a user's folders can look like: untouched, edited, both
// sides changed, pinned, a lost marker, a folder that cannot be written. The engine is driven directly;
// who may call it is catalog-install-verbs.test.mjs. Invented items, temp homes only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { verifyInstalls } from "../src/catalog/runtime/doctor.mjs";
import { driftOf, statusRows } from "../src/catalog/runtime/drift.mjs";
import { applyInstall, applyUninstall, planInstall, planLines, planUninstall, uninstallLines } from "../src/catalog/runtime/install.mjs";
import { installContext, listInstalls } from "../src/catalog/runtime/installed.mjs";
import { LEDGER_MAX, catalogLedgerFile } from "../src/catalog/runtime/ledger.mjs";
import { openCatalog } from "../src/catalog/runtime/serve.mjs";
import { applyPin, applyUpdate, planPin, planUpdate, updateLines } from "../src/catalog/runtime/update.mjs";
import { skillLogStep } from "../src/packs/evolve/hooks.mjs";
import { readUsage } from "../src/packs/evolve/log.mjs";
import { readIndex } from "../src/packs/skill-index.mjs";
import { VERSION, dataFor, everyKind, exists, orchardBundle, read, skillItem, snapshot, world } from "../testkit/catalog-install.mjs";

const ALL = ["orchard-check", "orchard-walk", "orchard-preset", "crate-refuter", "crate-cards", "basket-note", "crate-lessons", "stray-lessons", "label-sheet", "loose-sheet", "crate-rule"];
const rows = (root) => JSON.parse(fs.readFileSync(catalogLedgerFile(root), "utf8")).items;

test("every kind lands where its host reads it, and uninstall puts the tree back byte for byte", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  fs.mkdirSync(path.join(w.project, "docs"));
  fs.writeFileSync(path.join(w.project, "docs", "mine.md"), "mine\n");
  const before = snapshot(w.home);

  const plan = await applyInstall(w.ctx(data), { ids: ALL });
  assert.equal(plan.done, true, plan.refusals.join("; "));
  const p = w.project;
  const skill = read(p, ".claude/skills/orchard-check/SKILL.md");
  assert.match(skill, /^---\nname: orchard-check\n/);
  assert.match(skill, /\ndisable-model-invocation: true\n/, "typed unless asked otherwise");
  assert.match(skill, /catalog-sha: "[0-9a-f]{12}"/);
  assert.match(read(p, ".claude/skills/orchard-check/references/scale-notes.md"), /<!-- catalog: orchard-check v1 [0-9a-f]{12} -->\n$/);
  assert.match(read(p, ".claude/skills/orchard-walk/SKILL.md"), /use \/orchard-check\./, "a link to an installed item is its command");
  assert.match(read(p, ".claude/skills/orchard-check/references/learnings.md"), /Weigh the empty crate first/);
  assert.match(read(p, ".claude/skills/orchard-check/references/label-sheet.md"), /# Label sheet/);
  assert.match(read(p, ".claude/skills/loose-sheet/SKILL.md"), /disable-model-invocation: true/, "a reference with no parent is a typed skill");
  assert.match(read(p, ".claude/agents/crate-refuter.md"), /^---\nname: crate-refuter\ndescription: ".*"\ntools: Read, Grep\nmodel: inherit\n---\n/);
  assert.equal(exists(p, ".claude/agents/crate-cards.md"), false, "role cards are data");
  assert.match(read(p, "docs/templates/basket-note.md"), /^# Note \{basket\}/);
  assert.equal(exists(p, "docs/rules"), false, "a rule is never written");
  assert.deepEqual(plan.manual.map((m) => m.id).sort(), ["crate-cards", "crate-rule"]);
  const outbox = path.join(w.root, "memory", "catalog-outbox", w.ctx(data).key, "stray-lessons.learnings.json");
  assert.deepEqual(JSON.parse(read(outbox)).notes, [{ text: "Count twice.", category: "gotcha", scope: "project" }]);

  const kinds = new Set(rows(w.root).map((r) => r.kind));
  assert.deepEqual([...kinds].sort(), ["catalog-file", "catalog-item"]);
  assert.equal(JSON.stringify(rows(w.root)).includes(w.project), false, "a project row holds no folder");
  assert.ok(readIndex({ root: w.root, projectKey: w.ctx(data).key }).skills.some((s) => s.name === "orchard-check"), "the skill index names what was installed");
  assert.deepEqual(verifyInstalls(w.ctx(data)).flatMap((r) => r.problems), []);

  const gone = await applyUninstall(w.ctx(data), { all: true });
  assert.equal(gone.done, true);
  assert.deepEqual(snapshot(w.home), before);
  assert.equal(fs.existsSync(outbox), false);
  assert.deepEqual(rows(w.root), []);
  assert.deepEqual(listInstalls(w.ctx(data)), []);
});

test("user scope goes to the host's own folders and comes away clean; each host has its own", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  const before = snapshot(w.home);
  const user = { ids: ["orchard-check", "crate-refuter"], scope: "user" };
  assert.equal((await applyInstall(w.ctx(data), user)).done, true);
  assert.equal((await applyInstall(w.ctx(data), { ...user, host: "codex" })).done, true);
  assert.ok(exists(w.home, ".claude/skills/orchard-check/SKILL.md"));
  assert.ok(exists(w.home, ".codex/skills/orchard-check/SKILL.md"));
  assert.ok(exists(w.home, ".codex/skills/orchard-check/agents/openai.yaml"), "typed only on the second host");
  const toml = read(w.home, ".codex/agents/crate-refuter.toml");
  assert.match(toml, /^# catalog: crate-refuter v1 /);
  assert.match(toml, /\nname = "crate-refuter"\n/);
  assert.match(toml, /does not limit tools[^"]*Read, Grep/);
  assert.doesNotMatch(toml, /^tools =/m);
  assert.equal((await applyUninstall(w.ctx(data), { all: true })).done, true);
  assert.deepEqual(snapshot(w.home), before);

  const second = await applyInstall(w.ctx(data), { ids: ["orchard-check"], host: "codex" });
  assert.equal(second.done, true);
  assert.ok(exists(w.project, ".agents/skills/orchard-check/SKILL.md"));
  assert.ok(readIndex({ root: w.root, projectKey: w.ctx(data).key }).skills.some((s) => s.name === "orchard-check"), "indexed from .agents/skills");
  assert.match((await applyInstall(w.ctx(data), { ids: ["orchard-check"] })).notes.join("\n"), /lists it twice/);
});

test("a bundle installs its required members and offers the optional ones", async (t) => {
  const w = world(t);
  const [check, walk] = orchardBundle.members;
  const data = dataFor(t, everyKind(), { bundles: [{ ...orchardBundle, members: [check, { ...walk, optional: true }] }] });
  const plan = planInstall(w.ctx(data), { bundle: "orchard-set" });
  assert.deepEqual(plan.actions.map((a) => a.id), ["orchard-check"]);
  assert.deepEqual(plan.optional, ["orchard-walk"]);
  assert.match(planLines(w.ctx(data), plan).join("\n"), /optional \(add --with-optional\): orchard-walk[\s\S]*requires: orchard-check -> crate-rule[\s\S]*rollback: catalog uninstall orchard-check/);
  assert.match(planLines(w.ctx(data), plan).join("\n"), /crate-rule: rule: place it yourself/);
  assert.deepEqual(planInstall(w.ctx(data), { bundle: "orchard-set", withOptional: true }).actions.map((a) => a.id), ["orchard-check", "orchard-walk"]);
  assert.match(planInstall(w.ctx(data), { bundle: "no-such-set" }).refusals.join(), /no reviewed bundle/);
});

test("a bundle names its on-demand members and does not install them", async (t) => {
  const w = world(t);
  const [check, walk, note] = orchardBundle.members;
  const set = (members) => dataFor(t, everyKind(), { bundles: [{ ...orchardBundle, members }] });
  const old = set([check, walk]);
  const data = set([check, { ...walk, on_demand: true }, { ...note, on_demand: true, optional: true }]);
  for (const withOptional of [false, true]) {
    const plan = planInstall(w.ctx(data), { bundle: "orchard-set", withOptional });
    assert.deepEqual(plan.actions.map((a) => a.id), ["orchard-check"]);
    assert.deepEqual([plan.onDemand, plan.optional], [["orchard-walk", "basket-note"], []]);
    assert.match(planLines(w.ctx(data), plan).join("\n"), /on demand, not installed with the bundle: orchard-walk, basket-note \(catalog install <id> adds one\)/);
  }
  // Named beside the bundle, or needed by a member, it is installed.
  const named = planInstall(w.ctx(data), { bundle: "orchard-set", ids: ["orchard-walk"] });
  assert.deepEqual([named.actions.map((a) => a.id).sort(), named.onDemand], [["orchard-check", "orchard-walk"], ["basket-note"]]);
  const needed = planInstall(w.ctx(set([check, { id: "crate-rule", why: "the rule", on_demand: true }])), { bundle: "orchard-set" });
  assert.deepEqual([needed.manual.map((m) => m.id), needed.onDemand], [["crate-rule"], []]);

  // One that ships with the product is no item to install.
  const shipped = planInstall(w.ctx(set([check, { id: "verify-change", why: "shipped", on_demand: true }])), { bundle: "orchard-set" });
  assert.deepEqual([shipped.onDemand, shipped.skips], [[], [{ id: "verify-change", why: "ships with the product already" }]]);

  // A copy an earlier version installed with the bundle stays, through update and a second install.
  await applyInstall(w.ctx(old), { bundle: "orchard-set" });
  assert.deepEqual(planInstall(w.ctx(data), { bundle: "orchard-set" }).onDemand, ["basket-note"], "one that is there is not on offer");
  const before = snapshot(w.home);
  await applyUpdate(w.ctx(data));
  await applyInstall(w.ctx(data), { bundle: "orchard-set" });
  assert.deepEqual(snapshot(w.home), before);
  assert.deepEqual(statusRows(w.ctx(data)).map((r) => [r.id, r.state]).sort(), [["orchard-check", "current"], ["orchard-walk", "current"]]);
  await applyUninstall(w.ctx(data), { ids: ["orchard-check"] });
  assert.ok(exists(w.project, ".claude/skills/orchard-walk/SKILL.md"), "removing another member leaves it");
});

test("planning writes nothing, in the project, the home or ad's folder", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  const before = snapshot(w.home);
  const plan = planInstall(w.ctx(data), { ids: ALL });
  assert.equal(plan.refusals.length, 0, plan.refusals.join("; "));
  assert.deepEqual(snapshot(w.home), before);
  assert.equal(fs.existsSync(w.root), false);
});

test("installing a rule writes nothing at all: no file, no proposal, no marked block, no ledger", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  const before = snapshot(w.home);
  const got = await applyInstall(w.ctx(data), { ids: ["crate-rule"] });
  assert.deepEqual(got.actions, []);
  assert.deepEqual(got.manual.map((m) => m.id), ["crate-rule"]);
  assert.match(got.manual[0].why, /place it yourself/);
  assert.deepEqual(snapshot(w.home), before);
  assert.equal(fs.existsSync(w.root), false);
});

test("refused: a folder that is not ours, an unusable --as, what is not reviewed or not on the host", async (t) => {
  const w = world(t);
  const other = { category: "test", sub: "verification" };
  const items = everyKind().concat(
    skillItem("young-check", { tier: "experimental", ...other }),
    skillItem("draft-check", { status: "proposed", since: null, ...other }),
  );
  const data = dataFor(t, items);
  fs.mkdirSync(path.join(w.project, ".claude", "skills", "orchard-check"), { recursive: true });
  fs.writeFileSync(path.join(w.project, ".claude", "skills", "orchard-check", "SKILL.md"), "mine\n");
  const before = snapshot(w.home);
  const why = async (req) => {
    const plan = await applyInstall(w.ctx(data), req);
    assert.equal(plan.done, undefined, JSON.stringify(req));
    return plan.refusals.join("; ");
  };
  assert.match(await why({ ids: ["orchard-check", "orchard-walk"] }), /exists and is not the catalog's: use --as/);
  for (const as of ["memory", "catalog-x", "Bad Name", "../up"]) assert.match(await why({ ids: ["orchard-check"], as }), /--as/);
  assert.match(await why({ ids: ["young-check"] }), /--allow-experimental/);
  assert.match(await why({ ids: ["draft-check"] }), /not reviewed yet/);
  assert.match(await why({ ids: ["no-such-item"] }), /no such item/);
  assert.match(await why({ ids: ["orchard-walk"], listed: true }), /--listed is for a core or curated skill/);
  assert.match(await why({ ids: ["basket-note"], scope: "user" }), /a template is a project file/);
  assert.match(await why({ ids: ["crate-refuter"], host: "codex" }), /--scope user/);
  assert.match(await why({ ids: ["orchard-check"], host: "cursor" }), /installs go to/);
  assert.deepEqual(snapshot(w.home), before, "a refused set writes none of it");
  assert.equal((await applyInstall(w.ctx(data), { ids: ["orchard-check"], as: "my-orchard-check" })).done, true);
  assert.match(read(w.project, ".claude/skills/my-orchard-check/SKILL.md"), /^---\nname: my-orchard-check\n/);
  assert.equal(read(w.project, ".claude/skills/orchard-check/SKILL.md"), "mine\n");
  const home = w.ctx(data, { cwd: w.home });
  assert.match(planInstall(home, { ids: ["orchard-walk"] }).refusals.join(), /use --scope user/);
});

test("no write through a link, and none into a folder that cannot be written", { skip: process.platform === "win32" }, async (t) => {
  const w = world(t);
  const data = dataFor(t);
  const elsewhere = path.join(w.home, "elsewhere");
  fs.mkdirSync(elsewhere);
  fs.mkdirSync(path.join(w.project, ".claude"));
  fs.symlinkSync(elsewhere, path.join(w.project, ".claude", "skills"));
  let plan = await applyInstall(w.ctx(data), { ids: ["orchard-walk"] });
  assert.match(plan.refusals.join(), /is a link/);
  assert.deepEqual(fs.readdirSync(elsewhere), []);

  fs.unlinkSync(path.join(w.project, ".claude", "skills"));
  fs.mkdirSync(path.join(w.project, "docs"));
  fs.symlinkSync(elsewhere, path.join(w.project, "docs", "templates"));
  plan = await applyInstall(w.ctx(data), { ids: ["basket-note"] });
  assert.match(plan.refusals.join(), /is a link/);
  assert.deepEqual(fs.readdirSync(elsewhere), []);

  if (process.getuid?.() === 0) return;
  fs.mkdirSync(path.join(w.project, ".claude", "skills"));
  fs.chmodSync(path.join(w.project, ".claude", "skills"), 0o500);
  try {
    plan = await applyInstall(w.ctx(data), { ids: ["orchard-walk"] });
    assert.match(plan.refusals.join(), /not writable/);
  } finally {
    fs.chmodSync(path.join(w.project, ".claude", "skills"), 0o700);
  }
});

test("a second install says so; a lost ledger is rebuilt from what is on disk", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  await applyInstall(w.ctx(data), { ids: ["orchard-check"] });
  const again = await applyInstall(w.ctx(data), { ids: ["orchard-check"] });
  assert.deepEqual(again.actions, []);
  assert.deepEqual(again.skips.map((s) => s.why), ["already installed"]);
  fs.rmSync(catalogLedgerFile(w.root));
  await applyInstall(w.ctx(data), { ids: ["orchard-walk"] });
  assert.deepEqual([...new Set(rows(w.root).map((r) => r.locator.name))].sort(), ["orchard-check", "orchard-walk"]);
  // A folder removed by hand is not claimed any more.
  fs.rmSync(path.join(w.project, ".claude", "skills", "orchard-walk"), { recursive: true });
  assert.equal(statusRows(w.ctx(data)).find((r) => r.id === "orchard-walk").state, "missing");
  await applyInstall(w.ctx(data), { ids: ["orchard-preset"] });
  assert.equal((await applyInstall(w.ctx(data), { ids: ["orchard-walk"] })).done, true);
  assert.ok(exists(w.project, ".claude/skills/orchard-walk/SKILL.md"));
});

test("uninstall keeps what the user changed or added, and detaches it", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  await applyInstall(w.ctx(data), { ids: ["orchard-check", "basket-note"] });
  const folder = path.join(w.project, ".claude", "skills", "orchard-check");
  fs.appendFileSync(path.join(folder, "SKILL.md"), "My own step.\n");
  fs.writeFileSync(path.join(folder, "notes.md"), "mine\n");
  fs.appendFileSync(path.join(w.project, "docs", "templates", "basket-note.md"), "filled\n");

  const plan = planUninstall(w.ctx(data), { ids: ["orchard-check", "basket-note"] });
  assert.match(uninstallLines(w.ctx(data), plan).join("\n"), /keep orchard-check\/SKILL\.md: you changed it; it is yours now[\s\S]*left in .*notes\.md/);
  await applyUninstall(w.ctx(data), { ids: ["orchard-check", "basket-note"] });
  assert.match(read(folder, "SKILL.md"), /My own step\.\n$/);
  assert.equal(read(folder, "notes.md"), "mine\n");
  assert.equal(exists(folder, ".ad-catalog.json"), false, "detached");
  assert.equal(exists(folder, "references"), false, "what was unchanged is gone");
  assert.match(read(w.project, "docs/templates/basket-note.md"), /filled\n$/);
  assert.deepEqual(listInstalls(w.ctx(data)), []);
  assert.match(planUninstall(w.ctx(data), { ids: ["orchard-walk"] }).refusals.join(), /is not installed/);
});

/** A catalog after `dataFor`: orchard-check one version on. */
const later = (t, over = {}) => dataFor(t, everyKind({
  "orchard-check": skillItem("orchard-check", {
    v: 2,
    text: "Count the crates twice.",
    refs: { "scale-notes": "# Scale notes\n\nRead when: the scale is odd.", "tare-notes": "# Tare\n\nRead when: a crate is new." },
    links: { requires: ["crate-rule"] },
    changes: [{ v: 2, date: "2026-12-21", note: "[content] Count twice." }],
    ...over,
  }),
}));

const SKILL = ".claude/skills/orchard-check/SKILL.md";
const installed = async (t) => {
  const w = world(t);
  const v1 = dataFor(t);
  await applyInstall(w.ctx(v1), { ids: ["orchard-check"] });
  return { ...w, v1, file: path.join(w.project, SKILL) };
};
const state = (w, data) => statusRows(w.ctx(data)).find((r) => r.id === "orchard-check");
const addOwnStep = (file) => fs.writeFileSync(file, read(file).replace("The count matches.", "The count matches.\n\nMy own step."));

test("update: an untouched copy is replaced, with the change notes", async (t) => {
  const w = await installed(t);
  const v2 = later(t);
  assert.equal(state(w, v2).state, "behind");
  assert.match(updateLines(w.ctx(v2), planUpdate(w.ctx(v2))).join("\n"), /replace .*orchard-check, v1 -> v2\n    v2: \[content\] Count twice\./);
  assert.equal((await applyUpdate(w.ctx(v2))).done, true);
  assert.match(read(w.file), /version: 2\n[\s\S]*Count the crates twice\./);
  assert.ok(exists(w.project, ".claude/skills/orchard-check/references/tare-notes.md"));
  assert.equal(state(w, v2).state, "current");
  assert.deepEqual(verifyInstalls(w.ctx(v2)).flatMap((r) => r.problems), []);
  assert.deepEqual(fs.readdirSync(path.join(w.root, "memory", "catalog-base", w.ctx(v2).key)), ["orchard-check@2"]);
  const before = snapshot(w.home);
  await applyUninstall(w.ctx(v2), { all: true });
  assert.equal(exists(w.project, ".claude"), false, "a replaced install still comes away whole");
  assert.notDeepEqual(snapshot(w.home), before);
});

test("update: an edited copy with nothing new is left alone", async (t) => {
  const w = await installed(t);
  addOwnStep(w.file);
  const mine = read(w.file);
  const done = await applyUpdate(w.ctx(w.v1));
  assert.match(updateLines(w.ctx(w.v1), done, { done: true }).join("\n"), /yours differs, theirs unchanged/);
  assert.equal(read(w.file), mine);
});

test("update: both sides changed never overwrites; the new text waits in pending", async (t) => {
  const w = await installed(t);
  addOwnStep(w.file);
  const mine = read(w.file);
  const v2 = later(t);
  assert.equal(state(w, v2).state, "both");
  await applyUpdate(w.ctx(v2));
  assert.equal(read(w.file), mine);
  const pending = path.join(w.root, "memory", "catalog-pending", w.ctx(v2).key, "orchard-check-v2.claude-code.md");
  assert.match(read(pending), /Count the crates twice\./);
  assert.match(state(w, v2).pending, /orchard-check-v2\.claude-code\.md$/);

  // Reviewed: yours stays, and it is no longer behind.
  await applyUpdate(w.ctx(v2), { keepMine: true });
  assert.equal(read(w.file), mine);
  assert.equal(state(w, v2).state, "edited");
  assert.equal(state(w, v2).version, 2);
  assert.equal(fs.existsSync(pending), false);
});

test("update --merge: a clean merge keeps both changes; a conflict leaves yours and writes theirs beside it", async (t) => {
  const w = await installed(t);
  addOwnStep(w.file);
  const v2 = later(t);
  // `version`, the metadata lines and the step changed on their side only; the added line is mine.
  await applyUpdate(w.ctx(v2), { merge: true });
  const merged = read(w.file);
  assert.match(merged, /Count the crates twice\./);
  assert.match(merged, /My own step\./);
  assert.match(merged, /version: 2\n/);
  assert.equal(state(w, v2).state, "edited");

  const other = await installed(t);
  fs.writeFileSync(other.file, read(other.file).replace("Count the crates.", "Count my own way."));
  const mine = read(other.file);
  const next = later(t);
  await applyUpdate(other.ctx(next), { merge: true });
  assert.equal(read(other.file), mine);
  assert.match(read(`${other.file}.catalog-new`), /Count the crates twice\./);
  assert.ok(fs.existsSync(path.join(other.root, "memory", "catalog-pending", other.ctx(next).key, "orchard-check-v2.claude-code.md")));
  assert.equal(state(other, next).state, "both");
});

test("update skips a pinned item; unpin lets it move", async (t) => {
  const w = await installed(t);
  const v2 = later(t);
  assert.match(planPin(w.ctx(w.v1), { ids: ["orchard-check"], version: 7 }).refusals.join(), /only the installed version/);
  await applyPin(w.ctx(w.v1), { ids: ["orchard-check"], version: 1 });
  assert.equal(rows(w.root).find((r) => r.kind === "catalog-item").pinned, true);
  const before = read(w.file);
  await applyUpdate(w.ctx(v2));
  assert.equal(read(w.file), before);
  assert.equal(state(w, v2).pinned, true);
  await applyPin(w.ctx(v2), { ids: ["orchard-check"], pin: false });
  await applyUpdate(w.ctx(v2));
  assert.match(read(w.file), /version: 2\n/);
});

test("a marker alone (another machine) is taken up only when its bytes are the catalog's", async (t) => {
  const w = await installed(t);
  fs.rmSync(path.join(w.root, "memory", "catalog-base"), { recursive: true });
  assert.equal(state(w, w.v1).state, "current");

  addOwnStep(w.file);
  assert.equal(state(w, w.v1).state, "untracked");
  const mine = read(w.file);
  await applyUninstall(w.ctx(w.v1), { all: true });
  assert.equal(read(w.file), mine, "without a base copy nothing is removed");
  await applyUpdate(w.ctx(later(t)));
  assert.equal(read(w.file), mine);
});

test("a folder that lost its marker is the user's: not replaced, not removed", async (t) => {
  const w = await installed(t);
  fs.rmSync(path.join(path.dirname(w.file), ".ad-catalog.json"));
  const v2 = later(t);
  assert.equal(state(w, v2).state, "missing");
  const mine = snapshot(w.project);
  await applyUpdate(w.ctx(v2));
  assert.deepEqual(snapshot(w.project), mine);
  assert.match(planInstall(w.ctx(v2), { ids: ["orchard-check"] }).refusals.join(), /is not the catalog's/);
});

test("a retired or renamed item stays on disk and says so", async (t) => {
  const w = await installed(t);
  const gone = dataFor(t, everyKind({ "orchard-check": skillItem("orchard-check", { v: 2, status: "retired", status_reason: "stale-unverified", status_since: "2026-12-21", changes: [{ v: 2, date: "2026-12-21", note: "[status] Retired." }] }) }), { bundles: [] });
  assert.equal(state(w, gone).state, "retired");
  const before = snapshot(w.project);
  await applyUpdate(w.ctx(gone));
  assert.deepEqual(snapshot(w.project), before);
});

test("nothing installed holds a hook, a setting, a script, a tool grant or a server config", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  for (const host of ["claude-code", "codex"]) {
    await applyInstall(w.ctx(data), { ids: ALL.filter((id) => !(host === "codex" && id === "crate-refuter")), host });
    await applyInstall(w.ctx(data), { ids: ["crate-refuter"], scope: "user", host });
  }
  const files = Object.entries(snapshot(w.home)).filter(([name]) => !name.endsWith("/") && !name.startsWith("work/orchard/README"));
  assert.ok(files.length > 10);
  for (const [name, text] of files) {
    assert.doesNotMatch(name, /(^|\/)(hooks?|hooks\.json|settings[^/]*\.json|\.mcp\.json|config\.toml|scripts|bin)(\/|$)|\.(sh|js|mjs|cjs|py|ps1|bat|cmd|exe)$/, name);
    assert.doesNotMatch(text, /^(allowed-tools|hooks|mcpServers|mcp_servers):|"mcpServers"|"hooks"|^\[mcp_servers/m, name);
  }
});

/** orchard-check v2 ships one more reference, `my-list`. */
const withList = (t, v = 2) => later(t, { v, refs: { "scale-notes": "# Scale notes\n\nRead when: the scale is odd.", "my-list": "# Shipped list\n\nRead when: a list is wanted." } });
const FOLDER = ".claude/skills/orchard-check";

test("update never writes over a file the user added where the new version ships one", async (t) => {
  const w = await installed(t);
  const own = path.join(w.project, FOLDER, "references", "my-list.md");
  fs.writeFileSync(own, "MY OWN NOTES\n");
  const v2 = withList(t);
  const said = updateLines(w.ctx(v2), planUpdate(w.ctx(v2))).join("\n");
  assert.doesNotMatch(said, /replace /);
  assert.match(said, /references\/my-list\.md is already there and not from this install/);
  await applyUpdate(w.ctx(v2));
  assert.equal(read(own), "MY OWN NOTES\n");
  assert.match(read(w.file), /version: 1\n/);
  assert.match(state(w, v2).pending, /orchard-check-v2\./);

  await applyUpdate(w.ctx(v2), { merge: true });
  assert.equal(read(own), "MY OWN NOTES\n");
  assert.match(read(`${own}.catalog-new`), /# Shipped list/);
  const gone = planUninstall(w.ctx(v2), { ids: ["orchard-check"] });
  assert.match(uninstallLines(w.ctx(v2), gone).join("\n"), /references\/my-list\.md\.catalog-new \(the catalog's text from a merge conflict/);

  await applyUpdate(w.ctx(v2), { keepMine: true });
  assert.equal(read(own), "MY OWN NOTES\n");
  await applyUninstall(w.ctx(v2), { all: true });
  assert.equal(read(own), "MY OWN NOTES\n", "kept by uninstall too");
});

test("a parent's update does not write over an attached file the user edited", async (t) => {
  const w = world(t);
  await applyInstall(w.ctx(dataFor(t)), { ids: ["orchard-check", "label-sheet"] });
  const own = path.join(w.project, FOLDER, "references", "label-sheet.md");
  fs.appendFileSync(own, "My label.\n");
  const mine = read(own);
  const v2 = later(t, { refs: { "scale-notes": "# Scale notes\n\nRead when: the scale is odd.", "label-sheet": "# Parent's sheet\n\nRead when: labels differ." } });
  await applyUpdate(w.ctx(v2));
  assert.equal(read(own), mine);
});

test("an older catalog never replaces a newer install", async (t) => {
  const w = world(t);
  const v1 = dataFor(t);
  const v2 = later(t);
  await applyInstall(w.ctx(v2), { ids: ["orchard-check"] });
  assert.equal(state(w, v1).state, "newer");
  const before = snapshot(w.project);
  const said = updateLines(w.ctx(v1), await applyUpdate(w.ctx(v1)), { done: true }).join("\n");
  assert.match(said, /v2 is newer than this program's catalog \(v1\): update the program/);
  await applyUpdate(w.ctx(v1), { merge: true });
  assert.deepEqual(snapshot(w.project), before);
  assert.equal(driftOf(w.ctx(v1)), null, "no behind line for it");
  assert.deepEqual(verifyInstalls(w.ctx(v1)).flatMap((r) => r.problems), []);
  assert.match(planInstall(w.ctx(v1), { ids: ["orchard-check"] }).skips[0].why, /newer than this catalog/);
});

test("two hosts waiting for a merge keep a pending file each; updating one leaves the other's", async (t) => {
  const w = await installed(t);
  await applyInstall(w.ctx(w.v1), { ids: ["orchard-check"], host: "codex" });
  addOwnStep(w.file);
  const v2 = later(t);
  await applyUpdate(w.ctx(v2));
  const waiting = () => statusRows(w.ctx(v2)).filter((r) => r.pending);
  assert.deepEqual(waiting().map((r) => r.host), ["claude-code"], "the clean update of the other host left it");
  assert.match(read(w.home, waiting()[0].pending.replace("~/", "")), /claude-code/);

  const both = await installed(t);
  await applyInstall(both.ctx(both.v1), { ids: ["orchard-check"], host: "codex" });
  addOwnStep(both.file);
  addOwnStep(path.join(both.project, ".agents", "skills", "orchard-check", "SKILL.md"));
  const next = later(t);
  await applyUpdate(both.ctx(next));
  const paths = statusRows(both.ctx(next)).map((r) => r.pending);
  assert.equal(new Set(paths).size, 2);
  await applyUninstall(both.ctx(next), { ids: ["orchard-check"], host: "codex" });
  assert.match(state(both, next).pending, /claude-code/);
});

/** The same home with another account's config folder. */
const account = (w, data, name) => {
  const env = { ...w.env, CLAUDE_CONFIG_DIR: path.join(w.home, name) };
  return installContext({ index: openCatalog({ env, dirs: [data], version: VERSION }), cwd: w.project, env });
};

test("two config folders keep their own records, ledger rows and pending files", async (t) => {
  const w = world(t);
  const v1 = dataFor(t);
  const req = { ids: ["orchard-check"], scope: "user" };
  for (const name of ["cfg-a", "cfg-b"]) assert.equal((await applyInstall(account(w, v1, name), req)).done, true);
  for (const name of ["cfg-a", "cfg-b"]) assert.equal(listInstalls(account(w, v1, name))[0].untracked, undefined, name);
  assert.equal(rows(w.root).filter((r) => r.kind === "catalog-item").length, 2);

  for (const name of ["cfg-a", "cfg-b"]) fs.appendFileSync(path.join(w.home, name, "skills", "orchard-check", "SKILL.md"), "My own step.\n");
  const v2 = later(t);
  for (const name of ["cfg-a", "cfg-b"]) await applyUpdate(account(w, v2, name));
  await applyUninstall(account(w, v2, "cfg-b"), { all: true });
  assert.match(statusRows(account(w, v2, "cfg-a"))[0].pending, /orchard-check-v2\./, "the other account's pending text stays");
  assert.equal(rows(w.root).filter((r) => r.kind === "catalog-item").length, 1);
});

test("a user-scope install taken up from its marker stays tracked after a pin", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  await applyInstall(w.ctx(data), { ids: ["orchard-check"], scope: "user" });
  fs.rmSync(path.join(w.root, "memory", "catalog-base"), { recursive: true });
  await applyPin(w.ctx(data), { ids: ["orchard-check"] });
  assert.equal(listInstalls(w.ctx(data))[0].pinned, true);
});

test("uninstall of an unchanged folder that holds a file of the user's keeps that file", async (t) => {
  const w = await installed(t);
  const own = path.join(w.project, FOLDER, "notes.md");
  fs.writeFileSync(own, "mine\n");
  await applyUninstall(w.ctx(w.v1), { ids: ["orchard-check"] });
  assert.equal(read(own), "mine\n");
  assert.equal(exists(w.project, FOLDER, "SKILL.md"), false);
});

test("what the same uninstall removes is not listed as the user's, and the folder goes in one rename", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  await applyInstall(w.ctx(data), { ids: ["orchard-check", "crate-lessons"] });
  const steps = [];
  const done = await applyUninstall(w.ctx(data), { ids: ["orchard-check"] }, { step: (s) => steps.push(s) });
  assert.doesNotMatch(uninstallLines(w.ctx(data), done, { done: true }).join("\n"), /not written by the catalog/);
  assert.deepEqual(steps, ["moved"]);
  assert.equal(exists(w.project, FOLDER), false);
});

test("an attached file the user edited is kept when its parent goes", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  await applyInstall(w.ctx(data), { ids: ["orchard-check", "crate-lessons"] });
  const own = path.join(w.project, FOLDER, "references", "learnings.md");
  fs.appendFileSync(own, "- Mine.\n");
  const done = await applyUninstall(w.ctx(data), { ids: ["orchard-check"] });
  assert.doesNotMatch(uninstallLines(w.ctx(data), done, { done: true }).join("\n"), /not written by the catalog/);
  assert.match(read(own), /- Mine\.\n$/);
});

test("a marker alone is taken up when the item links other installed items", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  await applyInstall(w.ctx(data), { ids: ["orchard-check", "orchard-walk", "far-walk"] });
  fs.rmSync(path.join(w.root, "memory", "catalog-base"), { recursive: true });
  assert.deepEqual(statusRows(w.ctx(data)).map((r) => [r.id, r.state]).sort(), [["far-walk", "current"], ["orchard-check", "current"], ["orchard-walk", "current"]]);

  // Installed before what it links: the text says catalog_get, and it is still the catalog's own.
  const early = world(t);
  await applyInstall(early.ctx(data), { ids: ["orchard-walk"] });
  await applyInstall(early.ctx(data), { ids: ["orchard-check"] });
  fs.rmSync(path.join(early.root, "memory", "catalog-base"), { recursive: true });
  assert.deepEqual(statusRows(early.ctx(data)).map((r) => r.state), ["current", "current"]);
});

test("the rollback line undoes only what the plan installs", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  await applyInstall(w.ctx(data), { ids: ["far-walk"], scope: "user" });
  const said = planLines(w.ctx(data), planInstall(w.ctx(data), { ids: ["far-walk"] })).join("\n");
  assert.match(said, /rollback: catalog uninstall far-walk --scope project --host claude-code$/m);
});

test("the ledger cap counts this project and this account, not the rows other projects left", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  await applyInstall(w.ctx(data), { ids: ["orchard-check"] });
  const file = catalogLedgerFile(w.root);
  const ledger = JSON.parse(read(file));
  const [row] = ledger.items;
  const dead = Array.from({ length: LEDGER_MAX }, (_, i) => ({ ...row, id: `dead${i}`, locator: { ...row.locator, key: "prj_gone", name: `gone-${i}` } }));
  fs.writeFileSync(file, JSON.stringify({ ...ledger, items: [...ledger.items, ...dead] }));
  const done = await applyInstall(w.ctx(data), { ids: ["orchard-walk"] });
  assert.equal(done.done, true, done.refusals.join("; "));
  assert.ok(rows(w.root).length <= LEDGER_MAX);
  assert.deepEqual([...new Set(rows(w.root).map((r) => r.locator.name))].sort(), ["orchard-check", "orchard-walk"]);
});

test("a typed call of an installed skill leaves a skill.use row, with no session start in between", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  assert.equal((await applyInstall(w.ctx(data), { ids: ["orchard-check"] })).done, true);
  const { key } = w.ctx(data);
  const call = (name, prompt_id) => skillLogStep({ host: "claude", env: w.env, input: { hook_event_name: "UserPromptExpansion", expansion_type: "slash_command", command_name: name, session_id: `use-${key}`, cwd: w.project, prompt_id } });
  await call("orchard-check", "p1");
  await call("never-installed", "p2");
  assert.deepEqual(readUsage({ root: w.root, projectKey: key }).events.map((e) => [e.k, e.skill, e.src]), [["fire", "orchard-check", "slash"]]);
});
