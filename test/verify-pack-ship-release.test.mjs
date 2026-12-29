// Lint for the verify-ship release references: shape, links, safety rules, and
// the content each scaffold must keep (so a reference cannot drift into an
// anti-pattern it bans).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "skills", "verify", "verify-ship", "references");
const REFS = ["canary", "monitoring", "traffic-shaping", "feature-flags", "exception-tracking"];
const SECTIONS = ["When", "Skip when", "Steps", "Trust check", "Exit criteria", "Evidence to report", "Anti-patterns", "Scaffold"];
const read = (r) => readFileSync(join(dir, `release-${r}.md`), "utf8").replace(/\r\n?/g, "\n");
const scaffold = (r) => { const t = read(r); return t.slice(t.indexOf("## Scaffold")); };
// Only the code blocks of the scaffold: prose may name a planted bug.
const code = (r) => [...scaffold(r).matchAll(/```\w*\n([\s\S]*?)```/g)].map((m) => m[1]).join("\n");

for (const r of REFS) {
  test(`release-${r}: sections, links, size, scaffold record`, () => {
    assert.ok(existsSync(join(dir, `release-${r}.md`)));
    const text = read(r);
    assert.deepEqual([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim()), SECTIONS);
    for (const l of ["../references/_safety.md", "../../verify-tests/references/_core.md", "../../verify-tests/references/_evidence.md"]) assert.ok(text.includes(l), l);
    assert.ok(text.split("\n").length < 300);
    assert.ok(Buffer.byteLength(text) < 12 * 1024);
    const s = scaffold(r);
    const head = s.slice(0, s.indexOf("```"));
    assert.match(head, /^\*\*Ran:\*\* `[^`]+` \(.+\)$/m);
    assert.match(head, /^\*\*Result:\*\* \S/m);
    assert.match(head, /^\*\*Trust check:\*\* \S/m);
  });

  test(`release-${r}: every relative link resolves`, () => {
    for (const [, target] of read(r).matchAll(/\]\(([^)#\s]+)\)/g)) {
      if (/^[a-z]+:/i.test(target)) continue;
      assert.ok(existsSync(join(dir, target)), `${target} resolves`);
    }
  });

  test(`release-${r}: remote gate, loosened settings, downloads, secrets`, () => {
    const text = read(r);
    assert.match(text, /kubectl config current-context/);
    assert.match(text, /per-run user OK/);
    assert.match(text, /flag service/);
    assert.match(text, /skip the step and report it as not run/);
    assert.match(text, /Never read or use prod credentials or secrets/);
    assert.match(text, /flipped flag default in the diff is listed in the report for the user to see/);
    assert.match(text, /any download[^.]*is skipped and reported/);
    assert.doesNotMatch(text, /temporary[^.\n]*is fine/i);
    for (const line of text.split("\n")) {
      if (/--dry-run=server|kubectl (apply|argo rollouts promote)|helm (install|upgrade|rollback)|terraform (plan|apply)|\bpromote\b/.test(line)) {
        assert.match(line, /remote gate|human|never/i, `ungated: ${line.trim()}`);
      }
      assert.doesNotMatch(line, /\b(the )?agent (runs|applies|promotes)\b/i, `agent acts: ${line.trim()}`);
    }
  });
}

test("canary scaffold: new metric in dry run with failureLimit, human pause, no auto 100%, Flagger confirm", () => {
  const s = code("canary");
  const dry = s.match(/- name: [\w-]+\n(?:\s+\S.*\n)*?\s+dryRun: true\n(?:\s+\S.*\n)*?/);
  assert.ok(dry, "a metric with dryRun: true");
  assert.match(dry[0], /failureLimit: \d/, "dry-run metric sets failureLimit");
  assert.doesNotMatch(s, /dryRun: false/);
  assert.match(s, /- pause: \{\}/);
  assert.doesNotMatch(s, /setWeight: 100/);
  for (const k of ["threshold:", "maxWeight:", "stepWeight:", "type: confirm-promotion"]) assert.ok(s.includes(k), k);
});

test("monitoring scaffold: every alert has runbook_url and severity; a quiet case", () => {
  const s = code("monitoring");
  const alerts = s.split(/\n\s+- alert: /).slice(1);
  assert.ok(alerts.length > 0);
  for (const a of alerts) {
    const body = a.split(/\n```/)[0];
    assert.match(body, /runbook_url: /);
    assert.match(body, /severity: /);
  }
  assert.match(s, /exp_alerts: \[\]/, "a series that must not fire");
});

test("traffic scaffold: weights sum to 100, maxEjectionPercent below 100", () => {
  const s = code("traffic-shaping");
  const w = [...s.matchAll(/weight: (\d+)/g)].map((m) => Number(m[1]));
  assert.equal(w.reduce((a, b) => a + b, 0), 100);
  const m = s.match(/maxEjectionPercent: (\d+)/);
  assert.ok(m && Number(m[1]) < 100);
});

test("flags scaffold: registry default off with owner, expiry, cleanup", () => {
  const s = code("feature-flags");
  const entries = [...s.matchAll(/"[\w-]+": \{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(entries.length > 0);
  for (const e of entries) {
    assert.match(e, /default: false/);
    for (const f of ["owner:", "expires:", "cleanup:"]) assert.ok(e.includes(f), f);
  }
  assert.match(read("feature-flags"), /New flags default off/);
  assert.doesNotMatch(s, /default: true/);
});

test("exception scaffold: PII off, IPs scrubbed beyond the user", () => {
  const text = read("exception-tracking");
  assert.doesNotMatch(text, /sendDefaultPii: true(?!` to)/);
  assert.match(text, /sendDefaultPii: false/);
  for (const k of ["remote_addr", "x-forwarded-for", "REMOTE_ADDR", "X-Forwarded-For"]) assert.ok(text.includes(k), k);
});
