// packs-2 P0.1a: the generated plugin hooks.json (build-host-packages) is byte for byte what it was before the step tables. It is
// built here, not read from the tracked tree, so a stale tree cannot hide a change. test/golden/plugin-hooks.json.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NAME, build } from "../scripts/build-host-packages.mjs";
import { assertGolden } from "../testkit/golden.mjs";

test("hooks-json-golden: the plugin's generated hooks.json is unchanged", () => {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "hooks-json-golden-")));
  try {
    build({ out: path.join(tmp, "out"), targets: ["claude-code"] });
    const text = fs.readFileSync(path.join(tmp, "out", "claude-code", "plugins", NAME, "hooks", "hooks.json"), "utf8");
    assertGolden("plugin-hooks.json", text);
    const tracked = fs.readFileSync(new URL(`../plugins/${NAME}/hooks/hooks.json`, import.meta.url), "utf8");
    assert.equal(tracked.replace(/\r\n/g, "\n"), text, "the tracked plugins/ tree is the built one (npm run build)");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
