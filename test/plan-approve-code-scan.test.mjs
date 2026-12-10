// The "no approve code in this text" check must not mistake a plan id for a code (a flake: ids whose time part ends in five hex characters
// contain `xxxxx-xxxxx`), and the product must not either: approveCode reads only an anchored hex code, never a plan id.

import { test } from "node:test";
import assert from "node:assert/strict";
import { approveCodesIn, assertNoApproveCode } from "../testkit/plan-code.mjs";
import { approveCode } from "../src/packs/plan/command.mjs";
import { PLAN_ID, newPlanId } from "../src/packs/plan/model.mjs";

test("a plan id whose time part ends in hex characters is not an approve code", () => {
  const id = "p-0mxh0e7b0-1f2e3"; // "h0e7b0": the last five time characters (0e7b0) are all hex
  assert.match(id, PLAN_ID);
  assert.ok(/[0-9a-f]{5}-[0-9a-f]{5}/.test(id), "the old pattern matched it");
  assertNoApproveCode(`plan ${id} (3 steps)`);
  assertNoApproveCode(JSON.stringify({ id, nested: [id] }));
});

test("a real code is still found, alone, in prose, and next to a plan id", () => {
  assert.deepEqual(approveCodesIn("type: /x:plan approve abcde-12345 to approve"), ["abcde-12345"]);
  assert.deepEqual(approveCodesIn('{"code":"abcde-12345"}'), ["abcde-12345"]);
  assert.deepEqual(approveCodesIn("p-0mxh0e7b0-1f2e3 code abcde-12345"), ["abcde-12345"]);
  assert.throws(() => assertNoApproveCode("code abcde-12345"));
});

test("a code glued to a prefix, a suffix or an id is still flagged (the check is as strict as the plain pattern, minus plan ids)", () => {
  const id = "p-0mxh0e7b0-1f2e3";
  for (const text of ["approve-abcde-12345", "code_abcde-12345", `${id}-abcde-12345`, "ABCDE-12345", "x\nabcde-12345", "abcde-12345z", `see ${id} and AbCdE-12345.`]) {
    assert.equal(approveCodesIn(text).length, 1, text);
    assert.throws(() => assertNoApproveCode(text), text);
  }
  assert.deepEqual(approveCodesIn(`${id} ${id.toUpperCase()}`), [], "ids alone, in either case, are no code");
});

test("every plan id the store can make is free of a code once ids are left out", () => {
  for (let i = 0; i < 2000; i++) {
    const id = newPlanId(Date.now() + i * 7919, Math.random());
    assert.match(id, PLAN_ID);
    assertNoApproveCode(`plan ${id}`);
  }
});

test("approveCode reads a code, never a plan id or a piece of one", () => {
  const cmd = (arg) => ({ verb: "approve", args: [arg] });
  assert.equal(approveCode(cmd("abcde-12345")), "abcde12345");
  assert.equal(approveCode(cmd("p-0mxh0e7b0-1f2e3")), null);
  assert.equal(approveCode(cmd("P-0MXH0E7B0-1F2E3")), null);
  assert.equal(approveCode(cmd("0e7b0-1f2e3")), "0e7b01f2e3", "a typed piece of an id is just a (wrong) code: the approve hook compares it with the plan's real code and refuses");
});
