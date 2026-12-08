// Verification discovery (verification plan D15): the session-start line naming
// verify-run shows once per project, then stays silent; install prints one line.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { discoveryFile, discoveryLine, verifyDiscovery } from "../src/memory/verify-discovery.mjs";
import { verifyLine } from "../src/memory-install/install.mjs";
import { COMMAND_HOSTS } from "../src/memory-install/command-skills.mjs";

// The two command hosts: the plugin host and the launcher host (typed with a dollar sign).
const [PLUGIN_HOST, LAUNCHER_HOST] = COMMAND_HOSTS;

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "ad-verify-disc-"));
after(() => fs.rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

test("once per project: the first session start shows the line, later ones stay silent", async () => {
  const root = path.join(ROOT, "a");
  const first = await verifyDiscovery({ key: "proj-1", host: PLUGIN_HOST, root });
  assert.equal(first, discoveryLine(PLUGIN_HOST));
  assert.match(first, /`\/agent-daemon-memory:verify-run` checks this diff/);
  assert.equal(await verifyDiscovery({ key: "proj-1", host: PLUGIN_HOST, root }), null, "second session: silent");
  assert.equal(await verifyDiscovery({ key: "proj-1", host: LAUNCHER_HOST, root }), null, "silent on another host too");
  assert.ok(await verifyDiscovery({ key: "proj-2", host: PLUGIN_HOST, root }), "another project still gets it once");
  const saved = JSON.parse(fs.readFileSync(discoveryFile(root), "utf8"));
  assert.deepEqual(Object.keys(saved.shown).sort(), ["proj-1", "proj-2"]);
  assert.equal(discoveryFile(root), path.join(root, "verify", "discovery.json"), "under the engine's state folder");
});

test("each host's typed form; no project key or a broken flag file → no line, never a repeat", async () => {
  assert.match(discoveryLine(LAUNCHER_HOST), /`\$agent-daemon-memory-verify-run`/);
  assert.match(discoveryLine(null), /`\/agent-daemon-memory:verify-run`/);
  const root = path.join(ROOT, "b");
  assert.equal(await verifyDiscovery({ key: null, root }), null);
  fs.mkdirSync(path.join(root, "verify"), { recursive: true });
  fs.writeFileSync(discoveryFile(root), "{not json");
  assert.equal(await verifyDiscovery({ key: "p", root }), null);
  assert.equal(fs.readFileSync(discoveryFile(root), "utf8"), "{not json", "a file it can't read is left alone");
});

test("the hook's spelling matches the command renderer's on every host", async () => {
  const { invocation } = await import("../src/memory-install/command-skills.mjs");
  const { HOST_IDS } = await import("../src/memory/host-ids.mjs");
  for (const h of HOST_IDS.filter((x) => x !== "ad")) assert.ok(discoveryLine(h).includes(`\`${invocation(h, "verify-run")}\``), h);
});

test("install's line names each host's command once", () => {
  const line = verifyLine([PLUGIN_HOST, LAUNCHER_HOST, LAUNCHER_HOST]);
  assert.equal(line.match(/verify-run/g).length, 2);
  assert.match(line, /`\/agent-daemon-memory:verify-run` or `\$agent-daemon-memory-verify-run`/);
});
