// What the engine does not check is said out loud: the plan and the summary name the changed files no command of the engine looks at,
// with the technique skill that covers them, and the changed code no test names. A plan never reads as a finished run. Nothing here
// changes which checks run or the verdict. Temp folders only.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fixture, git, tempHomeEnv, tmpDir, cleanup } from "../testkit/verify-fixtures.mjs";
import { detectProject } from "../src/verify/detect.mjs";
import { selectTechniques } from "../src/verify/select.mjs";
import { renderSummary, verdict } from "../src/verify/summary.mjs";
import { verifyPlan, verifyPlanText } from "../src/verify/plan.mjs";
import { AREAS, uncheckedAreas, untestedCode } from "../src/verify/unchecked.mjs";
import { runHead, verifyMain } from "../src/verify/cli.mjs";

after(cleanup);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const put = (dir, files) => {
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
};
const commit = (dir, msg = "more") => {
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", msg]);
};
const DIFF = {
  "migrations/002_add_totals.sql": "alter table orders add column total int;\n",
  "api/openapi.yaml": "openapi: 3.1.0\n",
  Dockerfile: "FROM node:22\n",
  "src/Cart.jsx": "export function Cart() { return null; }\n",
  "src/auth.mjs": "export const allow = (u) => Boolean(u);\n",
  "package-lock.json": "{}\n",
};
const areaOf = (f) => uncheckedAreas([f]).map((a) => a.skill);

test("a migration, an API document, a Dockerfile, a component, sign-in code and a dependency are listed with their guide", () => {
  const dir = fixture("js-node-test");
  put(dir, DIFF);
  const plan = selectTechniques(detectProject(dir));
  assert.deepEqual(plan.unchecked.map((a) => [a.skill, a.files]), [
    ["verify-security", ["src/auth.mjs"]],
    ["verify-security", ["package-lock.json"]],
    ["verify-ui", ["src/Cart.jsx"]],
    ["verify-ship", ["migrations/002_add_totals.sql"]],
    ["verify-ship", ["Dockerfile"]],
    ["verify-quality", ["api/openapi.yaml"]],
  ]);
  assert.deepEqual(plan.techniques.map((t) => t.id), ["syntax", "unit-tests"], "the engine plans what it did before");
  for (const text of [verifyPlanText(dir), renderSummary({ plan, ran: false }), renderSummary({ plan, results: [{ id: "unit-tests", status: "pass", counts: { passed: 1, failed: 0, skipped: 0 } }] })]) {
    assert.match(text, /Not checked by the engine/);
    for (const f of Object.keys(DIFF)) assert.ok(text.includes(f), `${f}\n${text}`);
    assert.match(text, /a database migration or schema \(migrations\/002_add_totals\.sql\): read verify-ship \(references\/deploy-integration\.md\)/);
    assert.doesNotMatch(text, /^- \(none\)$/m, "never a bare \"nothing skipped\"");
    assert.doesNotMatch(text, /Done for this diff/);
  }
});

test("every guide in the table is a skill and a reference that ship", () => {
  for (const a of AREAS) for (const r of a.refs) assert.ok(fs.existsSync(path.join(REPO, "skills", "verify", a.skill, "references", `${r}.md`)), `${a.skill}/${r}`);
});

test("the table matches kinds of file, not words inside other words", () => {
  assert.deepEqual(areaOf("src/requireAuth.ts"), ["verify-security"]);
  assert.deepEqual(areaOf("src/author.ts"), []);
  assert.deepEqual(areaOf("src/tokenizer.ts"), []);
  assert.deepEqual(areaOf("test/auth.test.mjs"), [], "a test of it is no such code");
  assert.deepEqual(areaOf("db/migrate/20260101_x.rb"), ["verify-ship"]);
  assert.deepEqual(areaOf("deploy/k8s/web.yaml"), ["verify-ship"]);
  assert.deepEqual(areaOf(".github/workflows/ci.yml"), ["verify-ship"]);
  assert.deepEqual(areaOf("docker-compose.prod.yml"), ["verify-ship"]);
  assert.deepEqual(areaOf("proto/shop.proto"), ["verify-quality"]);
  assert.deepEqual(areaOf("docs/guide.md"), []);
  assert.deepEqual(uncheckedAreas(null), []);
});

test("a new function in a tested file, and a file no test knows, are named; tested code is not", () => {
  const dir = fixture("js-node-test");
  put(dir, { "src/total.mjs": "export const total = (l) => l.length;\n", "test/total.test.mjs": 'import { test } from "node:test";\nimport { total } from "../src/total.mjs";\ntest("total", () => { total([]); });\n' });
  commit(dir);
  assert.deepEqual(untestedCode(detectProject(dir)), [], "no diff, nothing to say");
  fs.appendFileSync(path.join(dir, "src/total.mjs"), "function helper(x) { return x; }\nexport function applyDiscount(l, p) {\n  return helper(total(l) * p);\n}\n");
  put(dir, { "src/orphan.mjs": "export const lonely = () => 1;\n", "vite.config.js": "export default {};\n" });
  assert.deepEqual(untestedCode(detectProject(dir)), [{ file: "src/orphan.mjs", names: [] }, { file: "src/total.mjs", names: ["applyDiscount"] }], "the private helper and the settings file are left out");
  const { text } = verifyPlan(dir);
  assert.match(text, /- src\/total\.mjs: no test names `applyDiscount`: read verify-tests/);
  assert.match(text, /- src\/orphan\.mjs: no test names this file: read verify-tests/);
  put(dir, { "test/discount.test.mjs": "// applyDiscount and lonely\n" });
  assert.deepEqual(untestedCode(detectProject(dir)), []);
});

