// verify-ui skill pack: frontmatter, size budgets, the 8 sections, the hard rules,
// and every scaffold extracted and run: green as shipped, red with its documented break.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "verify", "verify-ui");
const REFS = ["acceptance", "ui-ux", "accessibility", "usability", "e2e-smoke"];
const SECTIONS = ["When", "Skip when", "Steps", "Trust check", "Exit criteria", "Evidence to report", "Anti-patterns", "Scaffold"];
const read = (p) => readFileSync(p, "utf8").replace(/\r\n?/g, "\n"); // Windows checkouts may use CRLF
const skill = read(path.join(ROOT, "SKILL.md"));
const ref = (r) => read(path.join(ROOT, "references", `${r}.md`));
const FILES = ["SKILL.md", ...REFS.map((r) => `references/${r}.md`)];
const section = (text, name) => text.split(/^## /m).find((s) => s.startsWith(`${name}\n`))?.slice(name.length + 1) ?? "";
const blocks = (text, lang) => [...text.matchAll(new RegExp("```" + lang + "\\n([\\s\\S]*?)\\n```", "g"))].map((m) => m[1]);

function field(name) {
  const m = skill.match(new RegExp(`^${name}: "((?:[^"\\\\]|\\\\.)*)"$`, "m"));
  assert.ok(m, `frontmatter has ${name}`);
  return JSON.parse(`"${m[1]}"`);
}

test("SKILL.md frontmatter: triggers first, description + when_to_use within 1,536 chars", () => {
  assert.match(skill, /^---\nname: verify-ui\n/);
  const desc = field("description");
  const when = field("when_to_use");
  assert.ok(desc.length + when.length <= 1536, `${desc.length + when.length} chars`);
  assert.ok(desc.startsWith("UI/component/page/style change"), "triggers are front-loaded");
  for (const t of ["accessibility", "visual change", "end-to-end flow", "before showing a UI as done"]) assert.ok(desc.includes(t), t);
});

test("SKILL.md body under 500 lines, routes to every reference and the shared core files", () => {
  assert.ok(skill.split("\n").length < 500);
  for (const r of REFS) assert.ok(skill.includes(`references/${r}.md`), r);
  assert.ok(skill.includes("../verify-tests/references/_core.md"));
  assert.ok(skill.includes("../verify-tests/references/_evidence.md"));
  assert.ok(skill.includes("verify.mjs"));
});

test("SKILL.md keeps its hard rules", () => {
  assert.match(skill, /Never claim a usability pass/);
  assert.match(skill, /Never accept new visual baselines without a human/);
  assert.match(skill, /No `sleep`\/fixed waits/);
  assert.match(skill, /Select by role, label or test id, never by CSS class/);
  assert.match(skill, /not run: tool absent/);
  assert.match(skill, /is skipped and reported, unless the user already asked for it/);
});

test("references: exactly the five technique files (shared core lives in verify-tests)", () => {
  assert.deepEqual(readdirSync(path.join(ROOT, "references")).sort(), REFS.map((r) => `${r}.md`).sort());
});

for (const r of REFS) {
  test(`reference ${r}: 8 sections, non-empty trust checks, scaffold lines, links core`, () => {
    const text = ref(r);
    assert.deepEqual([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]), SECTIONS);
    for (const s of SECTIONS) assert.match(section(text, s), /\S/, `${r}: ${s} is empty`);
    assert.match(section(text, "Trust check"), /^- \S.{20,}/m, `${r}: trust check has a real step`);
    const scaffold = section(text, "Scaffold");
    assert.match(scaffold, /^\*\*Ran:\*\* `[^`]+` \(.+\)$/m);
    assert.match(scaffold, /^\*\*Result:\*\* \S/m);
    assert.match(scaffold, /^\*\*Trust check:\*\* \S.{10,}/m, `${r}: scaffold trust check`);
    assert.ok(text.includes("../../verify-tests/references/_core.md"));
    assert.ok(text.includes("../../verify-tests/references/_evidence.md"));
    assert.ok(text.split("\n").length < 500);
    assert.match(text, /not run: tool absent/);
    assert.match(text, /approval/);
  });
}

test("scaffold code commits none of the banned patterns", () => {
  for (const r of REFS) {
    for (const code of blocks(section(ref(r), "Scaffold"), "(?:js|html)")) {
      assert.doesNotMatch(code, /waitForTimeout|setTimeout|\bsleep\b/, `${r}: sleep-style wait`);
      assert.doesNotMatch(code, /locator\(\s*["'`]\./, `${r}: CSS-class selector`);
      assert.doesNotMatch(code, /--update-snapshots|backstopjs (approve|reference)/, `${r}: baseline update`);
    }
  }
  assert.match(ref("ui-ux"), /backstopjs reference[^\n]*overwrites/);
});

