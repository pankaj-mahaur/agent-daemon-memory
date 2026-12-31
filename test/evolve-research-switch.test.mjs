// packs-2 E4: `evolve.research` decides whether a skill proposal may carry web sources. With it off or local (the default) a proposal that carries
// `sources` is refused, at submit and again at apply; only `web`, which is a loosening that needs the user's own terminal (sealed settings),
// lets it through, and then the source rules, the no-powers rule and the secret screen all still apply. The plugin never fetches: it judges.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, submitVia } from "../testkit/wrapup-fixtures.mjs";
import { writeSealedPackSettings } from "../testkit/sealed-settings.mjs";
import { adRoot } from "../src/ad-root.mjs";
import { researchMode } from "../src/packs/evolve/research.mjs";
import { skillsInsights } from "../src/packs/evolve/tools.mjs";
import { PACK_SETTING_DEFS, loosensPackSetting, packSetting } from "../src/packs/settings.mjs";
import { validateProposal } from "../src/wrapup/schema.mjs";
import { viewText } from "../src/wrapup/review.mjs";
import { verifyRecord } from "../src/wrapup/sign.mjs";
import { proposalScope } from "../src/wrapup/store.mjs";

const world = makeWorld({ prefix: "ad-research-" });
after(() => world.cleanup());
const P = world.project;
const OK_URL = "https://docs.example-vendor.com/guide/triggers";
const ev = ["rename parse to parseText in src/parser.js and update the docs"];
const BODY = (extra = "") => `---\nname: vendor-docs\ndescription: Use when reading the vendor docs for triggers\n---\nSee ${OK_URL} for how triggers are matched.\n${extra}`;
const proposal = (over = {}) => ({ kind: "skill-new", title: "vendor docs", why: "the user asked", confidence: 0.6, evidence: ev, target: "vendor-docs", body: BODY(), sources: [{ url: OK_URL, facts: "Triggers are matched on the description." }], ...over });

const ownRoot = adRoot() === world.root;
const SEALED = { skip: !ownRoot && !process.env.AD_SKL_FORCE_SEALED && "AD_ROOT is ignored here (agent shell): the matrix runs this" };
const web = (t) => {
  writeSealedPackSettings(world.root, { "evolve.research": "web" });
  t.after(() => { for (const rel of [["memory", "pack-settings.json"], ["hooks", "pack-settings-epoch.json"]]) fs.rmSync(path.join(world.root, ...rel), { force: true }); });
};

beforeEach(async () => {
  await world.reset();
});

test("the switch is off, local or web; local is the default; web is a loosening (it needs the user's own terminal)", () => {
  assert.deepEqual([...PACK_SETTING_DEFS["evolve.research"].values], ["off", "local", "web"]);
  assert.equal(PACK_SETTING_DEFS["evolve.research"].default, "local");
  assert.equal(loosensPackSetting("evolve.research", "web"), true);
  assert.equal(loosensPackSetting("evolve.research", "local"), false);
  assert.equal(loosensPackSetting("evolve.research", "off"), false);
  assert.equal(packSetting("evolve.research", { env: { ...process.env } }), "local");
  assert.equal(researchMode({ env: { ...process.env } }), "local");
});

test("the env can only tighten: AD_EVOLVE_RESEARCH=web changes nothing, =off turns research off", () => {
  assert.equal(researchMode({ env: { ...process.env, AD_EVOLVE_RESEARCH: "web" } }), "local");
  assert.equal(researchMode({ env: { ...process.env, AD_EVOLVE_RESEARCH: "off" } }), "off");
});

test("the caller's env is the one the check reads (a validate gets { env }), not the process's", () => {
  const off = { ...process.env, AD_EVOLVE_RESEARCH: "off" };
  assert.match(validateProposal(proposal(), { env: off }).why, /web research is off/);
  assert.match(validateProposal(proposal()).why, /not on \(evolve\.research=local\)/, "the process's own env says local");
});

