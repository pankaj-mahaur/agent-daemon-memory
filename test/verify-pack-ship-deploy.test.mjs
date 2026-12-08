// Shape lint for the verify-ship skill (deploy part): entry skill size,
// description budget, safety block, router over all 22 techniques, and the
// eight sections plus a recorded scaffold in each deploy reference.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "skills", "verify", "verify-ship");
const refs = join(dir, "references");

const DEPLOY = ["integration", "tap-compare", "load", "shadowing", "config", "soak"].map((t) => `deploy-${t}`);
const RELEASE = ["canary", "monitoring", "traffic-shaping", "feature-flags", "exception-tracking"].map((t) => `release-${t}`);
const POST = ["teeing", "profiling", "logs-events", "chaos", "monitoring", "ab-tests", "tracing",
  "dynamic-exploration", "rum", "auditing", "on-call"].map((t) => `post-${t}`);
const ALL = [...DEPLOY, ...RELEASE, ...POST];
const SECTIONS = ["When", "Skip when", "Steps", "Trust check", "Exit criteria", "Evidence to report", "Anti-patterns", "Scaffold"];
// Tools listed as verified in the research notes (r2 tool facts).
const VERIFIED_TOOLS = new Set(["k6", "Locust", "conftest", "kubeconform", "hadolint", "toxiproxy", "promtool", "Argo Rollouts", "py-spy"]);

const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

function frontmatterField(text, key) {
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(fm, "SKILL.md has frontmatter");
  const line = fm[1].split("\n").find((l) => l.startsWith(`${key}:`));
  if (!line) return "";
  const raw = line.slice(key.length + 1).trim();
  return raw.startsWith('"') ? JSON.parse(raw) : raw;
}

// Relative markdown links that point at files (not URLs or anchors).
function relLinks(text) {
  return [...text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)].map((m) => m[1]).filter((l) => !/^[a-z]+:/i.test(l));
}

test("verify-ship SKILL.md: name, description budget, triggers, size", () => {
  const text = read(join(dir, "SKILL.md"));
  assert.equal(frontmatterField(text, "name"), "verify-ship");
  const desc = frontmatterField(text, "description");
  const when = frontmatterField(text, "when_to_use");
  assert.ok(desc.length > 0 && when.length > 0);
  assert.ok(desc.length + when.length <= 1536, `description+when_to_use is ${desc.length + when.length} chars`);
  assert.match(desc.slice(0, 80), /deploy\/release\/rollout/, "triggers front-loaded");
  for (const w of ["k8s", "helm", "terraform", "feature flag", "canary", "SLO", "Sentry", "chaos", "runbook"]) {
    assert.ok(desc.includes(w), `description names ${w}`);
  }
  assert.ok(text.split("\n").length < 500, "SKILL.md under 500 lines");
});

test("verify-ship SKILL.md: hard safety block comes first and covers R1-R5", () => {
  const text = read(join(dir, "SKILL.md"));
  const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  assert.match(heads[0], /^HARD SAFETY/);
  const block = text.slice(text.indexOf("## HARD SAFETY"), text.indexOf("\n## ", text.indexOf("## HARD SAFETY") + 3));
  for (const r of ["R1", "R2", "R3", "R4", "R5"]) assert.ok(block.includes(`**${r}`), `safety block has ${r}`);
  assert.match(block, /production credentials/);
  assert.match(block, /terraform validate/);
  assert.match(block, /per-run OK/);
  assert.match(block, /current-context/);
  assert.match(block, /not run: tool absent/);
  assert.match(block, /only when the user asked/);
  assert.ok(block.includes("references/_safety.md"));
});

test("verify-ship router lists all 22 techniques", () => {
  const text = read(join(dir, "SKILL.md"));
  assert.equal(ALL.length, 22);
  for (const t of ALL) assert.ok(text.includes(`(references/${t}.md)`), `router links ${t}`);
  const routed = new Set([...text.matchAll(/\(references\/((?:deploy|release|post)-[a-z-]+)\.md\)/g)].map((m) => m[1]));
  assert.deepEqual([...routed].sort(), [...ALL].sort(), "router has no extra or missing technique");
});

