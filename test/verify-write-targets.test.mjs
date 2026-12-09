// src/verify/write-targets.mjs: which paths a shell command writes. Dev fixtures must be
// exact; the held-out set (never tuned on) has floors and prints its numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeTargets, WT_LIMITS } from "../src/verify/write-targets.mjs";
import { DEV } from "./fixtures/verify/wt-dev.mjs";
import { DEV2 } from "./fixtures/verify/wt-dev2.mjs";
import { HOLDOUT } from "./fixtures/verify/wt-holdout.mjs";

function score(F) {
  let tp = 0, fp = 0, fn = 0, silent = 0, unk = 0, exact = 0; const wrong = [];
  for (const [c, exp, eu] of F) {
    const r = writeTargets(c); const w = new Set(exp); const ctp = r.targets.filter((x) => w.has(x)).length;
    tp += ctp; fp += r.targets.length - ctp; fn += w.size - ctp; if (r.unknown) unk++;
    if (w.size > ctp && !r.unknown) silent++;
    if (r.targets.length === ctp && w.size === ctp && r.unknown === eu) exact++; else wrong.push(`${c} -> ${JSON.stringify(r.targets)} unknown=${r.unknown}`);
  }
  return { n: F.length, exact, precision: tp / (tp + fp), recall: tp / (tp + fn), unknownRate: unk / F.length, silent, wrong };
}

test("dev fixtures (P0h spike + its held-out) are exact", () => {
  for (const F of [DEV, DEV2]) assert.deepEqual(score(F).wrong, []);
});

test("held-out fixtures (never tuned on): precision >= 0.9, recall >= 0.85, no silent miss", (t) => {
  const s = score(HOLDOUT);
  t.diagnostic(`held-out n=${s.n} exact=${s.exact} P=${s.precision.toFixed(2)} R=${s.recall.toFixed(2)} unknown=${s.unknownRate.toFixed(2)} ${s.wrong.join("; ")}`);
  assert.ok(s.precision >= 0.9); assert.ok(s.recall >= 0.85); assert.equal(s.silent, 0);
});

test("spike fixes: output flags are unknown, BSD sed -i '', sudo/doas unwrapped but unknown", () => {
  for (const c of ["curl -o page.html https://x", "curl --output=page.html https://x", "wget -O f.tgz u", "tsc --outDir lib"]) {
    const r = writeTargets(c); assert.equal(r.unknown, true, c); assert.equal(r.targets.length, 1, c);
  }
  assert.deepEqual(writeTargets("ls -o").unknown, false, "read-only commands keep -o as a flag");
  assert.deepEqual(writeTargets("sed -i '' 's/a/b/' mac.txt"), { targets: ["mac.txt"], unknown: false, reasons: [] });
  for (const c of ["sudo rm /etc/x", "sudo -u root rm /etc/x", "doas rm /etc/x"]) {
    const r = writeTargets(c); assert.equal(r.unknown, true, c); assert.deepEqual(r.targets, ["/etc/x"], c);
  }
});

test("caps: over 64 KB or over 200 commands is unknown", () => {
  const big = `echo ${"x".repeat(WT_LIMITS.maxBytes)} > a`;
  assert.deepEqual(writeTargets(big), { targets: [], unknown: true, reasons: ["command over 64 KB"] });
  const many = Array.from({ length: 250 }, (_, i) => `touch f${i}`).join("; ");
  const r = writeTargets(many);
  assert.equal(r.unknown, true); assert.ok(r.reasons.includes("over 200 commands")); assert.equal(r.targets.length, 200);
  assert.equal(writeTargets(Array.from({ length: 200 }, (_, i) => `touch f${i}`).join("; ")).unknown, false);
  assert.equal(writeTargets(null).unknown, true);
  assert.equal(writeTargets("echo $(".repeat(3) + "echo x" + ")".repeat(3)).unknown, false, "shallow nesting is parsed");
  assert.equal(writeTargets("echo $(".repeat(20) + "echo x" + ")".repeat(20)).unknown, true, "deep nesting fails closed");
});

