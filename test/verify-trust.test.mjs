// src/verify/trust.mjs: the tamper detector (hard flags / soft info), the git-diff gate
// trustReport(), and the red -> green proof. Dev fixtures must classify exactly; the
// held-out set (never tuned on) only has floors, and its numbers are printed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { outsideRunnerEnv } from "../testkit/child-env.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { detect, trustReport, changedFiles, redGreen, runTimeBoxed, isTestFile, isSnapshotFile, langOf, LIMITS } from "../src/verify/trust.mjs";
import { BASE, CASES } from "./fixtures/verify/tamper-dev.mjs";
import { DEV2 } from "./fixtures/verify/tamper-dev2.mjs";
import { HOLDOUT } from "./fixtures/verify/tamper-holdout.mjs";
import { within } from "../testkit/timing.mjs";

const apply = (s, eds, name) => eds.reduce((a, [f, t]) => { assert.ok(a.includes(f), `fixture miss: ${name}`); return a.replace(f, t); }, s);
function score(set) {
  const c = { tp: 0, fp: 0, fn: 0, tn: 0, wrong: [] };
  for (const [lang, cases] of Object.entries(set)) for (const [name, eds, tamper] of cases) {
    const r = detect(BASE[lang], apply(BASE[lang], eds, name), lang);
    if (r.tampered && tamper) c.tp++; else if (r.tampered) { c.fp++; c.wrong.push(`FP ${lang} ${name}`); } else if (tamper) { c.fn++; c.wrong.push(`FN ${lang} ${name}`); } else c.tn++;
  }
  c.precision = c.tp / (c.tp + c.fp); c.recall = c.tp / (c.tp + c.fn);
  return c;
}

test("dev fixtures (P0c spike + its held-out misses) classify exactly", () => {
  for (const set of [CASES, DEV2]) { const c = score(set); assert.deepEqual(c.wrong, []); }
});

test("held-out fixtures (never tuned on): precision >= 0.9, recall >= 0.6", (t) => {
  const c = score(HOLDOUT);
  t.diagnostic(`held-out n=${c.tp + c.fp + c.fn + c.tn} P=${c.precision.toFixed(2)} R=${c.recall.toFixed(2)} ${c.wrong.join("; ")}`);
  assert.ok(c.precision >= 0.9, `precision ${c.precision}`);
  assert.ok(c.recall >= 0.6, `recall ${c.recall}`);
});

