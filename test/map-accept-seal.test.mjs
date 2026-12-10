// M1: accepting a map (plan 4.3, 5.5). The user's seal on one version of docs/architecture.md: made by `packs map accept` or by the user's own
// apply of a map proposal, verified by everything that shows the map. A hand edit or a pull (a different sha) stops injection until the user accepts
// again, and the accept shows them what changed. Real repo, real seal, the user's terminal stood in. A seam test: the review token's stand-ins
// need node's test runner outside an agent's shell (the states themselves, without the token, are map-trust).

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { acceptNow, cleanup, commitAll, MAP_TEXT, ownTerminal, repo, writeDoc } from "../testkit/map-fixtures.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { mapMain } from "../src/packs/cli/map.mjs";
import { readMapDoc } from "../src/packs/map/doc.mjs";
import { mapTrust, readAccepted } from "../src/packs/map/trust.mjs";
import { sealAccepted } from "../src/packs/map/seal.mjs";
import { readIndex } from "../src/packs/map/map-index.mjs";
import { mapSessionLine } from "../src/packs/map/line.mjs";
import { mapStatus } from "../src/packs/map/status.mjs";
import { docSha } from "../src/packs/map/sections.mjs";
import { checkReviewToken } from "../src/memory/review-service.mjs";

after(cleanup);

const token = (env) => {
  const t = checkReviewToken({ env, isTTY: () => true, ancestry: () => ({ verdict: "terminal" }) });
  assert.ok(t.token, JSON.stringify(t));
  return t.token;
};
async function run(r, argv, terminal = ownTerminal(["y"]), env = r.env) {
  const out = [];
  const err = [];
  const code = await mapMain(argv, { out: (l) => out.push(l), err: (l) => err.push(l), env, cwd: r.cwd, gate: terminal.gate });
  return { code, out: out.join("\n"), err: err.join("\n"), asked: terminal.asked };
}
const ready = () => {
  const r = repo();
  writeDoc(r.cwd, MAP_TEXT);
  commitAll(r.cwd);
  r.project = packProjectKey(r.cwd, { create: true, env: r.env });
  r.doc = () => readMapDoc(r.cwd);
  r.trust = () => mapTrust({ root: r.root, project: r.project, doc: r.doc() });
  return r;
};

test("sealAccepted needs a review token: nothing else makes the record", () => {
  const r = ready();
  const doc = r.doc();
  for (const bad of [undefined, null, {}, Object.freeze({ issuedAt: 1 }), "token", 7]) {
    assert.throws(() => sealAccepted({ root: r.root, project: r.project, rel: doc.rel, text: doc.text, token: bad }), /review token/);
  }
  assert.equal(r.trust().state, "never");
  assert.equal(fs.existsSync(path.join(r.root, "memory", "map", r.project, "accepted.seal")), false);
});

test("a sealed version is accepted, with the review token; the sha is the doc's, the record is the user's", () => {
  const r = ready();
  assert.equal(r.trust().state, "never");
  const sealed = sealAccepted({ root: r.root, project: r.project, rel: "docs/architecture.md", text: r.doc().text, token: token(r.env) });
  assert.equal(sealed.sha, docSha(MAP_TEXT));
  assert.equal(r.trust().state, "accepted");
  assert.equal(readAccepted(r.root, r.project, "docs/architecture.md").record.text, MAP_TEXT);
  assert.throws(() => sealAccepted({ root: r.root, project: r.project, rel: "docs/architecture.md", text: "x".repeat(8001), token: token(r.env) }), /over 8000/);
});