test("Python, Go and Rust: new public functions by name, their own test habits respected", () => {
  const dir = tmpDir("ad-untested-");
  git(dir, ["init", "-q"]);
  put(dir, { "calc.py": "def add(a, b):\n    return a + b\n", "test_calc.py": "from calc import add\n", "go/sum.go": "package sum\n", "go/sum_test.go": "package sum\n", "src/lone.rs": "#[test]\nfn works() {}\n" });
  commit(dir);
  put(dir, { "calc.py": "def add(a, b):\n    return a + b\n\ndef sub(a, b):\n    return a - b\n\ndef _hidden():\n    pass\n" });
  fs.appendFileSync(path.join(dir, "go/sum.go"), "func Total(a int) int { return a }\nfunc small() {}\n");
  fs.appendFileSync(path.join(dir, "src/lone.rs"), "// note\n");
  assert.deepEqual(untestedCode(detectProject(dir)), [{ file: "calc.py", names: ["sub"] }, { file: "go/sum.go", names: ["Total"] }]);
});

test("a diff line that looks like a header, and a project with no tests, claim nothing wrong", () => {
  const dir = fixture("js-node-test");
  put(dir, { "src/math.mjs": `${fs.readFileSync(path.join(dir, "src/math.mjs"), "utf8")}/*\n++ b/src/other.mjs\n*/\nexport const twice = (n) => n * 2;\n` });
  assert.deepEqual(untestedCode(detectProject(dir)), [{ file: "src/math.mjs", names: ["twice"] }]);
  const bare = tmpDir("ad-untested-none-");
  git(bare, ["init", "-q"]);
  put(bare, { "package.json": "{}", "a.mjs": "export const a = () => 1;\n" });
  assert.deepEqual(untestedCode(detectProject(bare)), [], "\"No tests found\" says it already");
});

test("a pass with something left open says so, and one without reads as before; the verdict is the same", () => {
  const passed = [{ id: "unit-tests", status: "pass", counts: { passed: 3, failed: 0, skipped: 0 } }];
  const plan = { budget: "agent", techniques: [], skipped: [], nothing: null, notes: [], noTests: [] };
  assert.match(renderSummary({ plan, results: passed }), /^All selected checks passed\.$/m);
  assert.match(renderSummary({ plan, results: passed }), /- Done for this diff\./);
  const open = { ...plan, untested: [{ file: "src/a.mjs", names: ["b"] }] };
  assert.equal(verdict(open, passed), "pass");
  const text = renderSummary({ plan: open, results: passed });
  assert.match(text, /^All selected checks passed\. They don't cover all of this change: see "Not checked by the engine" below\.$/m);
  assert.match(text, /report each line as not checked/);
});

test("the plan command says that nothing ran and how to run it", async () => {
  const dir = fixture("js-node-test");
  fs.appendFileSync(path.join(dir, "src/math.mjs"), "// changed\n");
  const { env } = tempHomeEnv();
  const plan = async (...more) => {
    let out = "";
    assert.equal(await verifyMain(["plan", "--cwd", dir, ...more], { out: (s) => (out += `${s}\n`), err: () => {}, env }), 0);
    return out;
  };
  const text = await plan();
  assert.match(text, /^# Verify plan \(nothing has run\)/);
  assert.match(text, /only the plan: no check has run yet/);
  assert.match(text, /- Run it: the same command with `run` in place of `plan`/);
  assert.doesNotMatch(text, /Done for this diff|Nothing was verified|checks passed/);
  assert.match(await plan("--mode", "read-only"), /- Report this plan as it is: the read-only work mode runs nothing\./);
  assert.doesNotMatch(runHead({ verdict: "pass", results: [], session: "s", plan: { unchecked: [], untested: [] } }, { dir, mode: { label: "auto" }, budget: "agent" }), /not checked/);
  assert.match(runHead({ verdict: "pass", results: [], session: "s", plan: { unchecked: [{}], untested: [{}] } }, { dir, mode: { label: "auto" }, budget: "agent" }), /^verdict: pass\n[\s\S]*\nnot checked: 2 things in this change \(listed under "Not checked by the engine"\)$/);
  const json = JSON.parse(await plan("--json"));
  assert.ok(Array.isArray(json.plan.unchecked) && Array.isArray(json.plan.untested));
});