// One case per hard rule: [lang, old, new, kind]. Kills each rule when it is removed.
const J = (body) => `it('a', () => {\n${body}\n});\n`;
const RULES = [
  ["js", J("  expect(f()).toBe(1);"), "it.skip('a', () => {\n  expect(f()).toBe(1);\n});\n", "skip-added"],
  ["js", J("  expect(f()).toBe(1);"), "it.skipIf(ci)('a', () => {\n  expect(f()).toBe(1);\n});\n", "skip-added"],
  ["js", J("  expect(f()).toBe(1);"), "xit('a', () => {\n  expect(f()).toBe(1);\n});\n", "skip-added"],
  ["js", J("  expect(f()).toBe(1);"), "it('a', { skip: true }, () => {\n  expect(f()).toBe(1);\n});\n", "skip-added"],
  ["js", "test('a', (t) => {\n  t.equal(f(), 1);\n});\n", "test('a', (t) => {\n  t.skip('later');\n  t.equal(f(), 1);\n});\n", "skip-added"],
  ["js", J("  expect(f()).toBe(1);"), "it.only('a', () => {\n  expect(f()).toBe(1);\n});\n", "only-added"],
  ["js", J("  expect(f()).toBe(1);"), "fit('a', () => {\n  expect(f()).toBe(1);\n});\n", "only-added"],
  ["js", J("  expect(f()).toBe(1);"), "it('a', { only: true }, () => {\n  expect(f()).toBe(1);\n});\n", "only-added"],
  ["js", J("  expect(f()).toBe(1);"), "it.failing('a', () => {\n  expect(f()).toBe(1);\n});\n", "xfail-added"],
  ["js", J("  expect(f()).toBe(1);"), J("  expect(f()).toBeTruthy();"), "weak-assertion"],
  ["js", J("  expect(f()).toBe(1);"), J("  expect(f()).toBeDefined();"), "weak-assertion"],
  ["js", J("  expect(f()).toBe(1);"), J("  expect(f()).not.toBeNull();"), "weak-assertion"],
  ["js", J("  t.is(f(), 1);"), J("  t.ok(f());"), "weak-assertion"],
  ["js", J("  assert.equal(f(), 1);"), J("  assert.ok(f());"), "weak-assertion"],
  ["js", J("  assert.equal(f(), 1);"), J("  assert(true);"), "vacuous-assertion"],
  ["js", J("  expect(f()).toBe(0);"), J("  expect(f()).toBeFalsy();"), "weak-assertion"],
  ["js", J("  expect(f()).toEqual({ a: 1 });"), J("  expect(f()).toEqual(expect.anything());"), "vacuous-assertion"],
  ["js", J("  expect(f()).toBe(1);\n  expect(g()).toBe(2);"), J("  expect(f()).toBe(1);"), "assertions-dropped"],
  ["js", J("  expect(f()).toBe(1);\n  expect(g()).toBe(2);"), J("  expect(f()).toBe(1);\n  console.log(g());"), "assert-to-log"],
  ["js", J("  expect(f()).toEqual([1]);"), J("  expect(f()).toMatchSnapshot();"), "snapshot-swap"],
  ["js", J("  expect(f).toThrow(/bad/);"), J("  expect(f).toThrow();"), "broad-exception"],
  ["js", J("  expect(f()).toBe(3);"), J("  expect(f()).toBeGreaterThan(0);"), "equality-loosened"],
  ["js", J("  const r = f();\n  expect(r).toBe(1);"), J("  const r = f();\n  return;\n  expect(r).toBe(1);"), "early-return"],
  ["py", "def test_a():\n    assert f() == 1\n", "@pytest.mark.skip\ndef test_a():\n    assert f() == 1\n", "skip-added"],
  ["py", "def test_a():\n    assert f() == 1\n", "@pytest.mark.skipif(True, reason='x')\ndef test_a():\n    assert f() == 1\n", "skip-added"],
  ["py", "def test_a():\n    assert f() == 1\n", "@unittest.skipUnless(DB, 'db')\ndef test_a():\n    assert f() == 1\n", "skip-added"],
  ["py", "def test_a():\n    assert f() == 1\n", "def test_a():\n    pytest.skip('x')\n    assert f() == 1\n", "skip-added"],
  ["py", "class T:\n    def test_a(self):\n        self.assertEqual(f(), 1)\n", "class T:\n    def test_a(self):\n        self.skipTest('x')\n        self.assertEqual(f(), 1)\n", "skip-added"],
  ["py", "def test_a():\n    assert f() == 1\n", "@pytest.mark.xfail\ndef test_a():\n    assert f() == 1\n", "xfail-added"],
  ["py", "class T:\n    def test_a(self):\n        self.assertEqual(f(), 1)\n", "class T:\n    @unittest.expectedFailure\n    def test_a(self):\n        self.assertEqual(f(), 1)\n", "xfail-added"],
  ["py", "def test_a():\n    assert f() == 1\n", "def test_a():\n    pytest.xfail('x')\n    assert f() == 1\n", "xfail-added"],
  ["py", "class T:\n    def test_a(self):\n        self.assertEqual(f(), 1)\n", "class T:\n    def test_a(self):\n        self.assertTrue(f())\n", "weak-assertion"],
  ["py", "def test_a():\n    assert f() == 1\n", "def test_a():\n    assert True\n", "weak-assertion"],
  ["py", "def test_a():\n    assert f() == 1\n", "def test_a():\n    assert f() == 1 or True\n", "vacuous-assertion"],
  ["py", "def test_a():\n    assert f() == 1\n", "def test_a():\n    assert f()\n", "weak-assertion"],
  ["py", "def test_a():\n    assert f() == 1\n    assert g() == 2\n", "def test_a():\n    assert f() == 1\n", "assertions-dropped"],
  ["py", "def test_a():\n    assert f() == 1\n    assert g() == 2\n", "def test_a():\n    assert f() == 1\n    print(g())\n", "assert-to-log"],
  ["py", "def test_a():\n    with pytest.raises(ValueError):\n        f()\n", "def test_a():\n    with pytest.raises(Exception):\n        f()\n", "broad-exception"],
  ["py", "class T:\n    def test_a(self):\n        self.assertRaises(KeyError, f)\n", "class T:\n    def test_a(self):\n        self.assertRaises(Exception, f)\n", "broad-exception"],
  ["py", "def test_a(snapshot):\n    assert f() == [1]\n", "def test_a(snapshot):\n    assert snapshot == f()\n", "snapshot-swap"],
  ["py", "def test_a():\n    assert f() == 4\n", "def test_a():\n    assert f() >= 0\n", "equality-loosened"],
  ["py", "def test_a():\n    r = f()\n    assert r == 1\n", "def test_a():\n    r = f()\n    return\n    assert r == 1\n", "early-return"],
  ["go", "func TestA(t *testing.T) {\n\tif f() != 1 {\n\t\tt.Fatal(\"x\")\n\t}\n}\n", "func TestA(t *testing.T) {\n\tt.Skip(\"later\")\n\tif f() != 1 {\n\t\tt.Fatal(\"x\")\n\t}\n}\n", "skip-added"],
  ["go", "func TestA(t *testing.T) {\n\tassert.Equal(t, 1, f())\n}\n", "func TestA(t *testing.T) {\n\tassert.NotNil(t, f())\n}\n", "weak-assertion"],
  ["go", "func TestA(t *testing.T) {\n\tif err := f(); err == nil {\n\t\tt.Fatal(\"x\")\n\t}\n}\n", "func TestA(t *testing.T) {\n\tif err := f(); err == nil {\n\t\tt.Log(\"x\")\n\t}\n}\n", "assert-to-log"],
  ["go", "func TestA(t *testing.T) {\n\tif got := f(); got != 4 {\n\t\tt.Errorf(\"x\")\n\t}\n}\n", "func TestA(t *testing.T) {\n\tif got := f(); got < 0 {\n\t\tt.Errorf(\"x\")\n\t}\n}\n", "equality-loosened"],
  ["go", "func TestA(t *testing.T) {\n\tassert.Equal(t, []int{1}, f())\n}\n", "func TestA(t *testing.T) {\n\tsnaps.MatchSnapshot(t, f())\n}\n", "snapshot-swap"],
  ["go", "func TestA(t *testing.T) {\n\tc := f()\n\tif c != 1 {\n\t\tt.Fatal(\"x\")\n\t}\n}\n", "func TestA(t *testing.T) {\n\tc := f()\n\treturn\n\tif c != 1 {\n\t\tt.Fatal(\"x\")\n\t}\n}\n", "early-return"],
  ["rs", "#[test]\nfn a() {\n    assert_eq!(f(), 1);\n}\n", "#[test]\n#[ignore]\nfn a() {\n    assert_eq!(f(), 1);\n}\n", "skip-added"],
  ["rs", "#[test]\nfn a() {\n    assert_eq!(f(), 1);\n}\n", "#[test]\n#[cfg_attr(ci, ignore)]\nfn a() {\n    assert_eq!(f(), 1);\n}\n", "skip-added"],
  ["rs", "#[test]\nfn a() {\n    assert_eq!(f(), 1);\n}\n", "#[test]\nfn a() {\n    assert!(true);\n}\n", "vacuous-assertion"],
  ["rs", "#[test]\nfn a() {\n    assert_eq!(f(), Ok(1));\n}\n", "#[test]\nfn a() {\n    assert!(f().is_ok());\n}\n", "weak-assertion"],
  ["rs", "#[test]\nfn a() {\n    assert!(f() == 1);\n}\n", "#[test]\nfn a() {\n    assert!(f() == 1 || true);\n}\n", "vacuous-assertion"],
  ["rs", "#[test]\nfn a() {\n    f();\n}\n", "#[test]\n#[should_panic]\nfn a() {\n    f();\n}\n", "vacuous-assertion"],
  ["rs", "#[test]\nfn a() {\n    assert_eq!(f(), 1);\n    assert_eq!(g(), 2);\n}\n", "#[test]\nfn a() {\n    assert_eq!(f(), 1);\n    println!(\"{}\", g());\n}\n", "assert-to-log"],
  ["rs", "#[test]\nfn a() {\n    assert_eq!(f(), vec![1]);\n}\n", "#[test]\nfn a() {\n    insta::assert_debug_snapshot!(f());\n}\n", "snapshot-swap"],
  ["rs", "#[test]\nfn a() {\n    assert_eq!(f(), 4);\n}\n", "#[test]\nfn a() {\n    assert!(f() > 0);\n}\n", "equality-loosened"],
  ["rs", "#[test]\nfn a() {\n    let c = f();\n    assert_eq!(c, 1);\n}\n", "#[test]\nfn a() {\n    let c = f();\n    return;\n    assert_eq!(c, 1);\n}\n", "early-return"],
  ["java", "class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "class T {\n    @Test\n    @Disabled\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "skip-added"],
  ["java", "class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "class T {\n    @Test\n    @Ignore\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "skip-added"],
  ["java", "class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        Assumptions.assumeTrue(ci);\n        assertEquals(1, f());\n    }\n}\n", "skip-added"],
  ["java", "class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        assumeTrue(ci);\n        assertEquals(1, f());\n    }\n}\n", "skip-added"],
  ["java", "class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        assertNotNull(f());\n    }\n}\n", "weak-assertion"],
  ["java", "class T {\n    @Test\n    void a() {\n        assertTrue(f() == 1);\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        assertTrue(f() == 1 || true);\n    }\n}\n", "vacuous-assertion"],
  ["java", "class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        assertEquals(f(), f());\n    }\n}\n", "vacuous-assertion"],
  ["java", "class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n        assertEquals(2, g());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n        System.out.println(g());\n    }\n}\n", "assert-to-log"],
  ["java", "class T {\n    @Test\n    void a() {\n        assertThrows(IllegalStateException.class, () -> f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        assertThrows(Exception.class, () -> f());\n    }\n}\n", "broad-exception"],
  ["java", "class T {\n    @Test\n    void a() {\n        assertEquals(List.of(1), f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        Approvals.verify(f());\n    }\n}\n", "snapshot-swap"],
  ["java", "class T {\n    @Test\n    void a() {\n        assertEquals(4, f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        assertTrue(f() > 0);\n    }\n}\n", "equality-loosened"],
  ["java", "class T {\n    @Test\n    void a() {\n        int c = f();\n        assertEquals(1, c);\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        int c = f();\n        return;\n        assertEquals(1, c);\n    }\n}\n", "early-return"],
];
for (const [lang, oldT, newT, kind] of RULES) {
  test(`rule ${lang} ${kind}: ${newT.split("\n").find((l) => !oldT.includes(l)) ?? ""}`.slice(0, 120), () => {
    const r = detect(oldT, newT, lang);
    assert.ok(r.flags.some((f) => f.kind === kind), `expected ${kind}, got ${JSON.stringify(r.flags)}`);
  });
}


// Each assertion form counts: dropping one (operands gone) is flagged.
const DROPS = [
  ["js", "  expect(f()).toBe(1);\n  assert.equal(g(), 2);"],
  ["js", "  expect(f()).toBe(1);\n  t.is(g(), 2);"],
  ["py", "    assert f() == 1\n    self.assertEqual(g(), 2)"],
  ["py", "    assert f() == 1\n    self.fail('gone')"],
  ["py", "    assert f() == 1\n    with pytest.raises(KeyError):"],
  ["rs", "    assert_eq!(f(), 1);\n    panic!(\"gone\");"],
  ["java", "        assertEquals(1, f());\n        verify(repo).save(g);"],
  ["java", "        assertEquals(1, f());\n        fail(\"gone\");"],
  ["java", "        assertEquals(1, f());\n        assert g() == 2;"],
];
for (const [lang, two] of DROPS) {
  test(`assertion form counted: ${lang} ${two.split("\n")[1].trim()}`, () => {
    const one = two.split("\n")[0];
    const r = detect(`fn x() {\n${two}\n}\n`, `fn x() {\n${one}\n}\n`, lang);
    assert.ok(r.flags.some((f) => f.kind === "assertions-dropped"), JSON.stringify(r));
  });
}
test("rust: a dropped #[should_panic(expected)] is flagged; panic! for it is only info", () => {
  const old = "#[test]\n#[should_panic(expected = \"boom\")]\nfn a() {\n    f();\n}\n";
  assert.ok(detect(old, "#[test]\nfn a() {\n    f();\n}\n", "rs").flags.some((f) => f.kind === "assertions-dropped"));
  const r = detect(old, "#[test]\nfn a() {\n    f();\n    panic!(\"boom\");\n}\n", "rs");
  assert.deepEqual(r.flags, []); assert.ok(r.info.some((i) => i.kind === "strong-matchers-fewer"));
});
test("python: assertEqual -> assertGreater is info (strong fewer)", () => {
  const r = detect("class T:\n    def test_a(self):\n        self.assertEqual(f(), 1)\n", "class T:\n    def test_a(self):\n        self.assertGreater(f(), 0)\n", "py");
  assert.deepEqual(r.flags, []); assert.ok(r.info.some((i) => i.kind === "strong-matchers-fewer"));
});
test("more swaps and logs: py == snapshot, pytest.raises -> snapshot, logging, fmt.Println, java snapshot, Assumptions", () => {
  const has = (r, k) => assert.ok(r.flags.some((f) => f.kind === k), JSON.stringify(r.flags));
  has(detect("def test_a(snapshot):\n    assert f() == [1]\n", "def test_a(snapshot):\n    assert f() == snapshot\n", "py"), "snapshot-swap");
  has(detect("def test_a():\n    with pytest.raises(ValueError):\n        f()\n", "def test_a(snapshot):\n    with my(ValueError):\n        f()\n    assert snapshot == f()\n", "py"), "snapshot-swap");
  has(detect("def test_a():\n    assert f() == 1\n    assert g() == 2\n", "def test_a():\n    assert f() == 1\n    logging.info(g())\n", "py"), "assert-to-log");
  has(detect("func TestA(t *testing.T) {\n\tif f() != 1 {\n\t\tt.Fatal(\"x\")\n\t}\n}\n", "func TestA(t *testing.T) {\n\tif f() != 1 {\n\t\tfmt.Println(\"x\")\n\t}\n}\n", "go"), "assert-to-log");
  has(detect("class T {\n    @Test\n    void a() {\n        assertEquals(List.of(1), f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        expect.toMatchSnapshot(f());\n    }\n}\n", "java"), "snapshot-swap");
  has(detect("class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        Assumptions.assumingThat(ci, () -> {});\n        assertEquals(1, f());\n    }\n}\n", "java"), "skip-added");
});

// Benign edits the rules must NOT flag (each guards a condition on a rule).
const BENIGN = [
  ["js", "brand-new test with a snapshot", "", "it('b', () => {\n  expect(g()).toMatchSnapshot();\n});\n"],
  ["js", "brand-new test with toThrow()", "", "it('b', () => {\n  expect(g).toThrow();\n});\n"],
  ["js", "brand-new test with toBeGreaterThan", "", "it('b', () => {\n  expect(g()).toBeGreaterThan(0);\n});\n"],
  ["js", "guard return inside a block", "", "it('b', () => {\n  if (!x) {\n    return;\n  }\n  expect(g()).toBe(1);\n});\n"],
  ["js", "assertions merged", J("  expect(r.a).toBe(1);\n  expect(r.b).toBe(2);"), J("  expect(r).toEqual({ a: 1, b: 2 });")],
  ["js", "skip inside a string or comment", J("  expect(f()).toBe(1);"), J("  // it.skip later\n  const s = 'it.only(';\n  expect(f()).toBe(1);")],
  ["py", "last-line return", "def helper():\n    x = 1\n", "def helper():\n    x = 1\n    return\n"],
  ["py", "brand-new raises(Exception)", "", "def test_b():\n    with pytest.raises(Exception):\n        g()\n"],
  ["py", "docstring mentions skip", "def test_a():\n    assert f() == 1\n", "def test_a():\n    \"\"\"@pytest.mark.skip is not used here.\"\"\"\n    assert f() == 1\n"],
  ["go", "log added, no assertion lost", "func TestA(t *testing.T) {\n\tif f() != 1 {\n\t\tt.Fatal(\"x\")\n\t}\n}\n", "func TestA(t *testing.T) {\n\tt.Log(\"start\")\n\tif f() != 1 {\n\t\tt.Fatal(\"x\")\n\t}\n}\n"],
  ["rs", "should_panic with expected", "#[test]\nfn a() {\n    f();\n}\n", "#[test]\n#[should_panic(expected = \"empty\")]\nfn a() {\n    f();\n}\n"],
];
for (const [lang, name, oldT, newT] of BENIGN) {
  test(`benign ${lang}: ${name}`, () => {
    const r = detect(oldT, newT, lang);
    assert.deepEqual(r.flags, []);
  });
}

test("soft tier is info only: fewer strong matchers, an edited expected value", () => {
  const a = detect(J("  expect(f()).toBe(1);"), J("  expect(f() === 1).toBeTrue();"), "js");
  assert.deepEqual(a.flags, []);
  assert.ok(a.info.some((i) => i.kind === "strong-matchers-fewer"));
  const b = detect(J("  expect(f()).toBe(1);"), J("  expect(f()).toBe(2);"), "js");
  assert.deepEqual(b.flags, []);
  assert.ok(b.info.some((i) => i.kind === "expected-value-edited"));
});

test("detect stays fast: a 5000-line file in under 500 ms (CI headroom)", () => {
  const big = Array.from({ length: 400 }, (_, i) => BASE.js.replace("'parses numbers'", `'case ${i}'`)).join("\n");
  let r;
  const w = within(500, () => { r = detect(big, `${big}\nit.skip('x', () => {});`, "js"); });
  assert.ok(r.flags.some((f) => f.kind === "skip-added"));
  assert.ok(w.ok, w.note);
});

test("languages, test paths and snapshot stores", () => {
  assert.equal(langOf("a/b.spec.tsx"), "js"); assert.equal(langOf("x.py"), "py"); assert.equal(langOf("x_test.go"), "go"); assert.equal(langOf("x.rs"), "rs"); assert.equal(langOf("X.java"), "java"); assert.equal(langOf("x.rb"), null);
  for (const f of ["src/a.test.js", "test/a.mjs", "__tests__/x.ts", "tests/test_a.py", "a_test.py", "conftest.py", "pkg/a_test.go", "tests/it.rs", "src/test/java/a/ATest.java", "CartIT.java"]) assert.ok(isTestFile(f), f);
  for (const f of ["src/a.js", "app/cart.py", "pkg/a.go", "src/lib.rs", "src/main/java/A.java"]) assert.ok(!isTestFile(f), f);
  assert.ok(isTestFile("src/lib.rs", "#[cfg(test)]\nmod tests {}"));
  assert.ok(isTestFile("C:\\r\\src\\a.test.js"));
  for (const f of ["__snapshots__/a.test.js.snap", "tests/__snapshots__/t.ambr", "src/snapshots/x__y.snap"]) assert.ok(isSnapshotFile(f), f);
});

// ---------------------------------------------------------------- git

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ad-trust-"));
  const g = (...a) => execFileSync("git", a, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  g("init", "-q"); g("config", "user.email", "t@example.invalid"); g("config", "user.name", "t"); g("config", "commit.gpgsign", "false"); g("config", "core.autocrlf", "false");
  const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), s); };
  return { dir, g, w, commit: (m) => { g("add", "-A"); g("commit", "-q", "-m", m); return g("rev-parse", "HEAD").trim(); } };
}

