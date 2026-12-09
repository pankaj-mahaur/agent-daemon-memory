// M4 verify x flows, part 3 of 4: odd verdict words (anything but one exact word is never a pass).
// Fixtures: testkit/flows-verify-fixtures.mjs.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cleanup } from "../testkit/verify-fixtures.mjs";
import { TAP, runRepo, verified } from "../testkit/flows-verify-fixtures.mjs";

after(cleanup);


/* ---- item 8: exact verdict words */

test("exact verdicts: a word with anything else on its line, another case or a decoration is not `pass`", async () => {
  const odd = ["pass.", "pass!", "Pass", "PASS", "pass but flaky", "pass (ok)", "passed", "pass-with-flags", "pass, mostly", "pass pass", "`pass`", "pass ", "pass;", "ｐass", "pass/fail", "pass​", "p ass", "pas"];
  for (const word of odd) {
    const r = runRepo(TAP);
    const { result } = await verified("build-run", r, { tester: { edit: (l) => l.map((x) => (x === "VERIFY-RUN: pass" ? `VERIFY-RUN: ${word}` : x)) } });
    assert.equal(result.verification.passed, false, JSON.stringify(word));
    assert.equal(result.verification.verdict, "unreadable", JSON.stringify(word));
    assert.equal(result.verification.claimed, "unreadable", JSON.stringify(word));
  }
});