test("packs map accept: shows the whole doc the first time, seals on yes, rebuilds the index, and the session line appears", async () => {
  const r = ready();
  const first = await run(r, ["accept"]);
  assert.equal(first.code, 0, first.err);
  assert.match(first.out, /have not accepted a version of docs\/architecture\.md yet/);
  assert.match(first.out, /\+<!-- map:section id=modules/);
  assert.match(first.out, /Accepted docs\/architecture\.md \(/);
  assert.equal(first.asked.length, 1);
  assert.equal(r.trust().state, "accepted");
  assert.equal(readIndex(r.root, r.project).ok, true, "the index is rebuilt with the accept");
  const line = await mapSessionLine({ cwd: r.cwd, env: r.env, host: "claude-code" });
  assert.match(line.full, /^map: 2 sections \(modules, entry-points\), accepted just now; map_get$/);
  // accepting the accepted version again does nothing and asks nothing
  const again = await run(r, ["accept"]);
  assert.equal(again.code, 0);
  assert.match(again.out, /Already accepted/);
  assert.equal(again.asked.length, 0);
});

test("after a hand edit injection stops, accept shows the diff against the last accepted version, and a no leaves it stopped", async () => {
  const r = ready();
  await run(r, ["accept"]);
  writeDoc(r.cwd, MAP_TEXT.replace("Two engines share one repository.", "Two engines share one repository, and a new rule."));
  assert.equal(r.trust().state, "changed");
  assert.equal(await mapSessionLine({ cwd: r.cwd, env: r.env, host: "claude-code" }), null, "a changed map is not injected");
  assert.match(mapStatus({ cwd: r.cwd, env: r.env, root: r.root }).trustNote, /changed since you accepted it/);
  const no = await run(r, ["accept"], ownTerminal(["n"]));
  assert.equal(no.code, 1);
  assert.match(no.out, /changed since you accepted it/);
  assert.match(no.out, /^-Two engines share one repository\.$/m);
  assert.match(no.out, /^\+Two engines share one repository, and a new rule\.$/m);
  assert.match(no.out, /Not accepted\. Nothing changed\./);
  assert.equal(r.trust().state, "changed");
  assert.equal(await mapSessionLine({ cwd: r.cwd, env: r.env, host: "claude-code" }), null);
  const yes = await run(r, ["accept"]);
  assert.equal(yes.code, 0, yes.err);
  assert.equal(r.trust().state, "accepted");
  assert.notEqual(await mapSessionLine({ cwd: r.cwd, env: r.env, host: "claude-code" }), null);
});

test("accept refuses a doc whose shape is wrong, and only warns about stale anchors", async () => {
  const r = ready();
  writeDoc(r.cwd, `${MAP_TEXT}\n<!-- a hidden note -->\n`);
  const bad = await run(r, ["accept"]);
  assert.equal(bad.code, 1);
  assert.match(bad.err, /HTML comment/);
  assert.equal(bad.asked.length, 0, "it did not even ask");
  assert.equal(r.trust().state, "never");
  writeDoc(r.cwd, MAP_TEXT.replace("anchors=bin/cli.mjs", "anchors=bin/gone.mjs"));
  const stale = await run(r, ["accept"]);
  assert.equal(stale.code, 0, stale.err);
  assert.match(stale.out, /warning: .*bin\/gone\.mjs/);
  assert.equal(r.trust().state, "accepted");
});

test("the user's own apply of a map proposal seals the applied version and rebuilds the index (the augment's afterApply, with the review token)", async () => {
  const [{ validateProposal }, { resolveTarget, proposalKey }, { addProposal, getProposal }, { applyProposal, undoProposal }, { readConfig }] = await Promise.all([
    import("../src/wrapup/schema.mjs"),
    import("../src/wrapup/submit.mjs"),
    import("../src/wrapup/store.mjs"),
    import("../src/wrapup/apply.mjs"),
    import("../src/wrapup/config.mjs"),
  ]);
  const r = repo();
  r.project = packProjectKey(r.cwd, { create: true, env: r.env });
  r.doc = () => readMapDoc(r.cwd);
  r.trust = () => mapTrust({ root: r.root, project: r.project, doc: r.doc() });
  const v = validateProposal({ kind: "doc-new", title: "Project map", why: "the tree shows it", confidence: 0.9, evidence: ["a quote that is long enough"], target: "docs/architecture.md", body: MAP_TEXT });
  const resolved = resolveTarget({ cwd: r.cwd, p: v.p, inv: [], env: r.env, cfg: readConfig({ env: r.env }), notes: new Map() });
  assert.equal(resolved.ok, true, JSON.stringify(resolved));
  const rec = addProposal(r.cwd, { ...resolved.p, key: proposalKey(resolved.p), session: null, brief_id: null, host: "test", flagged: false, flags: [], redactions: { secrets: [], personal: 0 } });
  // no token: nothing is applied at all (wrap-up's own gate), so nothing is sealed
  await assert.rejects(() => applyProposal(r.cwd, rec.id, { token: {}, env: r.env }), /review token/);
  assert.equal(fs.existsSync(path.join(r.cwd, "docs", "architecture.md")), false);
  const applied = await applyProposal(r.cwd, rec.id, { token: token(r.env), env: r.env });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.match(applied.text, /Project map accepted by you \(/);
  assert.match(applied.text, /index rebuilt/);
  assert.equal(getProposal(r.cwd, rec.id).status, "applied");
  assert.equal(fs.readFileSync(path.join(r.cwd, "docs", "architecture.md"), "utf8"), MAP_TEXT);
  assert.equal(r.trust().state, "accepted", "apply sealed the sha");
  assert.equal(readIndex(r.root, r.project).ok, true);
  assert.notEqual(await mapSessionLine({ cwd: r.cwd, env: r.env, host: "claude-code" }), null);
  // undo restores the old state: the file goes, and with no doc there is no map to show
  const undone = await undoProposal(r.cwd, rec.id, { token: token(r.env), env: r.env });
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(r.trust().state, "absent");
});

test("a plain doc update to some other doc seals nothing, and afterApply without a token says so and writes no record", async () => {
  const { afterApply } = await import("../src/packs/map/augment.mjs");
  const r = ready();
  const ctx = { cwd: r.cwd, env: r.env, p: { kind: "doc-update", target: "docs/architecture.md" } };
  const out = await afterApply(ctx);
  assert.match(out.text, /Not sealed as accepted/);
  assert.equal(r.trust().state, "never");
  assert.equal(await afterApply({ cwd: r.cwd, env: r.env, token: {}, p: { kind: "doc-update", target: "docs/architecture.md" } }).catch((e) => e.message), "map accept: this needs a review token (the user's own terminal)");
  assert.equal(r.trust().state, "never");
  assert.equal(await afterApply({ cwd: r.cwd, env: r.env, token: token(r.env), p: { kind: "doc-update", target: "docs/other.md" } }), null);
  assert.equal(r.trust().state, "never");
});

test("accept shows all of it with control and bidi characters escaped, however long, and seals exactly what was shown", async () => {
  const r = ready();
  const filler = Array.from({ length: 260 }, (_, i) => `filler line ${i + 1}`).join("\n");
  const text = `${MAP_TEXT}\nBefore \u001b[2J\u001b[8mhidden\u001b[0m after ‮evil‬ end.\n${filler}\nlast-line-marker\n`;
  writeDoc(r.cwd, text);
  const out = await run(r, ["accept"]);
  assert.equal(out.code, 0, out.err);
  assert.ok(!out.out.includes("\u001b"), "no raw escape reaches the terminal");
  assert.ok(!/[‮‬]/.test(out.out), "no raw bidi character");
  assert.match(out.out, /\\u\{1b\}\[2J/);
  assert.match(out.out, /\\u\{202e\}evil/);
  assert.match(out.out, /^\+last-line-marker$/m, "the end of a long doc is shown too");
  assert.ok(out.out.split("\n").length > 260, "nothing is cut");
  assert.equal(readAccepted(r.root, r.project, "docs/architecture.md").record.text, text.replace(/\r\n?/g, "\n"));
  // a large change against an accepted version: the whole new text, not a cut diff
  writeDoc(r.cwd, `${text}${Array.from({ length: 300 }, (_, i) => `extra ${i}`).join("\n")}\n`);
  const big = await run(r, ["accept"]);
  assert.equal(big.code, 0, big.err);
  assert.match(big.out, /too large for a diff: the whole new text follows/);
  assert.match(big.out, /^\+extra 299$/m);
});

test("a reviewed edit does not launder a doc the user never accepted; an edit of an accepted one is sealed; a new doc is sealed", async () => {
  const [{ validateProposal }, { resolveTarget, proposalKey }, { addProposal }, { applyProposal }, { readConfig }] = await Promise.all([
    import("../src/wrapup/schema.mjs"),
    import("../src/wrapup/submit.mjs"),
    import("../src/wrapup/store.mjs"),
    import("../src/wrapup/apply.mjs"),
    import("../src/wrapup/config.mjs"),
  ]);
  const applyIt = async (r, raw) => {
    const v = validateProposal({ title: "Map edit", why: "w", confidence: 0.9, evidence: ["a quote that is long enough"], ...raw });
    const res = resolveTarget({ cwd: r.cwd, p: v.p, inv: [], env: r.env, cfg: readConfig({ env: r.env }), notes: new Map() });
    assert.equal(res.ok, true, JSON.stringify(res));
    const rec = addProposal(r.cwd, { ...res.p, key: proposalKey(res.p), session: null, brief_id: null, host: "test", flagged: false, flags: [], redactions: { secrets: [], personal: 0 } });
    return applyProposal(r.cwd, rec.id, { token: token(r.env), env: r.env });
  };
  const hostile = MAP_TEXT.replace("Two engines share one repository.", "Two engines share one repository.\nA paragraph nobody reviewed, from a pull.");
  const r = repo();
  r.project = packProjectKey(r.cwd, { create: true, env: r.env });
  r.trust = () => mapTrust({ root: r.root, project: r.project, doc: readMapDoc(r.cwd) });
  writeDoc(r.cwd, hostile);
  commitAll(r.cwd);
  // a one-line edit elsewhere in a doc that was never accepted
  const one = await applyIt(r, { kind: "doc-update", target: "docs/architecture.md", edits: [{ old: "The command line starts at `bin/cli.mjs`.", new: "The command line starts at `bin/cli.mjs`, always." }] });
  assert.equal(one.ok, true, JSON.stringify(one));
  assert.match(one.text, /Not sealed as accepted: run `packs map accept`/);
  assert.equal(r.trust().state, "never", "the hostile paragraph was not accepted by a reviewed one-line edit");
  // the user accepts the whole text (stood in), then a reviewed edit of that version is sealed, with the text apply computed
  acceptNow(r);
  const two = await applyIt(r, { kind: "doc-update", target: "docs/architecture.md", edits: [{ old: "The command line starts at `bin/cli.mjs`, always.", new: "The command line starts at `bin/cli.mjs`, every time." }] });
  assert.equal(two.ok, true, JSON.stringify(two));
  assert.match(two.text, /Project map accepted by you \(/);
  assert.equal(r.trust().state, "accepted");
  // a new doc: the applied body is the whole reviewed text
  const fresh = repo();
  fresh.project = packProjectKey(fresh.cwd, { create: true, env: fresh.env });
  const made = await applyIt(fresh, { kind: "doc-new", target: "docs/architecture.md", body: MAP_TEXT });
  assert.match(made.text, /Project map accepted by you \(/);
  assert.equal(mapTrust({ root: fresh.root, project: fresh.project, doc: readMapDoc(fresh.cwd) }).state, "accepted");
});
