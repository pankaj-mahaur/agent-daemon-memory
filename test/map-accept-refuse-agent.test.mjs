// M1: `packs map accept` and `packs map adopt` refuse under an agent (plan 4.3, 5.5): the agent's own shell (AD_TOOL_SHELL), no terminal, no
// seal is written, nothing is applied, and no question is asked. The read-only forms still work there. Not a seam test: the refusals
// need no stand-ins (an agent's shell refuses by itself; a CI shell has no terminal).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, commitAll, MAP_TEXT, ownTerminal, repo, writeDoc } from "../testkit/map-fixtures.mjs";
import { mapMain } from "../src/packs/cli/map.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { sealAccepted } from "../src/packs/map/seal.mjs";

after(cleanup);

async function run(r, argv, env, terminal = ownTerminal(["y"])) {
  const out = [];
  const err = [];
  const code = await mapMain(argv, { out: (l) => out.push(l), err: (l) => err.push(l), env, cwd: r.cwd, gate: terminal.gate });
  return { code, out: out.join("\n"), err: err.join("\n"), asked: terminal.asked };
}
const noRecord = (r) => {
  const project = packProjectKey(r.cwd, { create: false, env: r.env });
  return !project || !fs.existsSync(path.join(r.root, "memory", "map", project, "accepted.seal"));
};

test("accept from the agent's shell: refused, no record, no question, the doc untouched", async () => {
  const r = repo();
  writeDoc(r.cwd, MAP_TEXT);
  commitAll(r.cwd);
  const t = ownTerminal(["y"]);
  const out = await run(r, ["accept"], r.agentEnv, t);
  assert.equal(out.code, 2);
  assert.match(out.err, /nothing changed/);
  assert.equal(t.asked.length, 0, "it was not even asked");
  assert.ok(noRecord(r));
  assert.equal(fs.readFileSync(path.join(r.cwd, "docs", "architecture.md"), "utf8"), MAP_TEXT);
});

test("accept without a terminal of its own (a pipe, a script) is refused too, whatever the environment says", async () => {
  const r = repo();
  writeDoc(r.cwd, MAP_TEXT);
  commitAll(r.cwd);
  const out = await run(r, ["accept"], r.env, ownTerminal([]));
  // in a shell with no terminal the review token's checks refuse; under a real one a user would be asked (the stand-ins are the seam test)
  assert.equal(out.code, 2);
  assert.ok(noRecord(r));
});

test("adopt from the agent's shell is refused and writes nothing; --check is read-only and works there", async () => {
  const r = repo();
  writeDoc(r.cwd, "# Architecture\n\n## Modules\n\nThe hooks live in `src/hooks/`.\n");
  commitAll(r.cwd);
  const before = fs.readFileSync(path.join(r.cwd, "docs", "architecture.md"), "utf8");
  const dry = await run(r, ["adopt", "--check"], r.agentEnv);
  assert.equal(dry.code, 0, dry.err);
  assert.match(dry.out, /Adopting docs\/architecture\.md as the project map: 1 marker added/);
  assert.match(dry.out, /nothing was changed/);
  assert.equal(fs.readFileSync(path.join(r.cwd, "docs", "architecture.md"), "utf8"), before);
  const out = await run(r, ["adopt"], r.agentEnv);
  assert.equal(out.code, 2);
  assert.match(out.err, /nothing changed/);
  assert.equal(fs.readFileSync(path.join(r.cwd, "docs", "architecture.md"), "utf8"), before);
  assert.ok(noRecord(r));
});

test("nothing agent-side can seal: the sealer wants a review token and a made-up one fails", () => {
  const r = repo();
  const project = packProjectKey(r.cwd, { create: true, env: r.env });
  for (const token of [undefined, {}, { issuedAt: Date.now() }, Object.freeze({ issuedAt: Date.now() })]) {
    assert.throws(() => sealAccepted({ root: r.root, project, rel: "docs/architecture.md", text: MAP_TEXT, token }), /review token/);
  }
  assert.ok(noRecord(r));
});

test("the other verbs run anywhere: lint, check, index, init", async () => {
  const r = repo();
  writeDoc(r.cwd, MAP_TEXT);
  commitAll(r.cwd);
  for (const verb of ["lint", "check", "index", "init"]) {
    const out = await run(r, [verb], r.agentEnv);
    assert.equal(out.code, 0, `${verb}: ${out.err}`);
  }
  assert.ok(noRecord(r), "none of them accepts anything");
});