test("verify-ship: relative links resolve (release-* and post-* checked once present)", () => {
  // TODO(integration): release-* and post-* are written on sibling branches;
  // once merged, every link below must resolve and this skip list goes away.
  const pending = new Set([...RELEASE, ...POST].map((t) => `references/${t}.md`));
  const files = [join(dir, "SKILL.md"), join(refs, "_safety.md"), ...DEPLOY.map((t) => join(refs, `${t}.md`))];
  for (const f of files) {
    for (const link of relLinks(read(f))) {
      const target = resolve(dirname(f), link);
      if (!existsSync(target) && pending.has(link)) continue;
      assert.ok(existsSync(target), `${f}: link ${link} resolves`);
    }
  }
});

test("_safety.md expands R1-R5 with forbidden commands", () => {
  const text = read(join(refs, "_safety.md"));
  for (const r of ["R1", "R2", "R3", "R4", "R5"]) assert.match(text, new RegExp(`^## ${r} `, "m"));
  for (const cmd of ["terraform apply", "helm upgrade", "kubectl apply -f", "k6 run -e BASE_URL=https://"]) {
    assert.ok(text.includes(cmd), `forbidden example: ${cmd}`);
  }
});

for (const t of DEPLOY) {
  test(`reference ${t}: eight sections, safety link, scaffold recorded`, () => {
    const file = join(refs, `${t}.md`);
    assert.ok(existsSync(file), `${t}.md exists`);
    const text = read(file);
    const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
    assert.deepEqual(heads, SECTIONS);
    assert.ok(text.includes("](_safety.md)"), "links the safety rules");
    assert.ok(text.split("\n").length < 300, `${t}.md is short`);
    const scaffold = text.slice(text.indexOf("## Scaffold"));
    assert.match(scaffold, /Result line|not run: tool absent/, "scaffold records what ran");
    assert.match(scaffold, /-> exit \d+/, "scaffold records a command and exit code");
    // Scaffolds must not hard-code a real host as the default target.
    assert.doesNotMatch(scaffold, /\|\| "https?:\/\/(?!localhost|127\.0\.0\.1)/, "default base URL is local");
    assert.doesNotMatch(scaffold, /image:\s*\S+:latest\b/, "no :latest images in scaffold code");
    // Every tool marked VERIFIED must be in the research verified set.
    for (const m of text.matchAll(/([A-Za-z][\w-]*(?: [A-Z][\w-]*)?) \(VERIFIED/g)) {
      assert.ok(VERIFIED_TOOLS.has(m[1]), `${t}: ${m[1]} is in the verified tool set`);
    }
  });
}

test("k6 scaffolds: every check has a threshold, base URL from env", () => {
  for (const t of ["deploy-load", "deploy-soak"]) {
    const s = read(join(refs, `${t}.md`));
    assert.match(s, /__ENV\.BASE_URL \|\| "http:\/\/localhost/);
    assert.match(s, /checks: \["rate>0\.99"\]/);
    assert.match(s, /http_req_failed/);
  }
});

test("server-side commands appear only with the per-run OK wording (or as forbidden / anti-patterns)", () => {
  const SERVER = /dry-run=server|terraform (plan|apply)|helm (upgrade|rollback|diff|install)|kubectl (diff|rollout|delete|apply(?![^`\n]*dry-run=client))/;
  const GUARD = /per-run OK|forbidden|[Nn]ever|needs OK/;
  const files = [join(dir, "SKILL.md"), join(refs, "_safety.md"), ...DEPLOY.map((t) => join(refs, `${t}.md`))];
  for (const f of files) {
    const text = read(f);
    for (const section of text.split(/^(?=## )/m)) {
      if (section.startsWith("## Anti-patterns")) continue;
      for (const para of section.split(/\n\s*\n/)) {
        for (const line of para.split("\n")) {
          if (!SERVER.test(line)) continue;
          const listItem = line.startsWith("- ");
          assert.ok(GUARD.test(listItem ? line : para) || (listItem && GUARD.test(section.split("\n").find((l) => /:$/.test(l)) ?? "")) || GUARD.test(line),
            `${f}: server-side command without OK wording: ${line.trim()}`);
        }
      }
    }
  }
  const safety = read(join(refs, "_safety.md"));
  assert.match(safety, /kubectl config current-context/);
  assert.match(safety, /terraform workspace show/);
  assert.match(safety, /stop and ask/);
});
