// The standalone product names itself, not `ad`, in what users and agents read.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { selfProtectDecision } = await import("../src/hooks/tool-before.mjs");
const { PRODUCT } = await import("../src/product.mjs");
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src");

test("self-protection's block reason names the product, not ad's", () => {
  const d = JSON.stringify(selfProtectDecision({ decision: "deny", why: "a change to x", class: "d" }, {}, "claude"));
  assert.ok(d.includes(`${PRODUCT.displayName}'s self-protection stops this call`), d);
  assert.doesNotMatch(d, /ad's self-protection/);
});

test("doctor, setup and accept say the memory hooks", () => {
  const read = (f) => fs.readFileSync(path.join(SRC, f), "utf8");
  assert.match(read("memory-install/doctor.mjs"), /"the memory hooks and the record tools both capture here/);
  for (const f of ["memory-install/setup.mjs", "memory-install/accept.mjs"]) assert.doesNotMatch(read(f), /trust ad's hooks/, f);
  assert.doesNotMatch(read("hooks/self-protect.mjs"), /marker ad's hooks use/);
});
