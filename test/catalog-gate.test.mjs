// The gate of every catalog write: the user's own terminal, data of the running version, the review
// token. The cases that need stand-ins for a terminal are skipped in an agent's shell, which refuses them.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { catalogGate, versionRefusal } from "../src/catalog/runtime/gate.mjs";
import { ownVersion } from "../src/memory/own-version.mjs";

const AGENT_SHELL = process.env.AD_TOOL_SHELL === "1";
if (!AGENT_SHELL) await import("./arm-seams.mjs");
const SEAM = { skip: AGENT_SHELL && "seam test: refused under AD_TOOL_SHELL=1" };

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-cat-gate-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const data = { version: ownVersion() };
const command = "catalog install test-first-loop";
const never = async () => assert.fail("the dialog must not be shown");
const terminal = { env: {}, isTTY: () => true, ancestry: () => ({ verdict: "terminal" }), dialog: never };

test("the agent's shell is refused, with the command to run by hand", async () => {
  const said = await catalogGate({ command, data, ...terminal, env: { AD_TOOL_SHELL: "1" } });
  assert.match(said, /No install is needed to use an item: .* carry on/, "the agent is told to go on");
  assert.match(said, /your own terminal/);
  assert.match(said, /npx -y \S+@\d+\.\d+\.\d+\S* catalog install test-first-loop/);
  assert.match(said, /Nothing changed\.$/);
});

test("data of another version, or none, is refused; the running version passes", () => {
  assert.equal(versionRefusal(data), null);
  assert.match(versionRefusal({ version: "0.0.1" }), /0\.0\.1[\s\S]*Nothing changed\.$/);
  for (const bad of [null, undefined, {}, { version: null }]) assert.match(versionRefusal(bad), /Nothing changed\.$/);
});

test("no terminal is refused", SEAM, async () => {
  assert.match(await catalogGate({ command, data, ...terminal, isTTY: () => false }), /your own terminal[\s\S]*Nothing changed\.$/);
});

test("a terminal without the review token is refused", SEAM, async () => {
  const unproven = { ...terminal, ancestry: () => ({ verdict: "unknown" }), dialog: async () => ({ ok: false, text: "no code typed" }) };
  assert.match(await catalogGate({ command, data, ...unproven }), /no code typed[\s\S]*Nothing changed\.$/);
  assert.match(await catalogGate({ command, data, ...terminal, ancestry: () => ({ verdict: "agent", agent: "helper" }) }), /helper/);
});

test("the user's terminal with a token passes; another version's data still does not", SEAM, async () => {
  assert.equal(await catalogGate({ command, data, ...terminal }), null);
  assert.match(await catalogGate({ command, data: { version: "0.0.1" }, ...terminal }), /0\.0\.1/);
  assert.equal(await catalogGate({ command, data, ...terminal, ancestry: () => ({ verdict: "unknown" }), dialog: async () => ({ ok: true }) }), null, "the dialog code proves it");
});

// The same decisions as the gate of the other write verbs (tests may import it; the runtime never does).
test("terminal, agent shell and token decisions equal the flows gate's", async (t) => {
  const { userGate } = await import("../src/flows/gate.mjs");
  const flows = async ({ env, isTTY, ancestry, dialog }) => userGate({ ancestry, dialog }, { out: () => {}, env, isTTY, root: path.join(TMP, ".agent-daemon"), home: TMP });
  const cases = {
    "agent env": { ...terminal, env: { AD_TOOL_SHELL: "1" } },
    "no terminal": { ...terminal, isTTY: () => false },
    "agent ancestry": { ...terminal, ancestry: () => ({ verdict: "agent", agent: "helper" }) },
    "dialog refused": { ...terminal, ancestry: () => ({ verdict: "unknown" }), dialog: async () => ({ ok: false, text: "no" }) },
    "dialog typed": { ...terminal, ancestry: () => ({ verdict: "unknown" }), dialog: async () => ({ ok: true }) },
    terminal,
  };
  for (const [name, at] of Object.entries(cases)) {
    // Without stand-ins only the agent-env case is the same question for both gates.
    if (AGENT_SHELL && name !== "agent env") continue;
    assert.equal((await catalogGate({ command, data, ...at })) === null, (await flows(at)) === null, name);
  }
  if (AGENT_SHELL) t.diagnostic("agent shell: only the agent-env case was compared");
});