test("ui-ux visual threshold stays at or below 0.1 %", () => {
  const code = blocks(section(ref("ui-ux"), "Scaffold"), "js")[0];
  const th = Number(code.match(/THRESHOLD = ([\d.]+)/)?.[1]);
  assert.ok(th > 0 && th <= 0.001, `THRESHOLD ${th}`);
});

test("every relative markdown link resolves", () => {
  for (const f of FILES) {
    for (const m of read(path.join(ROOT, f)).matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1].split("#")[0];
      if (!target || /^[a-z]+:/i.test(target)) continue;
      assert.ok(existsSync(path.join(ROOT, path.dirname(f), target)), `${f} -> ${m[1]}`);
    }
  }
});

// Tools confirmed in the verified round of the tool research (plan r2-tools.md).
const R2_VERIFIED = ["Playwright", "@axe-core/playwright", "BackstopJS", "Lighthouse CI"];
test("every (VERIFIED) mark names a tool from the verified set", () => {
  let n = 0;
  for (const f of FILES) {
    for (const line of read(path.join(ROOT, f)).split("\n").filter((l) => l.includes("(VERIFIED)"))) {
      n++;
      assert.ok(R2_VERIFIED.some((t) => line.includes(`${t} (VERIFIED)`) || line.includes(`\`${t}\` (VERIFIED)`)), `${f}: ${line}`);
    }
  }
  assert.ok(n >= 6);
});

// Extract each scaffold into a temp folder and run it as shipped (exit 0) and with
// the break its Trust check line documents (non-zero exit).
test("every scaffold runs green, and red with its documented break", (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "verify-ui-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const js = (r) => blocks(section(ref(r), "Scaffold"), "js")[0];
  const page = blocks(section(ref("acceptance"), "Scaffold"), "html")[0];
  const files = { "page.html": page, "acceptance-check.mjs": js("acceptance"), "visual-diff.mjs": js("ui-ux"),
    "a11y-check.mjs": js("accessibility"), "usability-checklist.mjs": js("usability"), "smoke.mjs": js("e2e-smoke") };
  for (const [name, body] of Object.entries(files)) writeFileSync(path.join(dir, name), body + "\n");
  const brk = (name, from, to) => {
    const changed = page.replace(from, to);
    assert.notEqual(changed, page, `break for ${name} applies`);
    writeFileSync(path.join(dir, name), changed);
    return name;
  };
  const run = (...args) => spawnSync(process.execPath, args, { cwd: dir, encoding: "utf8", timeout: 20000 });
  const green = (...args) => { const r = run(...args); assert.equal(r.status, 0, `${args.join(" ")}: ${r.stdout}${r.stderr}`); return r; };
  const red = (...args) => { const r = run(...args); assert.notEqual(r.status, 0, `${args.join(" ")} should fail: ${r.stdout}`); };

  green("acceptance-check.mjs", "page.html");
  red("acceptance-check.mjs", brk("nohandler.html", 'document.getElementById("error").hidden = false;', ""));
  green("visual-diff.mjs", "10");
  red("visual-diff.mjs", "14");
  green("a11y-check.mjs", "page.html");
  red("a11y-check.mjs", brk("noalt.html", ' alt="Shop logo"', ""));
  green("smoke.mjs", "page.html");
  red("smoke.mjs", brk("renamed.html", "Create account", "Join"));
  const out = green("usability-checklist.mjs").stdout;
  assert.match(out, /NOT RUN/);
  assert.doesNotMatch(out, /\bpass(ed)?\b/i, "usability output never records a pass");
});
