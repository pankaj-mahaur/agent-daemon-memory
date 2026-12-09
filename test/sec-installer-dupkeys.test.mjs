// Installer security: a JSON(C) config with a duplicate key is read differently by different
// tools, so the installer refuses to edit it and names the key.
import assert from "node:assert/strict";
import { test } from "node:test";
import { duplicateKeyError, findDuplicateKey } from "../src/memory-install/dup-keys.mjs";
import { parseJson, planJsonAdd } from "../src/memory-install/edit-json.mjs";
import { parseSettings } from "../src/memory-install/setup.mjs";

test("findDuplicateKey: top level, nested, inside arrays; comments and trailing commas are fine", () => {
  assert.deepEqual(findDuplicateKey('{"a":1,"a":2}')?.key, "a");
  assert.deepEqual(findDuplicateKey('{"x":{"y":1,"z":{"k":1,"k":2}}}')?.key, "k");
  assert.deepEqual(findDuplicateKey('{"l":[{"q":1},{"q":1,"q":2}]}')?.key, "q");
  assert.equal(findDuplicateKey('{"a":1,"b":{"a":2},/* c */"c":[{"a":1},{"a":2},],}'), null);
  assert.equal(findDuplicateKey(""), null);
  assert.equal(findDuplicateKey('﻿{"a":1}'), null);
  assert.match(duplicateKeyError('{"a":1,"a":2}'), /key "a" twice/);
});

test("parseSettings and parseJson refuse a duplicate key; the settings root is still there for readers", () => {
  const text = '{"hooks":{},"hooks":{"x":1}}';
  const s = parseSettings(text);
  assert.equal(s.ok, false);
  assert.match(s.error, /twice/);
  assert.ok(s.root, "last key wins for a reader");
  const j = parseJson('{"mcpServers":{"a":{}},"mcpServers":{}}');
  assert.equal(j.ok, false);
  assert.match(j.error, /twice/);
  assert.equal(parseSettings('{"hooks":{}}').ok, true);
});

test("planJsonAdd refuses a mcp.json with a duplicate key", () => {
  const r = planJsonAdd('{"mcpServers":{},"mcpServers":{"x":{}}}', { command: "node", args: [] }, {});
  assert.equal(r.action, "refuse");
  assert.match(r.reason, /twice/);
});