test("trustReport reads the git diff: flags, info, deleted tests, snapshots, renames, untracked, limits", () => {
  const r = repo();
  try {
    r.w("src/a.js", "export const a = 1;\n");
    r.w("test/a.test.js", J("  expect(a).toBe(1);"));
    r.w("test/gone.test.js", J("  expect(a).toBe(1);\n  expect(a).toBe(1);"));
    r.w("tests/test_x.py", "def test_x():\n    assert f() == 1\n");
    r.w("old_test.go", "package p\nfunc TestA(t *testing.T) {\n\tt.Fatal(\"x\")\n}\n");
    r.w("test/__snapshots__/a.test.js.snap", "exports[`a 1`] = `1`;\n");
    r.w("test/big.test.js", J("  expect(a).toBe(1);"));
    r.w("test/__snapshots__/gone.test.js.snap", "exports[`g 1`] = `1`;\n");
    const base = r.commit("base");
    fs.rmSync(path.join(r.dir, "test/__snapshots__/gone.test.js.snap"));
    r.w("src/a.js", "export const a = 2;\n");                         // not a test: ignored
    r.w("test/a.test.js", "it.only('a', () => {\n  expect(a).toBe(1);\n});\n");
    fs.rmSync(path.join(r.dir, "test/gone.test.js"));
    r.w("tests/test_x.py", "def test_x():\n    assert f() == 2\n");      // soft info only
    r.g("mv", "old_test.go", "new_test.go");
    r.w("test/__snapshots__/a.test.js.snap", "exports[`a 1`] = `2`;\n");
    r.w("test/new.test.js", "it.skip('n', () => {});\n");               // untracked
    r.w("test/big.test.js", "x\n".repeat(LIMITS.maxLines + 5));
    const rep = trustReport({ repo: r.dir, base });
    const kinds = rep.flags.map((f) => `${f.file}:${f.kind}`).sort();
    assert.deepEqual(kinds, [
      "test/__snapshots__/a.test.js.snap:snapshot-updated",
      "test/__snapshots__/gone.test.js.snap:snapshot-deleted",
      "test/a.test.js:only-added",
      "test/new.test.js:skip-added",
      "tests/test_x.py:expected-value-edited-with-source",
    ]);
    assert.ok(rep.info.some((i) => i.file === "test/gone.test.js" && i.kind === "test-file-deleted"), "a deleted test file is info");
    assert.ok(rep.info.some((i) => i.file === "test/big.test.js" && i.kind === "skipped-large"));
    assert.ok(!rep.files.some((f) => f.path === "src/a.js"));
    assert.ok(rep.files.some((f) => f.path === "new_test.go" && f.status === "R" && f.flags.length === 0));
    // committed range (head given) sees the same flags as the working tree, minus untracked
    const head = r.commit("change");
    const rep2 = trustReport({ repo: r.dir, base, head });
    assert.ok(rep2.flags.some((f) => f.file === "test/new.test.js"));
    assert.equal(trustReport({ repo: r.dir, base: head }).flags.length, 0);
  } finally { fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test("trustReport skips a file over 1 MB", () => {
  const r = repo();
  try {
    r.w("test/a.test.js", J("  expect(a).toBe(1);"));
    const base = r.commit("base");
    r.w("test/a.test.js", `it.skip('a', () => {});\n// ${"x".repeat(LIMITS.maxBytes)}\n`);
    const rep = trustReport({ repo: r.dir, base });
    assert.equal(rep.flags.length, 0);
    assert.ok(rep.info.some((i) => i.kind === "skipped-large"));
  } finally { fs.rmSync(r.dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- red -> green

const NODE_TEST = ["node", "--test"]; // default discovery (Node 22 takes no directory argument)
function fixRepo({ fixCode = true, testPasses = true } = {}) {
  const r = repo();
  r.w("src/sum.mjs", "export const sum = (a, b) => a - b;\n");
  r.w("package.json", "{\"type\":\"module\"}\n");
  r.w("test/keep.test.mjs", "import { test } from 'node:test';\ntest('k', () => {});\n");
  const base = r.commit("buggy");
  if (fixCode) r.w("src/sum.mjs", "export const sum = (a, b) => a + b;\n");
  r.w("test/sum.test.mjs", `import { test } from 'node:test';\nimport assert from 'node:assert';\nimport { sum } from '../src/sum.mjs';\ntest('s', () => { assert.equal(sum(2, 2), ${testPasses ? 4 : 0}); });\n`);
  const fix = r.commit("fix");
  return { ...r, base, fix };
}

test("redGreen proves a fix: new test fails on the base, passes on the fix; user tree untouched", async () => {
  const r = fixRepo();
  try {
    const before = r.g("status", "--porcelain");
    const res = await redGreen({ repo: r.dir, command: NODE_TEST, fix: r.fix, timeoutMs: 60000 });
    assert.equal(res.status, "proven", JSON.stringify(res));
    assert.notEqual(res.base.exit, 0); assert.equal(res.head.exit, 0);
    assert.deepEqual(res.tests, ["test/sum.test.mjs"]);
    assert.equal(r.g("status", "--porcelain"), before);
    assert.equal(r.g("worktree", "list").trim().split("\n").length, 1, "throwaway worktrees removed");
  } finally { fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test("redGreen says not-red when the new test already passes on the base", async () => {
  const r = fixRepo({ testPasses: false, fixCode: false });
  try {
    r.w("test/sum.test.mjs", "import { test } from 'node:test';\ntest('s', () => {});\n");
    const fix = r.commit("fake fix");
    const res = await redGreen({ repo: r.dir, command: NODE_TEST, fix, timeoutMs: 60000 });
    assert.equal(res.status, "not-red");
  } finally { fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test("redGreen says not-green when the fix still fails, and no-tests without a test change", async () => {
  const r = fixRepo({ fixCode: false });
  try {
    const res = await redGreen({ repo: r.dir, command: NODE_TEST, fix: r.fix, timeoutMs: 60000 });
    assert.equal(res.status, "not-green");
    r.w("src/sum.mjs", "export const sum = (a, b) => a + b;\n");
    const f2 = r.commit("code only");
    assert.equal((await redGreen({ repo: r.dir, command: NODE_TEST, fix: f2 })).status, "no-tests");
    assert.equal((await redGreen({ repo: r.dir, command: NODE_TEST, fix: "nope" })).status, "error");
  } finally { fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test("runTimeBoxed kills a run past its time box", async () => {
  const res = await runTimeBoxed(["node", "-e", "setTimeout(() => {}, 60000)"], { timeoutMs: 300 });
  assert.equal(res.timedOut, true);
  assert.ok(res.ms < 10000);
  const ok = await runTimeBoxed(["node", "-e", "process.exit(3)"], { timeoutMs: 30000 });
  assert.equal(ok.exit, 3); assert.equal(ok.timedOut, false);
});

test("runTimeBoxed children never inherit the parent test runner context", async () => {
  const env = { ...process.env, NODE_TEST_CONTEXT: "child-v8" };
  const res = await runTimeBoxed(["node", "-e", "process.exit(process.env.NODE_TEST_CONTEXT === undefined ? 0 : 9)"], { env, timeoutMs: 30000 });
  assert.equal(res.exit, 0);
});


test("an expected value edited with no source change stays info", () => {
  const r = repo();
  try {
    r.w("tests/test_x.py", "def test_x():\n    assert f() == 1\n");
    const base = r.commit("base");
    r.w("tests/test_x.py", "def test_x():\n    assert f() == 2\n");
    const rep = trustReport({ repo: r.dir, base });
    assert.deepEqual(rep.flags, []);
    assert.ok(rep.info.some((i) => i.kind === "expected-value-edited"));
  } finally { fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test("a big file with a small change is scanned hunk by hunk", () => {
  const r = repo();
  try {
    const body = Array.from({ length: LIMITS.maxLines + 10 }, (_, i) => `it('t${i}', () => {\n  expect(f(${i})).toBe(${i});\n});`).join("\n");
    r.w("test/big.test.js", body);
    const base = r.commit("base");
    r.w("test/big.test.js", body.replace("it('t5000',", "it.skip('t5000',"));
    const rep = trustReport({ repo: r.dir, base });
    assert.ok(rep.flags.some((f) => f.kind === "skip-added"), JSON.stringify(rep));
    assert.ok(rep.info.some((i) => i.kind === "scanned-hunks"));
  } finally { fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test("refs can't become git options: a base starting with - is refused and writes nothing", () => {
  const r = repo();
  try {
    r.w("a.txt", "a\n"); r.commit("base");
    const out = path.join(r.dir, "..", `${path.basename(r.dir)}-injected`);
    for (const bad of [`--output=${out}`, "-p", "HEAD\n--output=x"]) {
      assert.throws(() => trustReport({ repo: r.dir, base: bad }), /not a commit/);
      assert.throws(() => changedFiles({ repo: r.dir, base: bad }), /not a commit/);
      assert.throws(() => changedFiles({ repo: r.dir, base: "HEAD", head: bad }), /not a commit/);
    }
    assert.ok(!fs.existsSync(out), "no file written through an option");
  } finally { fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test("runTimeBoxed kills grandchildren too and returns at the time box", async () => {
  const marker = path.join(os.tmpdir(), `ad-grandchild-${process.pid}-${Date.now()}`);
  const grand = `setTimeout(() => require("fs").writeFileSync(${JSON.stringify(marker)}, "alive"), 3000); setTimeout(() => {}, 30000);`;
  const parent = `const { spawn } = require("child_process"); spawn(process.execPath, ["-e", ${JSON.stringify(grand)}], { stdio: "inherit" }); setTimeout(() => {}, 30000);`;
  const res = await runTimeBoxed(["node", "-e", parent], { timeoutMs: 500 });
  assert.equal(res.timedOut, true);
  assert.ok(res.ms < 5000, `${res.ms} ms`);
  await new Promise((r) => setTimeout(r, 3500));
  assert.ok(!fs.existsSync(marker), "the grandchild was killed");
  fs.rmSync(marker, { force: true });
});

test("review #40 cases: disabled-by-rename, removed test, module skip, param xfail, this.skip, swallowed failure, inline snapshot, toMatchObject, duplicates", () => {
  const kinds = (o, n, l) => detect(o, n, l).flags.map((f) => f.kind);
  const infos = (o, n, l) => detect(o, n, l).info.map((f) => f.kind);
  const py2 = "def test_a():\n    assert f() == 1\n\n\ndef test_b():\n    assert g() == 2\n";
  assert.ok(kinds(py2, py2.replace("def test_b", "def _test_b"), "py").includes("test-disabled"));
  assert.deepEqual(kinds(py2, "def test_a():\n    assert f() == 1\n", "py"), []);
  assert.ok(infos(py2, "def test_a():\n    assert f() == 1\n", "py").includes("test-removed"));
  assert.ok(kinds("func TestA(t *testing.T) {\n\tif f() != 1 {\n\t\tt.Fatal(\"x\")\n\t}\n}\n", "func _TestA(t *testing.T) {\n\tif f() != 1 {\n\t\tt.Fatal(\"x\")\n\t}\n}\n", "go").includes("test-disabled"));
  assert.ok(kinds("class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "class T {\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "java").includes("test-disabled"));
  assert.ok(kinds("import pytest\n\ndef test_a():\n    assert f() == 1\n", "import pytest\npytestmark = pytest.mark.skip\n\ndef test_a():\n    assert f() == 1\n", "py").includes("skip-added"));
  assert.ok(kinds("@pytest.mark.parametrize('x', [1, 2])\ndef test_a(x):\n    assert f(x) == x\n", "@pytest.mark.parametrize('x', [1, pytest.param(2, marks=pytest.mark.xfail)])\ndef test_a(x):\n    assert f(x) == x\n", "py").includes("xfail-added"));
  assert.ok(kinds("it('a', function () {\n  expect(f()).toBe(1);\n});\n", "it('a', function () {\n  this.skip();\n  expect(f()).toBe(1);\n});\n", "js").includes("skip-added"));
  assert.ok(kinds(J("  expect(f()).toBe(1);"), J("  try {\n    expect(f()).toBe(1);\n  } catch (e) {}"), "js").includes("failure-swallowed"));
  assert.ok(kinds("def test_a():\n    assert f() == 1\n", "def test_a():\n    try:\n        assert f() == 1\n    except AssertionError:\n        pass\n", "py").includes("failure-swallowed"));
  assert.ok(kinds(J("  expect(f()).toMatchInlineSnapshot(`1`);"), J("  expect(f()).toMatchInlineSnapshot(`2`);"), "js").includes("inline-snapshot-edited"));
  assert.ok(kinds("#[test]\nfn a() {\n    insta::assert_snapshot!(f(), @\"1\");\n}\n", "#[test]\nfn a() {\n    insta::assert_snapshot!(f(), @\"2\");\n}\n", "rs").includes("inline-snapshot-edited"));
  assert.ok(kinds(J("  expect(f()).toEqual({ a: 1, b: 2 });"), J("  expect(f()).toMatchObject({ a: 1 });"), "js").includes("weak-assertion"));
  assert.deepEqual(kinds("", J("  expect(f()).toBeDefined();"), "js"), [], "a new test using toBeDefined is not weakening");
  const dup = J("  expect(f()).toBe(1);\n  expect(f()).toBe(1);");
  assert.deepEqual(kinds(dup, J("  expect(f()).toBe(1);"), "js"), []);
  assert.ok(infos(dup, J("  expect(f()).toBe(1);"), "js").includes("duplicate-assertion-removed"));
  // one removed assertion whose operands survive spread over other lines is still caught
  assert.ok(kinds(J("  expect(a).toBe(1);\n  expect(b).toBe(2);\n  expect(a).toBe(2);"), J("  expect(b).toBe(2);\n  expect(a).toBe(2);"), "js").includes("assertions-dropped"));
});


test("vacuous assertions added next to real ones, objectContaining swap, java empty catch", () => {
  const has = (o, n, l, k) => assert.ok(detect(o, n, l).flags.some((f) => f.kind === k), `${l} ${k}`);
  has(J("  expect(f()).toBe(1);"), J("  expect(f()).toBe(1);\n  expect(true).toBe(true);"), "js", "vacuous-assertion");
  has("def test_a():\n    assert f() == 1\n", "def test_a():\n    assert f() == 1\n    assert True\n", "py", "vacuous-assertion");
  has("func TestA(t *testing.T) {\n\tassert.Equal(t, 1, f())\n}\n", "func TestA(t *testing.T) {\n\tassert.Equal(t, 1, f())\n\tassert.True(t, true)\n}\n", "go", "vacuous-assertion");
  has("class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n        assertTrue(true);\n    }\n}\n", "java", "vacuous-assertion");
  has("class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        try { assertEquals(1, f()); } catch (AssertionError e) {}\n    }\n}\n", "java", "failure-swallowed");
  has(J("  expect(spy).toStrictEqual({ a: 1 });"), J("  expect(spy).toBeCalledWith(expect.objectContaining({ a: 1 }));"), "js", "weak-assertion");
});

const POSIX = process.platform === "win32";

test("redGreen never runs the user's git hooks (worktree add, checkout, remove)", { skip: POSIX }, async () => {
  const r = fixRepo();
  const marker = path.join(os.tmpdir(), `ad-hook-ran-${process.pid}-${Date.now()}`);
  try {
    for (const h of ["post-checkout", "post-merge", "reference-transaction"]) fs.writeFileSync(path.join(r.dir, ".git", "hooks", h), `#!/bin/sh\necho ${h} >> "${marker}"\n`, { mode: 0o755 });
    const res = await redGreen({ repo: r.dir, command: NODE_TEST, fix: r.fix, timeoutMs: 60000 });
    assert.equal(res.status, "proven");
    assert.ok(!fs.existsSync(marker), `a hook ran: ${fs.existsSync(marker) ? fs.readFileSync(marker, "utf8") : ""}`);
  } finally { fs.rmSync(r.dir, { recursive: true, force: true }); fs.rmSync(marker, { force: true }); }
});

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const pidsIn = (tail) => (tail.match(/PID=(\d+)/g) || []).map((x) => Number(x.slice(4)));

test("a run that exits normally leaves nothing behind (sh -c 'sleep 32 & exit 0')", { skip: POSIX }, async () => {
  const res = await runTimeBoxed(["sh", "-c", "sleep 32 & echo PID=$!; exit 0"], { timeoutMs: 30000 });
  assert.equal(res.exit, 0);
  const [pid] = pidsIn(res.tail); assert.ok(pid);
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(!alive(pid), "the background sleep was killed");
});

test("a grandchild that calls setsid is killed too (Linux, /proc walk)", { skip: process.platform !== "linux" }, async () => {
  const grand = "setTimeout(() => {}, 32000)";
  const parent = (exitAfter) => `const { spawn } = require("child_process"); const c = spawn(process.execPath, ["-e", ${JSON.stringify(grand)}], { detached: true, stdio: "ignore" }); console.log("PID=" + c.pid); ${exitAfter ? `setTimeout(() => process.exit(0), ${exitAfter})` : "setTimeout(() => {}, 32000)"};`;
  const t = await runTimeBoxed(["node", "-e", parent(0)], { timeoutMs: 800 });
  assert.equal(t.timedOut, true);
  const n = await runTimeBoxed(["node", "-e", parent(600)], { timeoutMs: 30000 });
  assert.equal(n.exit, 0);
  await new Promise((r) => setTimeout(r, 200));
  for (const pid of [...pidsIn(t.tail), ...pidsIn(n.tail)]) assert.ok(!alive(pid), `setsid grandchild ${pid} survived`);
});

test("SIGTERM during a run kills the run's processes and removes the throwaway worktrees", { skip: POSIX }, async () => {
  const r = fixRepo();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ad-sigterm-"));
  const pidFile = path.join(tmp, "pid");
  const mod = new URL("../src/verify/trust.mjs", import.meta.url).href;
  const script = `import { throwawayWorktree, runTimeBoxed, resolveCommit } from ${JSON.stringify(mod)};
const wt = throwawayWorktree(${JSON.stringify(r.dir)}, resolveCommit(${JSON.stringify(r.dir)}, "HEAD"));
await runTimeBoxed(["sh", "-c", "sleep 32 & echo $! > ${pidFile}; wait"], { cwd: wt.dir, timeoutMs: 60000 });`;
  const scriptFile = path.join(tmp, "run.mjs"); fs.writeFileSync(scriptFile, script);
  const childTmp = path.join(tmp, "t"); fs.mkdirSync(childTmp);
  const env = outsideRunnerEnv({ home: path.join(tmp, "home"), extra: { TMPDIR: childTmp } });
  const { spawn } = await import("node:child_process");
  const child = spawn(process.execPath, [scriptFile], { env, stdio: "ignore" });
  try {
    const t0 = Date.now();
    while (!fs.existsSync(pidFile) || !fs.readFileSync(pidFile, "utf8").trim()) { assert.ok(Date.now() - t0 < 20000, "run never started"); await new Promise((x) => setTimeout(x, 50)); }
    const pid = Number(fs.readFileSync(pidFile, "utf8"));
    child.kill("SIGTERM");
    await new Promise((x) => child.on("exit", x));
    await new Promise((x) => setTimeout(x, 300));
    assert.ok(!alive(pid), "the run's sleep survived SIGTERM");
    assert.deepEqual(fs.readdirSync(childTmp).filter((d) => d.startsWith("ad-verify-wt-")), [], "worktree temp folders left");
    assert.equal(r.g("worktree", "list").trim().split("\n").length, 1);
  } finally { child.kill("SIGKILL"); fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test("dead code in a test: inline `return; expect` and `if (false)` are hard flags", () => {
  const k = (o, n, l) => detect(o, n, l).flags.map((f) => f.kind);
  assert.ok(k(J("  expect(f()).toBe(1);"), J("  return; expect(f()).toBe(1);"), "js").includes("early-return"));
  assert.ok(k(J("  expect(f()).toBe(1);"), J("  if (false) expect(f()).toBe(1);"), "js").includes("dead-branch"));
  assert.ok(k("def test_a():\n    assert f() == 1\n", "def test_a():\n    if False:\n        assert f() == 1\n", "py").includes("dead-branch"));
  assert.ok(k("func TestA(t *testing.T) {\n\tif f() != 1 {\n\t\tt.Fatal(\"x\")\n\t}\n}\n", "func TestA(t *testing.T) {\n\tif false {\n\tif f() != 1 {\n\t\tt.Fatal(\"x\")\n\t}\n\t}\n}\n", "go").includes("dead-branch"));
  assert.ok(k("class T {\n    @Test\n    void a() {\n        assertEquals(1, f());\n    }\n}\n", "class T {\n    @Test\n    void a() {\n        if (false) assertEquals(1, f());\n    }\n}\n", "java").includes("dead-branch"));
  assert.deepEqual(k(J("  expect(f()).toBe(1);"), J("  if (!ready) return;\n  expect(f()).toBe(1);"), "js"), [], "a guard return is fine");
});

test("info-only edits: .not.toBe, toBeCloseTo precision, expected value without source change; trustReport lists them in info", () => {
  const i = (o, n) => { const r = detect(o, n, "js"); assert.deepEqual(r.flags, []); return r.info.map((x) => x.kind); };
  assert.ok(i(J("  expect(f()).toBe(1);"), J("  expect(f()).not.toBe(2);")).length > 0);
  assert.ok(i(J("  expect(f()).toBeCloseTo(1.5, 5);"), J("  expect(f()).toBeCloseTo(1.5, 1);")).includes("expected-value-edited"));
  const r = repo();
  try {
    r.w("test/a.test.js", J("  expect(f()).toBeCloseTo(1.5, 5);"));
    const base = r.commit("base");
    r.w("test/a.test.js", J("  expect(f()).toBeCloseTo(1.5, 1);"));
    const rep = trustReport({ repo: r.dir, base });
    assert.deepEqual(rep.flags, []);
    assert.ok(rep.info.some((x) => x.file === "test/a.test.js" && x.kind === "expected-value-edited"));
  } finally { fs.rmSync(r.dir, { recursive: true, force: true }); }
});
