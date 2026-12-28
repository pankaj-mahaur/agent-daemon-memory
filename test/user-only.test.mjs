// The gate for the user's own settings (security/user-only.mjs): no dialog and no typed code anywhere. The user's terminal,
// an editor's or a multiplexer's included, just runs the verb; an agent's shell gets one line and nothing changes.

import "./arm-seams.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { isUserOnlyProof, userOnlyConfirm, userOnlyRefusal } from "../src/security/user-only.mjs";
import { checkReviewToken, isReviewToken, reviewToken } from "../src/memory/review-service.mjs";

const TTY = () => true;
const agent = () => ({ verdict: "agent", agent: "claude" });
const none = () => ({ verdict: "none" });

test("the user's own terminal passes at once; every agent signal refuses with one line that says to carry on", async () => {
  const c = await userOnlyConfirm({ env: {}, isTTY: TTY, ancestry: none });
  assert.equal(c.ok, true);
  assert.equal(isUserOnlyProof(c.proof), true);
  assert.equal(isUserOnlyProof({}), false);
  assert.equal(isReviewToken((await reviewToken({ env: {}, isTTY: TTY, ancestry: none })).token), true);
  for (const o of [{ env: { AD_TOOL_SHELL: "1" }, isTTY: TTY, ancestry: none }, { env: {}, isTTY: () => false, ancestry: none }, { env: {}, isTTY: TTY, ancestry: agent }]) {
    for (const text of [userOnlyRefusal(o), (await userOnlyConfirm(o)).text, checkReviewToken(o).refused]) {
      assert.match(text, /the user's.*Nothing changed; carry on without it\.$/);
      assert.ok(!text.includes("\n"));
    }
  }
});
