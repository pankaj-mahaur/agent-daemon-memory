// The test body shared by test/dispatch-table-golden-*.test.mjs: one file per (plugin, host) group so each stays well inside the
// per-file time limit and the groups run side by side. A mismatch names the case and the state; rewrite the goldens only on the
// commit BEFORE a refactor (AD_UPDATE_GOLDEN=1), never to make a refactor pass. AD_GOLDEN_DUMP=<file> writes the full records.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CASES, STATES, compact, goldenFile, groupOf, recordGroup } from "./dispatch-golden.mjs";

export function defineGoldenGroup(group) {
  test(`dispatch-table-golden ${group}: stdout and the state-dir snapshot match the recorded run, every case in every install state`, { timeout: 170_000, skip: process.platform === "win32" && "the goldens are recorded on POSIX: a Windows run spells paths, line ends and the tmux and process facts its own way (a Windows set is a follow-up)" }, async () => {
    const records = await recordGroup(group);
    if (process.env.AD_GOLDEN_DUMP) fs.writeFileSync(process.env.AD_GOLDEN_DUMP, JSON.stringify(records, null, 1));
    const file = goldenFile(group);
    if (process.env.AD_UPDATE_GOLDEN === "1") {
      fs.writeFileSync(file, compact(records));
      return;
    }
    assert.ok(fs.existsSync(file), `missing ${file}; AD_UPDATE_GOLDEN=1 writes it (on the commit before the change)`);
    const want = JSON.parse(fs.readFileSync(file, "utf8"));
    const have = JSON.parse(compact(records));
    const states = STATES.filter((s) => groupOf(s) === group);
    assert.equal(states.length, 8, "the matrix is plugin x ad-entries x launched x host");
    assert.equal(Object.keys(have.map).length, states.length * CASES.length, "every case ran in every state of the group");
    const bad = [];
    for (const [key, [oi, digest]] of Object.entries(have.map)) {
      const w = want.map[key];
      if (!w) bad.push(`${key}: not in the golden`);
      else if (want.outs[w[0]] !== have.outs[oi]) bad.push(`${key}: stdout\n   want ${want.outs[w[0]]}\n   have ${have.outs[oi]}`);
      else if (w[1] !== digest) bad.push(`${key}: the state dir differs (AD_GOLDEN_DUMP=<file> on both commits shows how)`);
    }
    for (const key of Object.keys(want.map)) if (!have.map[key]) bad.push(`${key}: in the golden, no longer run`);
    assert.deepEqual(bad.slice(0, 12), [], `${bad.length} case(s) differ from the recorded run`);
  });
}
