// verify-ship post-release references: sections, size, shared-rule links, no brand word.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "skills", "verify", "verify-ship", "references");
const NAMES = ["teeing", "profiling", "logs-events", "chaos", "monitoring", "ab-tests", "tracing",
  "dynamic-exploration", "rum", "auditing", "on-call"].map((n) => `post-${n}.md`);
const SECTIONS = ["When", "Skip when", "Steps", "Trust check", "Exit criteria", "Evidence", "Anti-patterns", "Scaffold"];
const read = (f) => readFileSync(path.join(DIR, f), "utf8").replace(/\r\n/g, "\n");

test("brand lint passes on these files", () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "check-brand.mjs"), "--json"], { cwd: ROOT, encoding: "utf8" });
  const out = r.stdout;
  for (const f of NAMES) assert.ok(!out.includes(`verify-ship/references/${f}`), f);
});

test("exactly the 11 post-release references exist", () => {
  assert.deepEqual(readdirSync(DIR).filter((f) => f.startsWith("post-")).sort(), [...NAMES].sort());
});

for (const f of NAMES) {
  test(`${f}: 8 sections in order, size, safety and shared links`, () => {
    const s = read(f);
    const heads = [...s.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(heads, SECTIONS);
    const lines = s.split("\n").length;
    assert.ok(lines >= 40 && lines <= 200, `${lines} lines`);
    assert.ok(s.includes("](../references/_safety.md)"));
    assert.ok(s.includes("](../../verify-tests/references/_core.md)"));
    assert.ok(s.includes("](../../verify-tests/references/_evidence.md)"));
  });

  test(`${f}: scaffold has code, a run command and a result line`, () => {
    const sc = read(f).split("## Scaffold")[1];
    assert.match(sc, /```js\n/);
    assert.match(sc, /\*\*Ran:\*\* (`[^`]+` \(|not run: tool absent \()/);
    assert.match(sc, /\*\*Result:\*\* \S/);
    assert.match(sc, /\*\*Trust check:\*\* \S/);
  });

  test(`${f}: tool-absent rule and approval rule are present`, () => {
    const s = read(f);
    assert.ok(s.includes('report "not run: tool absent" and ask'));
    assert.ok(s.includes("needs user approval"));
  });

  test(`${f}: every relative link resolves`, () => {
    for (const [, target] of read(f).matchAll(/\]\(([^)#\s]+)\)/g)) {
      if (/^[a-z]+:/i.test(target)) continue;
      const p = path.resolve(DIR, target);
      // _safety.md is written by a sibling part; check it once it is on the branch.
      if (target.endsWith("_safety.md") && !existsSync(p)) continue;
      assert.ok(existsSync(p), `${f} -> ${target}`);
    }
  });
}
