// The shell parser's extras beside argv (rules/shell.mjs commandsIn): redirects, a command's own assignments, the command
// feeding it, and the shell it runs in. The delete block and the rules read them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { commandsIn } from "../src/rules/shell.mjs";

test("the parser gives each command its redirects, its own assignments and the command feeding it", () => {
  const f = commandsIn("X=1 Y=2 tee -a f >> g < h 2>&1; echo hi >&2; cat a | sqlite3 b.db");
  assert.deepEqual(f[0].redirects, [{ op: ">>", target: "g", write: true }, { op: "<", target: "h", write: false }]);
  assert.deepEqual(f[0].assigns, ["X=1", "Y=2"]);
  assert.deepEqual(f[1].redirects, []);
  assert.deepEqual(f[3].pipedFrom.argv, ["cat", "a"]);
  assert.deepEqual(commandsIn("echo x &> ~/a.log")[0].redirects, [{ op: "&>", target: "~/a.log", write: true }]);
  assert.deepEqual(commandsIn("Set-Content x > out.txt", { dialect: "powershell" })[0].redirects, [{ op: ">", target: "out.txt", write: true }]);
  assert.deepEqual(commandsIn("echo x > out.txt", { dialect: "cmd" })[0].redirects, [{ op: ">", target: "out.txt", write: true }]);
});

test("the parser says which shell a command runs in: a subshell and a nested script are below the line's own", () => {
  const scopes = (line) => Object.fromEntries(commandsIn(line).map((f) => [f.argv.join(" "), f.scope]));
  const s = scopes("a; (b; (c); d); e; (f)");
  assert.equal(s.a, "0");
  assert.equal(s.e, "0");
  assert.equal(s.b, s.d);
  assert.ok(s.b.startsWith("0.") && s.c.startsWith(`${s.b}.`));
  assert.notEqual(s.f, s.b, "another subshell is another shell");
  const n = commandsIn("(x; bash -c 'y; z'); echo $(w)");
  const at = (name) => n.find((f) => f.argv[0] === name).scope;
  assert.ok(at("y").startsWith(`${at("x")}.n`));
  assert.equal(at("y"), at("z"));
  assert.notEqual(at("w"), at("echo"));
  assert.equal(scopes("case $x in a) b;; esac; c").c, "0", "a case pattern's ) closes no subshell");
});

test("a nested shell's commands carry the environment it was started with; `bash -n` runs nothing; a quoted ~ is marked", () => {
  const rm = (line) => commandsIn(line).find((f) => f.argv[0] === "rm");
  assert.deepEqual(rm("A=1 HOME=/tmp/h bash -c 'rm x'").env, ["A=1", "HOME=/tmp/h"]);
  assert.deepEqual(rm("env -i HOME=/tmp/h sh -c 'rm x'").env, ["HOME=/tmp/h"]);
  assert.deepEqual(rm("A=1 bash -c \"B=2 sh -c 'rm x'\"").env, ["A=1", "B=2"]);
  assert.equal(rm("HOME=/tmp/h rm x")?.env, undefined, "a command's own prefix is in its assigns");
  assert.equal(rm("bash -n -c 'rm x'"), undefined);
  assert.equal(rm("bash -n <<'EOF'\nrm x\nEOF"), undefined);
  assert.ok(rm("bash -c 'rm x' -n"), "an argument of the script is no option");
  assert.deepEqual(rm("rm '~/a' ~/b \"~\"/c ~/'d'").tildes, ["~/a", "~/c"]);
});
