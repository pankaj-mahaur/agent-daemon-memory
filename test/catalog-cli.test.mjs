// The five read verbs: what they print, their exit codes, and that they write nothing. Temp folders
// and temp homes only; they run the same from an agent's shell and a pipe.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { catalogMain } from "../src/catalog/runtime/cli.mjs";
import { makeBundle, tempDir, writeFiles } from "../testkit/catalog-tree.mjs";
import { builtData, fillers, wordItem } from "../testkit/catalog-serve.mjs";

const VERSION = "9.9.9";

async function run(t, argv, { data, cwd = tempDir(t), home = tempDir(t) } = {}) {
  const out = [];
  const err = [];
  const code = await catalogMain(argv, {
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    env: { HOME: home, AD_ROOT: path.join(home, ".agent-daemon"), AD_TOOL_SHELL: "1" },
    cwd,
    dirs: [data ?? path.join(home, "no-such")],
    version: VERSION,
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

const items = () => [
  wordItem("lamp-wick", { about: "a lamp wick smokes", tier: "core" }),
  wordItem("glass-cloud", { about: "the lamp glass is cloudy", tags: { phase: ["build"], stack: ["any"], field: ["software"], scope: "generic", form: ["checklist"] } }),
  wordItem("lamp-oil", { about: "the lamp oil is low", tier: "experimental" }),
  wordItem("lamp-draft", { about: "a lamp draft", status: "proposed", since: null }),
  ...fillers(),
];

test("find, show, browse, list and start print their answers and exit 0", async (t) => {
  const data = builtData(t, items(), { version: VERSION, bundles: [makeBundle("lamp-kit", ["lamp-wick", "glass-cloud"], { status: "accepted" })] });
  const found = await run(t, ["find", "lamp", "wick", "smokes"], { data });
  assert.equal(found.code, 0, found.err);
  assert.match(found.out, /^catalog: \d+ of \d+ for "lamp wick smokes"/);
  assert.match(found.out, /\n1 lamp-wick \| /);
  assert.doesNotMatch(found.out, /lamp-oil|lamp-draft/);
  assert.match(found.out, /more: catalog show <id> --part body \| related: catalog show <id> --part related$/);

  assert.match((await run(t, ["find", "lamp", "oil", "low", "--include", "experimental"], { data })).out, /\n1 lamp-oil \| /);
  assert.match((await run(t, ["find", "lamp", "oil", "low", "--tier", "experimental"], { data })).out, /\n1 lamp-oil \| /);
  assert.doesNotMatch((await run(t, ["find", "lamp", "--phase", "build"], { data })).out, /lamp-wick/);
  assert.match((await run(t, ["find", "lamp", "--serve", "nothing"], { data })).out, /no confident match/);

  const card = await run(t, ["show", "lamp-wick"], { data });
  assert.equal(card.code, 0, card.err);
  assert.match(card.out, /^catalog item lamp-wick v1 sha [0-9a-f]{12} tier core status accepted/);
  assert.match(card.out, /use when:\n- a lamp wick smokes/);
  assert.match((await run(t, ["show", "lamp-wick", "--part", "body"], { data })).out, /# lamp-wick\n\nPlain text\./);

  const shelves = await run(t, ["browse"], { data });
  assert.match(shelves.out, /debug \(2\)/);
  const shelf = await run(t, ["browse", "debug"], { data });
  assert.match(shelf.out, /^  lamp-wick \| skill \| core \| /m);
  assert.match(shelf.out, /^  glass-cloud \| skill \| curated \| /m);
  assert.doesNotMatch(shelf.out, /lamp-draft|lamp-oil/);
  assert.match((await run(t, ["browse", "--bundles"], { data })).out, /^lamp-kit \| .* members: lamp-wick, glass-cloud$/m);

  assert.match((await run(t, ["list", "tags"], { data })).out, /^catalog tags\nstack: any \(\d+\)/);
  assert.match((await run(t, ["list", "installed"], { data })).out, /^catalog installed\n\(nothing to show\)$/);
  assert.match((await run(t, ["list", "related", "lamp-wick"], { data })).out, /bundles: lamp-kit/);

  const started = await run(t, ["start"], { data });
  assert.equal(started.code, 0, started.err);
  assert.match(started.out, /This project:\n  stack: nothing detected/);
  assert.match(started.out, /Shelves:/);
  assert.match(started.out, /`catalog plan <id>` shows what it would write; `catalog install <id>` is typed by you, in your own terminal\./);
});

test("the read verbs write nothing, in the project or in the home", async (t) => {
  const data = builtData(t, items(), { version: VERSION });
  const cwd = tempDir(t);
  const home = tempDir(t);
  writeFiles(cwd, { "package.json": JSON.stringify({ name: "x", dependencies: { react: "^19.0.0" } }) });
  for (const argv of [["start"], ["find", "lamp", "wick"], ["show", "lamp-wick"], ["browse"], ["list", "project"]]) {
    const got = await run(t, argv, { data, cwd, home });
    assert.equal(got.code, 0, `${argv}: ${got.err}`);
  }
  assert.deepEqual(fs.readdirSync(cwd), ["package.json"]);
  assert.deepEqual(fs.readdirSync(home), []);
});

test("exit codes: 1 not done, 2 usage or not offered, 3 data missing or damaged", async (t) => {
  const data = builtData(t, items(), { version: VERSION });
  for (const argv of [["show", "lamp-draft"], ["show", "no-such-item"], ["list", "related", "no-such-item"]]) {
    const got = await run(t, argv, { data });
    assert.equal(got.code, 1, `${argv}: ${got.out}${got.err}`);
    assert.equal(got.out, "");
  }
  for (const argv of [[], ["nope"], ["install", "lamp-wick"], ["find"], ["find", "lamp", "--bogus", "x"], ["find", "lamp", "--limit", "0"], ["find", "lamp", "--kind"], ["show"], ["browse", "no-such-category"], ["list", "everything"], ["list", "related"]]) {
    assert.equal((await run(t, argv, { data })).code, 2, argv.join(" "));
  }
  // The agent's shell (above) is never the user's terminal: it gets the command to type.
  assert.match((await run(t, ["install", "lamp-wick"], { data })).err, /your own terminal: run `npx .* catalog install lamp-wick` there\. Nothing changed; carry on without it\./);

  const missing = await run(t, ["find", "lamp"]);
  assert.equal(missing.code, 3);
  assert.match(missing.err, /no catalog data/);
  fs.appendFileSync(path.join(data, "rows.jsonl"), " ");
  assert.equal((await run(t, ["find", "lamp"], { data })).code, 3);
  assert.equal((await run(t, ["help"])).code, 0);
});
