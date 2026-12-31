// One line at the right moment (src/packs/catalog-moments.mjs and checks-moment.mjs): the catalog item that fits what the user asked for, and
// the project's checks once code has changed in a second file. Which prompts and calls get one, which stay silent, and the real hook's answer.

import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { adRoot } from "../src/ad-root.mjs";
import { dispatchHook } from "../src/hooks/dispatch.mjs";
import { MOMENTS, MOMENT_MAX_WORDS, catalogMoment, catalogServed, momentOf, momentText, requestText } from "../src/packs/catalog-moments.mjs";
import { changedCode, checksMoment, checksText } from "../src/packs/checks-moment.mjs";
import { CATALOG_TOPICS, GUIDE_DIR } from "../src/packs/guide.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { assertFakeHome } from "../testkit/real-home-guard.mjs";

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "guide-moments-")));
after(async () => {
  (await import("../src/memory/episodic.mjs")).closeDb();
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
Object.assign(process.env, { HOME: home, USERPROFILE: home, AD_ROOT: path.join(home, ".agent-daemon") });
for (const k of ["AD_PACKS_ENABLED", "AD_GUIDE_MOMENTS", "AD_CATALOG_SERVE", "CLAUDE_CONFIG_DIR", "CLAUDE_PROJECT_DIR"]) delete process.env[k];
beforeEach(() => assertFakeHome("guide-moments"));

let n = 0;
function project(checks = ["tests", "lint"]) {
  const dir = path.join(home, "work", `app-${++n}`);
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  const key = packProjectKey(dir, { create: true });
  const folder = path.join(adRoot(), ...GUIDE_DIR);
  fs.mkdirSync(folder, { recursive: true });
  if (checks) fs.writeFileSync(path.join(folder, `${key}.json`), JSON.stringify({ v: 1, notes: 0, checks, checkedAt: Date.now() }));
  return dir;
}
const hook = async (event, input) => (await dispatchHook(event, input, { host: "claude-code", plugin: true })).output ?? {};

test("every kind names an accepted item of the catalog", () => {
  const index = fs.readFileSync(fileURLToPath(new URL("../catalog/INDEX.md", import.meta.url)), "utf8");
  const rows = new Map(index.split("\n").filter((l) => l.startsWith("| ")).map((l) => l.split("|").map((c) => c.trim())).map((c) => [c[1], c]));
  for (const [id, about] of MOMENTS) {
    assert.ok(rows.has(id), `${id} is no item`);
    assert.equal(rows.get(id)[4], "accepted", id);
    assert.notEqual(rows.get(id)[3], "experimental", id);
    assert.ok(about.length <= 70, id);
  }
  assert.equal(new Set(MOMENTS.map(([id]) => id)).size, MOMENTS.length);
});

test("what a prompt asks for", () => {
  for (const [prompt, id] of [
    ["The checkout test is flaky on CI, please sort it out", "flake-hunt"],
    ["our login tests fail randomly since Monday", "flake-hunt"],
    ["Write up a post-mortem for yesterday's downtime", "incident-postmortem"],
    ["roll back the last deploy, the shop shows a blank page", "rollback-release"],
    ["Add a column for the birthday to the customers table", "schema-change"],
    ["write a migration that drops the old sessions table", "schema-change"],
    ["ok pull main and resolve the conflicts", "merge-branch-safely"],
    ["conflicts solve karke push kardo", "merge-branch-safely"],
    ["review my last changes", "code-reviewer"],
    ["yes, and now do the final review and commit", "code-reviewer"],
    ["Can you do a security audit of the upload code?", "security-pass"],
    ["security check of the password reset please", "web-app-security-patterns"],
    ["put together a launch checklist for the new app", "launch-plan"],
    ["draft the release notes for 2.4", "write-release-notes"],
    ["upgrade React to v19", "upgrade-train"],
    ["the orders query takes 12 seconds, make it faster", "query-performance-review"],
    ["the start page feels very slow on phones", "web-perf-pass"],
    ["remove all unused components from the web app", "dead-code-sweep"],
    ["set up GitHub Actions for this repo", "ci-bootstrap"],
    ["plan an A/B test for the pricing table", "experiment-plan"],
    ["write a blog post about our new search", "article-pipeline"],
    ["give me a short msg for the client", "stakeholder-message"],
    ["add subtitles to intro.mp4", "caption-pass"],
  ]) assert.equal(momentOf(prompt)?.id ?? null, id, prompt);
});

test("a prompt that asks for something else gets nothing", () => {
  for (const prompt of [
    "yes", "ok thanks", "go on", "",
    "What is a flaky test?",
    "is the security review done?",
    "did you resolve the conflicts?",
    "rename the variable x to total in src/sum.mjs",
    "fix the typo in README.md",
    "There is a conflict of interest in this contract, summarise it",
    "add a second column to the pricing layout grid", // a column on a page
    "the video is about a rocket launch",
    "make the button blue",
    "release the lock when the job ends",
    "how many tests are there?",
    "```\nALTER TABLE users ADD COLUMN x int\n```\nwhat went wrong here",
    "open https://example.com/security-review/flaky-tests and tell me the title",
    "/plan submit resolve the conflicts",
    `resolve the conflicts ${"word ".repeat(MOMENT_MAX_WORDS)}`,
  ]) assert.equal(momentOf(prompt)?.id ?? null, null, prompt);
});

test("the request without code, links, pictures and folders", () => {
  assert.equal(requestText("look at [Image #3] src/a/b.mjs and https://x.dev/y\n> quoted\n```js\ncode\n```"), "look at b.mjs and");
  assert.ok(requestText("a/".repeat(100_000)).length < 9000);
  const t = performance.now();
  for (const s of ["conflict ".repeat(110), `${"a".repeat(8000)}`, "slow ".repeat(118), "test ".repeat(118), "./".repeat(4000), "ok ".repeat(3000)]) momentOf(s);
  assert.ok(performance.now() - t < 500, "no pattern runs away on a long prompt");
});

test("the real prompt hook: one line, once per session, only while the catalog is there", async () => {
  const dir = project();
  const ask = (session_id, prompt = "resolve the conflicts with main") => hook("prompt.submit", { session_id, cwd: dir, hook_event_name: "UserPromptSubmit", prompt });
  const line = momentText(MOMENTS.find(([id]) => id === "merge-branch-safely").reduce((o, v, i) => (i === 0 ? { id: v } : i === 1 ? { ...o, about: v } : o), {}));
  const first = await ask("m-1");
  assert.ok(first.hookSpecificOutput?.additionalContext?.includes(line), JSON.stringify(first));
  assert.equal(first.decision, undefined);
  assert.ok(!JSON.stringify(await ask("m-1")).includes("merge-branch-safely"), "said once");
  assert.ok(JSON.stringify(await ask("m-2")).includes("merge-branch-safely"), "another session hears it");
  assert.ok(!JSON.stringify(await ask("m-3", "make the button blue")).includes("catalog_get"));
  for (const [key, value] of [["AD_GUIDE_MOMENTS", "off"], ["AD_CATALOG_SERVE", "off"]]) {
    process.env[key] = value;
    try {
      assert.equal(await catalogMoment({ session_id: `m-${key}`, prompt: "resolve the conflicts with main" }, { plugin: true }), null, key);
    } finally {
      delete process.env[key];
    }
  }
  assert.equal(await catalogServed({ plugin: false }), false, "another route lists the catalog only when the user turned it on");
});

test("which code files a call changes", () => {
  const at = (...p) => p.map((x) => path.resolve("/w/app", x));
  const files = (tool_name, tool_input) => changedCode({ tool_name, tool_input }, { dir: "/w/app" });
  assert.deepEqual(files("Edit", { file_path: "src/a.mjs" }), at("src/a.mjs"));
  assert.deepEqual(files("Write", { file_path: "README.md" }), []);
  assert.deepEqual(files("Read", { file_path: "src/a.mjs" }), []);
  assert.deepEqual(files("Bash", { command: "sed -i 's/a/b/' src/a.mjs src/b.ts && npm test" }), at("src/a.mjs", "src/b.ts"));
  assert.equal(files("Bash", { command: "perl -pi -e 's/a/b/' src/*.py" }).length, 2, "a pattern is more than one file");
  for (const command of ["cat src/a.mjs src/b.mjs", "sed -n 1,20p src/a.mjs", "grep -i x src/a.mjs src/b.mjs", "node --test test/a.test.mjs"]) assert.deepEqual(files("Bash", { command }), [], command);
});

test("the checks are named at the second changed code file, once", async () => {
  const dir = project();
  const edit = (session_id, file, o = {}) => hook("tool.before", { session_id, cwd: dir, hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: path.join(dir, file), old_string: "a", new_string: "b" }, ...o });
  const said = (out) => out.hookSpecificOutput?.additionalContext ?? null;
  assert.equal(said(await edit("c-1", "src/a.mjs")), null, "one file is a small edit");
  assert.equal(said(await edit("c-1", "src/a.mjs")), null, "the same file again is still one");
  assert.equal(said(await edit("c-1", "docs/a.md")), null);
  const second = await edit("c-1", "src/b.mjs");
  assert.equal(said(second), checksText(["tests", "lint"]));
  assert.equal(second.hookSpecificOutput.permissionDecision, undefined);
  assert.equal(said(await edit("c-1", "src/c.mjs")), null, "said once");
  assert.equal(said(await edit("c-1", "src/a.mjs", { agent_id: "helper" })), null, "a subagent counts for itself");
  assert.equal(said(await edit("c-1", "src/b.mjs", { agent_id: "helper" })), checksText(["tests", "lint"]));
});

test("two edits at the same moment: one line; no checks, no session or switched off: none", async () => {
  const dir = project();
  const input = (session_id, file) => ({ session_id, tool_name: "Edit", tool_input: { file_path: file } });
  const both = await Promise.all(["src/a.mjs", "src/b.mjs", "src/c.mjs"].map((f) => checksMoment(input("p-1", f), { dir })));
  assert.equal(both.filter(Boolean).length, 1);
  const two = async (session, d) => [await checksMoment(input(session, "src/a.mjs"), { dir: d }), await checksMoment(input(session, "src/b.mjs"), { dir: d })];
  assert.deepEqual(await two("p-2", project([])), [null, null]);
  assert.deepEqual(await two("p-3", project(null)), [null, null]);
  assert.deepEqual(await two(undefined, dir), [null, null]);
  process.env.AD_GUIDE_MOMENTS = "off";
  try {
    assert.deepEqual(await two("p-4", dir), [null, null]);
  } finally {
    delete process.env.AD_GUIDE_MOMENTS;
  }
});

test("each topic the guide names is a kind that is known here", () => {
  const known = {
    "flaky tests": "flake-hunt", "database changes": "schema-change", "code and security review": "security-pass", merges: "merge-branch-safely", upgrades: "upgrade-train",
    releases: "release-cut", rollbacks: "rollback-release", postmortems: "incident-postmortem", "launch plans": "launch-plan", "slow pages and queries": "web-perf-pass", SEO: "seo-sweep", articles: "article-pipeline",
  };
  assert.deepEqual(CATALOG_TOPICS.split(", ").sort(), Object.keys(known).sort());
  for (const id of Object.values(known)) assert.ok(MOMENTS.some(([k]) => k === id), id);
});