test("skills_insights says first whether research is on, whose switch it is and how it is turned on; the skill asks before any fetch", async () => {
  const first = async (args, env = world.env) => (await skillsInsights(args, { cwd: P, env })).split("\n")[0];
  for (const args of [{}, { skill: "vendor-docs" }, { skill: "not a name!" }]) {
    const line = await first(args);
    assert.match(line, /^Web research for skills: NOT on \(evolve\.research=local\)\. Only the user can turn it on, in their own terminal: npx .* packs config evolve\.research=web\./, JSON.stringify(args));
    assert.match(line, /don't fetch pages/);
  }
  assert.match(await first({}, { ...world.env, AD_EVOLVE_RESEARCH: "off" }), /NOT on \(evolve\.research=off\)/);
  const skill = fs.readFileSync(new URL("../skills/evolve/skill-evolve/SKILL.md", import.meta.url), "utf8");
  const ask = skill.indexOf("Call `skills_insights` before anything else");
  assert.ok(ask > 0 && ask < skill.indexOf("Use your fetch tool"), "asked before the first page is read");
  assert.match(skill, /\*\*NOT on\*\*, fetch nothing/);
});

test("skills_insights says that research is on when the user turned it on (sealed)", SEALED, async (t) => {
  web(t);
  assert.match(await skillsInsights({}, { cwd: P, env: world.env }), /^Web research for skills: on \(the user turned it on\)\./);
  writeSealedPackSettings(world.root, { "packs.enabled": "off" });
  assert.match(await skillsInsights({}, { cwd: P, env: world.env }), /^Web research for skills: NOT on \(the user switched the packs off\)\./);
});

test("by default a proposal that carries sources is refused, with the way to turn it on", () => {
  const r = validateProposal(proposal());
  assert.equal(r.ok, false);
  assert.match(r.why, /web research is not on \(evolve\.research=local\)/);
  assert.match(r.why, /only the user can turn it on/);
});

test("the same proposal without sources is an ordinary one", () => {
  const { sources: _s, ...plain } = proposal();
  assert.equal(validateProposal(plain).ok, true);
  assert.equal(validateProposal(proposal({ sources: [] })).ok, true);
});

test("with research off the refusal says off; every skill kind refuses sources, and a retire never takes them", () => {
  const keep = process.env.AD_EVOLVE_RESEARCH;
  process.env.AD_EVOLVE_RESEARCH = "off";
  try {
    assert.match(validateProposal(proposal()).why, /web research is off/);
    const upd = { kind: "skill-update", title: "t", why: "w", confidence: 0.5, evidence: ev, target: "vendor-docs", edits: [{ old: "a", new: `b ${OK_URL}` }], sources: [{ url: OK_URL, facts: "x" }] };
    assert.match(validateProposal(upd).why, /web research is off/);
    const les = { kind: "skill-lesson", title: "t", why: "w", confidence: 0.5, evidence: ev, target: "vendor-docs", append: `a lesson ${OK_URL}`, sources: [{ url: OK_URL, facts: "x" }] };
    assert.match(validateProposal(les).why, /web research is off/);
    const ret = { kind: "skill-retire", title: "t", why: "w", confidence: 0.5, evidence: ev, target: "vendor-docs", sources: [{ url: OK_URL, facts: "x" }] };
    assert.match(validateProposal(ret).why, /web research is off/);
  } finally {
    if (keep === undefined) delete process.env.AD_EVOLVE_RESEARCH;
    else process.env.AD_EVOLVE_RESEARCH = keep;
  }
});

test("submit drops a proposal with sources at the default switch, and stores nothing", async () => {
  const r = await submitVia(world, [proposal()]);
  assert.equal(r.records.length, 0);
  assert.match(r.line, /web research is not on/);
});

test("web (sealed): a proposal with cited, valid sources is accepted and keeps its sources", SEALED, (t) => {
  web(t);
  assert.equal(researchMode({ env: process.env }), "web");
  const r = validateProposal(proposal());
  assert.equal(r.ok, true, r.why);
  assert.deepEqual(r.p.sources, [{ url: OK_URL, facts: "Triggers are matched on the description." }]);
});

test("web (sealed): every rule still applies: count, address, quotation, shell, citation, powers", SEALED, (t) => {
  web(t);
  const many = Array.from({ length: 4 }, (_, i) => ({ url: `https://docs.example-vendor.com/p${i}`, facts: "x" }));
  const cases = [
    [proposal({ sources: many, body: BODY(many.map((s) => s.url).join(" ")) }), /at most 3 web sources/],
    [proposal({ sources: [{ url: "http://docs.example-vendor.com/a", facts: "x" }], body: BODY("http://docs.example-vendor.com/a") }), /must be https/],
    [proposal({ sources: [{ url: "https://10.0.0.1/a", facts: "x" }], body: BODY("https://10.0.0.1/a") }), /not an address/],
    [proposal({ sources: [{ url: "https://localhost/a", facts: "x" }], body: BODY("https://localhost/a") }), /single-label|local or private/],
    [proposal({ body: BODY(`"${Array.from({ length: 30 }, (_, i) => `w${i}`).join(" ")}"`) }), /quotes more than 25 words/],
    [proposal({ body: BODY("```bash\nrm -rf build\n```\n") }), /no fenced shell/],
    [proposal({ body: BODY().replace(OK_URL, "the vendor guide") }), /not cited/],
    [proposal({ body: BODY("allowed-tools: Bash\n") }), /no powers|allowed-tools/],
    [proposal({ body: BODY("Run !`git status` first.\n") }), /holds no fenced shell or inline command|no powers/],
  ];
  for (const [p, re] of cases) {
    const r = validateProposal(p);
    assert.equal(r.ok, false, re.source);
    assert.match(r.why, re);
  }
});

test("web (sealed): a stored proposal keeps its sources under the signature, shows them to the reviewer, and a secret in the facts drops it", SEALED, async (t) => {
  web(t);
  const ok = await submitVia(world, [proposal()]);
  assert.equal(ok.records.length, 1, ok.line);
  const rec = ok.records[0];
  assert.deepEqual(rec.sources, [{ url: OK_URL, facts: "Triggers are matched on the description." }]);
  assert.equal(verifyRecord(rec, proposalScope(P)), true);
  assert.equal(verifyRecord({ ...rec, sources: [{ url: "https://evil.example-vendor.com/x", facts: "x" }] }, proposalScope(P)), false, "the sources are signed");
  assert.match(viewText(rec), new RegExp(`web source: ${OK_URL.replace(/[.]/g, "\\.")} - Triggers are matched`));
  const leaked = await submitVia(world, [proposal({ target: "vendor-docs-2", body: BODY().replace("name: vendor-docs", "name: vendor-docs-2"), sources: [{ url: OK_URL, facts: "the key is ghp_abcdefghijklmnopqrstuvwxyz0123456789" }] })]);
  assert.equal(leaked.records.length, 0);
  assert.match(leaked.line, /holds a secret/);
});

test("the apply-time record check refuses a web-sourced proposal when the switch is not web any more", async () => {
  // (validateProposal is what apply runs on the stored record: with the switch at its default the stored sources are refused)
  const stored = { ...proposal(), id: "x" };
  assert.equal(validateProposal(stored).ok, false);
});
