// H1 follow-up: a pending free-text handoff proposal left over from before the notes body can only be rejected now; the queue's sweep marks it
// outdated (and leaves a notes-body one alone).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, hoBody } from "../testkit/wrapup-fixtures.mjs";
import { addProposal, getProposal, sweep } from "../src/wrapup/store.mjs";
import { currentBase } from "../src/wrapup/targets.mjs";
import { isLegacyBody } from "../src/packs/handoff/kind.mjs";

const worlds = [];
after(async () => {
  for (const w of worlds) await w.cleanup?.();
});

test("isLegacyBody: only a body that is not the notes object is the older free text", () => {
  assert.equal(isLegacyBody("state, next, files"), true);
  assert.equal(isLegacyBody("[1,2]"), true);
  assert.equal(isLegacyBody("42"), true);
  assert.equal(isLegacyBody(hoBody("state")), false);
  assert.equal(isLegacyBody(undefined), false);
});

test("the sweep marks a pending free-text handoff outdated, and keeps a notes-body one pending", () => {
  {
    const w = makeWorld();
    worlds.push(w);
    const base = { kind: "handoff", title: "h", status: "pending", created: Date.now(), expires: Date.now() + 86_400_000, session: "s" };
    const old = addProposal(w.project, { ...base, body: "state, next, files" });
    const fresh = addProposal(w.project, { ...base, title: "h2", body: hoBody("state two") });
    const out = sweep(w.project, { current: (p) => currentBase(w.project, p) });
    assert.equal(out.outdated, 1);
    assert.equal(getProposal(w.project, old.id).status, "outdated");
    assert.equal(getProposal(w.project, fresh.id).status, "pending");
  }
});
