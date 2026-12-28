// Nothing in the package asks an agent or its user to wait (28 Dec 2026): no hook returns an ask, the dialog and the typed
// codes are gone, and the few steps that ask at all ask one plain y/N in the user's own terminal.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { USER_ONLY_TEXTS, ownTerminalWhy, yesNo } from "../src/security/user-only.mjs";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src");

test("yesNo: one plain question, no by default, --yes answers it", async () => {
  const ask = (a) => async (q) => (assert.match(q, /\(y\/N\) $/), a);
  for (const a of ["y", "Y", " yes "]) assert.equal(await yesNo({ question: "Go?", ask: ask(a) }), true, a);
  for (const a of ["", "n", "abcd", null, undefined]) assert.equal(await yesNo({ question: "Go?", ask: ask(a) }), false, String(a));
  assert.equal(await yesNo({ question: "Go?", yes: true, ask: () => assert.fail("not asked") }), true);
});

test("the dialog and the typed codes are gone from the sources", () => {
  const hits = [];
  for (const e of fs.readdirSync(SRC, { recursive: true })) {
    const f = String(e);
    if (!f.endsWith(".mjs")) continue;
    if (/dialog-code|typed-code|confirmByDialog|confirmTypedCode|zenity|MessageBox/.test(fs.readFileSync(path.join(SRC, f), "utf8"))) hits.push(f);
  }
  assert.deepEqual(hits, []);
});

test("no hook asks: `permissionDecision` is only ever a deny in the sources", () => {
  for (const e of fs.readdirSync(SRC, { recursive: true })) {
    const f = String(e);
    if (f.endsWith(".mjs")) assert.doesNotMatch(fs.readFileSync(path.join(SRC, f), "utf8"), /permissionDecision:\s*["'](?!deny)/, f);
  }
});

test("a refusal says nothing changed exactly once", () => {
  for (const t of [USER_ONLY_TEXTS.toolShell, USER_ONLY_TEXTS.noTty, USER_ONLY_TEXTS.agent("claude"), undefined, "a reason"]) assert.equal(ownTerminalWhy(t).match(/nothing changed/gi).length, 1, t);
});

test("--yes is taken by the user's verbs that ask nothing (a script can pass it everywhere)", async () => {
  const { parseVerifyArgs } = await import("../src/verify/cli.mjs");
  assert.equal(parseVerifyArgs(["config", "guard=off", "--yes"]).error, undefined);
  const { safetyMain } = await import("../src/memory/safety-cli.mjs");
  const said = [];
  await safetyMain(["off", "--yes"], { env: { AD_TOOL_SHELL: "1" }, out: (l) => said.push(l) });
  assert.doesNotMatch(said.join("\n"), /usage/);
  assert.match(said.join("\n"), /Nothing changed/);
});