test("one case per write rule", () => {
  const cases = [
    ["echo hi > a.txt", ["a.txt"]], ["echo hi >> a.txt", ["a.txt"]], ["echo hi | tee b", ["b"]],
    ["rm a", ["a"]], ["unlink a", ["a"]], ["rmdir d", ["d"]], ["shred a", ["a"]], ["touch a", ["a"]], ["mkdir d", ["d"]],
    ["truncate -s 0 a", ["a"]], ["cp a b", ["b"]], ["mv a b", ["b", "a"]], ["install a b", ["b"]], ["ln -s a b", ["b"]],
    ["dd if=x of=y", ["y"]], ["sed -i s/a/b/ f", ["f"]], ["perl -pi -e s/a/b/ f", ["f"]], ["cd d && rm a", ["d/a"]],
    ["(cd d; rm a); rm b", ["d/a", "b"]], ["time rm a", ["a"]], ["pushd d && rm a", ["d/a"]], ["nice rm a", ["a"]], ["command rm a", ["a"]], ["nohup rm a", ["a"]], ["echo $(rm a)", ["a"]],
  ];
  for (const [c, want] of cases) assert.deepEqual(writeTargets(c).targets.sort(), [...want].sort(), c);
  for (const c of ["git checkout -- a", "node x.js", "./run.sh", "$CMD a", "rm *.log", "rm $F", "cd $D && rm a", "find . -delete", "popd; rm a"]) assert.equal(writeTargets(c).unknown, true, c);
  for (const c of ["find . -name x", "node --version", "ls > /dev/null", "echo 2>&1", "cat a | grep b"]) assert.equal(writeTargets(c).unknown, false, c);
});

test("pure and fast: < 200 µs per command on average (CI headroom)", () => {
  const all = [...DEV, ...DEV2, ...HOLDOUT].map(([c]) => c);
  const t0 = performance.now(); for (let i = 0; i < 200; i++) for (const c of all) writeTargets(c);
  const us = ((performance.now() - t0) * 1000) / (200 * all.length);
  assert.ok(us < 200, `${us} µs`);
});

test("unknown is the default: only read-only commands return no writes", () => {
  for (const c of ["prettier --write src", "eslint --fix .", "gofmt -w main.go", "black app", "chmod -R 755 d", "pip install x", "python3.11 -c 'open(1)'", "vim a.txt", "tsc", "cmd"]) assert.equal(writeTargets(c).unknown, true, c);
  for (const c of ["prettier --version", "ls -la", "cat a | sort | uniq", "git status", "git -C sub log --oneline", "git branch --show-current", "git config --get user.name"]) assert.equal(writeTargets(c).unknown, false, c);
});

test("git: global options are skipped; every subcommand but a read-only list is unknown", () => {
  for (const c of ["git -C sub checkout -- f", "git commit -am x", "git -c core.x=1 reset --hard", "git --git-dir=.git stash", "git add .", "git branch new", "git diff --output=x.patch", "git $SUB"]) assert.equal(writeTargets(c).unknown, true, c);
});

test("read-only names with a write mode: sort -o, uniq out, sed w/e, xxd out, yq -i, tree -o, less -o, history -w, base64 -o", () => {
  const T = (c, want) => assert.deepEqual(writeTargets(c).targets, want, c);
  T("sort -o f g", ["f"]); T("sort --output=f g", ["f"]); T("sort -of g", ["f"]);
  T("uniq a b", ["b"]); T("uniq -f 1 a b", ["b"]); T("xxd -r a b", ["b"]); T("xxd a b", ["b"]);
  for (const c of ["sed -n 'w out' f", "sed 's/a/b/w out' f", "sed -f s.sed f", "sed '1e date' f", "yq -i '.a=1' f.yml", "tree -o t.txt", "less -o log f", "history -w h", "base64 -o out in",
    "awk '{print > \"x\"}' f", "tar -xf a.tgz", "unzip a.zip", "patch -p1", "split a", "csplit a 1", "gzip a", "gunzip a.gz", "openssl enc -out x", "git diff --output=x"]) assert.equal(writeTargets(c).unknown, true, c);
  for (const c of ["sort a", "uniq a", "sed -n '1,5p' a", "sed s/a/b/ f", "xxd a", "less f", "tree", "base64 a"]) assert.deepEqual(writeTargets(c), { targets: [], unknown: false, reasons: [] }, c);
  T("base64 -d a > b", ["b"]); assert.equal(writeTargets("curl -o x u").unknown, true); assert.equal(writeTargets("wget -O x u").unknown, true);
});
