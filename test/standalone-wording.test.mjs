// The standalone product names itself, not `ad`, in what users and agents read.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src");

test("doctor, setup and accept say the memory hooks", () => {
  const read = (f) => fs.readFileSync(path.join(SRC, f), "utf8");
  assert.match(read("memory-install/doctor.mjs"), /"the memory hooks and the record tools both capture here/);
  for (const f of ["memory-install/setup.mjs", "memory-install/accept.mjs"]) assert.doesNotMatch(read(f), /trust ad's hooks/, f);
});
