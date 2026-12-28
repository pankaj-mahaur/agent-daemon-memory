import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "skills", "verify", "verify-security");
const REFS = ["threat-modeling", "penetration", "static-security", "dependency-review", "security-regression"];
const SECTIONS = ["When", "Skip when", "Steps", "Trust check", "Exit criteria", "Evidence to report", "Anti-patterns", "Scaffold"];
const files = [["SKILL.md", path.join(DIR, "SKILL.md")], ...REFS.map((r) => [r, path.join(DIR, "references", `${r}.md`)])];
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(m, "frontmatter present");
  const field = (k) => {
    const f = new RegExp(`^${k}:\\s*"((?:[^"\\\\]|\\\\.)*)"\\s*$`, "m").exec(m[1]);
    return f ? JSON.parse(`"${f[1]}"`) : "";
  };
  return { name: field("name") || /^name:\s*(\S+)/m.exec(m[1])?.[1], description: field("description"), when: field("when_to_use") };
}

test("SKILL.md frontmatter: name, description + when_to_use <= 1536 chars, triggers first", () => {
  const fm = frontmatter(read(path.join(DIR, "SKILL.md")));
  assert.equal(fm.name, "verify-security");
  assert.ok(fm.description.length > 0 && fm.when.length > 0);
  assert.ok(fm.description.length + fm.when.length <= 1536, `length ${fm.description.length + fm.when.length}`);
  assert.match(fm.description.slice(0, 80), /auth, session or permissions change/);
});

const refText = (r) => read(path.join(DIR, "references", `${r}.md`));
const section = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `section ${head}`);
  const j = text.indexOf("\n## ", i + 1);
  return text.slice(i, j < 0 ? undefined : j);
};

test("SKILL.md opens with the safety block, and the block holds every rule", () => {
  const body = read(path.join(DIR, "SKILL.md")).replace(/^---[\s\S]*?\n---\n/, "");
  assert.match(/^## (.+)$/m.exec(body)[1], /^Safety/);
  const safety = section("\n" + body, "Safety rules (read first, always apply)");
  const rules = [
    /^- Never scan, probe or attack a system you do not own\./m,
    /^- Dynamic scans run against localhost only\. Any other host is skipped and reported, unless the user's own request names that exact URL as a target they own\. Never production, never a third-party host\./m,
    /^- Never exfiltrate data\./m,
    /^- Never use found credentials/m,
    /^- Evidence never holds a secret value\./m,
    /^- Never read production credentials or production \.env files\. For staging, use only credentials the user provides for this run\./m,
    /^- Never add a tool, dependency, config or download on your own\./m,
    /any download is skipped and reported, unless the user already asked for it; pin the version or digest then\./,
    /^- Any new ignore, nosec, nosemgrep, \.gitleaksignore or --ignore-vuln entry, or a change to an audit level or CI gate, needs the user's explicit decision and is listed in the evidence\./m,
  ];
  for (const r of rules) assert.match(safety, r);
});

test("penetration keeps its localhost-only banner and a localhost scaffold target", () => {
  const t = refText("penetration");
  assert.match(t, /^\*\*Localhost only\. Any other host is skipped and reported, unless the user's own request names that exact URL as a staging target they own\. Never a third-party host, never production\.\*\*$/m);
  const urls = [...section(t, "Scaffold").matchAll(/zap-baseline\.py -t (\S+?)`?(?:\s|$)/g)].map((m) => m[1]);
  assert.ok(urls.length > 0, "scaffold has a -t target");
  for (const u of urls) assert.match(u, /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/, u);
});

test("secret scanner scaffold never prints a value", () => {
  const sc = section(refText("static-security"), "Scaffold");
  assert.doesNotMatch(sc, /console\.(log|error)\([^)]*\bline\b/);
  const logs = [...sc.matchAll(/console\.log\((`[^`]*`)\)/g)].map((m) => m[1]);
  assert.deepEqual(logs, ["`${f}:${i + 1} ${name}`", "`files=${files.length} hits=${hits}`"]);
  assert.match(sc, /process\.exit\(2\)/);
});

test("anti-patterns ban suppressions, baselines, gate lowering and secret pasting", () => {
  const ap = section(refText("static-security"), "Anti-patterns");
  for (const r of [/nosec/, /nosemgrep/, /\.gitleaksignore/, /baseline/, /Lowering --audit-level or the CI gate/, /Pasting a found secret/]) assert.match(ap, r);
  assert.match(section(refText("dependency-review"), "Anti-patterns"), /Lowering --audit-level or the CI gate/);
  assert.match(refText("static-security"), /working tree only\. Use gitleaks on history/);
});

for (const [label, p] of files) {
  test(`${label}: all 8 sections in order, under 500 lines, links shared rules`, () => {
    const text = read(p);
    const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
    let at = -1;
    for (const s of SECTIONS) {
      const i = heads.indexOf(s);
      assert.ok(i > at, `section "${s}" missing or out of order in ${label}`);
      at = i;
    }
    assert.ok(text.split("\n").length < 500);
    assert.match(text, /_core\.md/);
    assert.match(text, /_evidence\.md/);
  });
}

test("SKILL.md routes to every reference and uses the engine when present", () => {
  const text = read(path.join(DIR, "SKILL.md"));
  for (const r of REFS) assert.match(text, new RegExp(`references/${r}\\.md`));
  assert.match(text, /verify\.mjs/);
});

test("no reference stores a real-looking secret", () => {
  for (const [, p] of files) {
    const text = read(p);
    assert.doesNotMatch(text, /\bAKIA[0-9A-Z]{16}\b/);
    assert.doesNotMatch(text, /\bgh[pousr]_[A-Za-z0-9]{36,}\b/);
  }
});

test("every relative markdown link resolves", () => {
  for (const [label, p] of files) {
    for (const m of read(p).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      const target = m[1];
      if (/^[a-z]+:/i.test(target)) continue;
      assert.ok(existsSync(path.resolve(path.dirname(p), target)), `${label}: broken link ${target}`);
    }
  }
});

// Tools confirmed against their docs in the plan's tool research (r2-tools.md).
const VERIFIED_TOOLS = new Set(["stryker", "mutmut", "cargo-mutants", "pit", "gremlins", "jazzer.js", "atheris", "ruff",
  "golangci-lint", "cargo-llvm-cov", "schemathesis", "playwright", "backstopjs", "lighthouse ci", "zap baseline", "pytm",
  "k6", "locust", "conftest", "kubeconform", "hadolint", "toxiproxy", "promtool", "argo rollouts", "py-spy", "kani"]);

test("every tool marked verified is in the verified set", () => {
  for (const [label, p] of files) {
    let n = 0;
    for (const m of read(p).matchAll(/([A-Za-z][\w.\-]*(?: [A-Za-z][\w.\-]*)?)\s*\(VERIFIED[):]/g)) {
      assert.ok(VERIFIED_TOOLS.has(m[1].trim().toLowerCase()), `${label}: "${m[1]}" marked verified but not in r2 set`);
      n++;
    }
    if (label === "penetration" || label === "threat-modeling") assert.ok(n > 0, `${label}: expected a verified tool`);
  }
});

test("downloads are skipped unless asked for: the old blanket npx/uvx/docker wording is gone", () => {
  for (const [label, p] of files) {
    assert.doesNotMatch(read(p), /temporary npx, uvx or docker run that writes no repo files is fine/, label);
  }
  assert.match(read(path.join(DIR, "SKILL.md")), /any download[^.]*is skipped and reported/);
});
