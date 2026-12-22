// The accept and undo path of catalog-adopt and rule-retire through the review command's own functions, with a review
// token (so this file refuses to run inside an agent's shell).
import "./arm-seams.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { catalogWorld, adopt } from "../testkit/catalog-wrapup.mjs";
import { realToken, submitVia, user } from "../testkit/wrapup-fixtures.mjs";
import { applyProposal, undoProposal } from "../src/wrapup/apply.mjs";
import { getProposal } from "../src/wrapup/store.mjs";
import { verbMain } from "../src/catalog/runtime/verbs.mjs";
import { openCatalog } from "../src/catalog/runtime/serve.mjs";
import { catalogLedgerFile } from "../src/catalog/runtime/ledger.mjs";
import { adRoot } from "../src/ad-root.mjs";

const { world, project: P } = catalogWorld("ad-catalog-apply-");
const CLAUDE = path.join(P, "CLAUDE.md");

beforeEach(async () => {
  await world.reset();
  for (const d of [path.join(P, ".claude"), path.join(world.claudeDir, "skills")]) fs.rmSync(d, { recursive: true, force: true });
});

const status = async () => {
  const out = [];
  await verbMain("status", [], { index: openCatalog(), out: (l) => out.push(l), err: (l) => out.push(l), env: process.env, cwd: P });
  return out.join("\n");
};
const rows = () => JSON.parse(fs.readFileSync(catalogLedgerFile(adRoot()), "utf8")).items.filter((r) => r.kind === "catalog-item");

for (const [scope, folder] of [["project", path.join(P, ".claude", "skills", "crate-count")], ["user", path.join(world.claudeDir, "skills", "crate-count")]]) {
  test(`${scope} scope: accept installs the item, undo takes the folder out and status forgets it`, async () => {
    const token = await realToken();
    const { records, line } = await submitVia(world, [adopt({ scope })]);
    assert.ok(records[0], line);
    const done = await applyProposal(P, records[0].id, { token });
    assert.equal(done.ok, true, done.why);
    assert.ok(fs.existsSync(path.join(folder, "SKILL.md")));
    assert.equal(rows().length, 1);
    const undone = await undoProposal(P, records[0].id, { token });
    assert.equal(undone.ok, true, undone.why);
    assert.equal(fs.existsSync(folder), false);
    assert.equal(getProposal(P, records[0].id).status, "undone");
    assert.doesNotMatch(await status(), /crate-count/);
    assert.equal(rows().length, 0);
  });
}

test("rule-retire: accept a rule, retire it, undo the retire", async () => {
  const said = "always run the parser tests before pushing from now on";
  const gone = "we have a check for that now, drop the rule about parser tests";
  fs.writeFileSync(CLAUDE, "# App\n");
  const token = await realToken();
  const entries = [user(said), user(gone)];
  const add = await submitVia(world, [{ kind: "rule-suggest", title: "a rule", target: "CLAUDE.md", text: "Run the parser tests before pushing", evidence: [said] }], { entries });
  assert.equal((await applyProposal(P, add.records[0].id, { token })).ok, true);
  const withRule = fs.readFileSync(CLAUDE, "utf8");
  const drop = await submitVia(world, [{ kind: "rule-retire", title: "retire it", target: "CLAUDE.md", text: "Run the parser tests before pushing", reason: "replaced-by-check", evidence: [gone] }], { entries });
  const done = await applyProposal(P, drop.records[0].id, { token });
  assert.equal(done.ok, true, done.why);
  assert.doesNotMatch(fs.readFileSync(CLAUDE, "utf8"), /parser tests/);
  assert.equal((await undoProposal(P, drop.records[0].id, { token })).ok, true);
  assert.equal(fs.readFileSync(CLAUDE, "utf8"), withRule);
});
