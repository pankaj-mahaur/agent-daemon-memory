// The command line of the loop: wrapup status/skip/brief/submit, config wrapup, and the wrap-up queue
// inside `review` (list, undo, restore). Through the package's own CLI main, on a temp HOME.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, submitVia, writeTranscript, user, assistant, toolUse, hoBody } from "../testkit/wrapup-fixtures.mjs";
import { main } from "../src/memory-install/cli.mjs";
import { withWorkDir } from "../src/env/workdir.mjs";
import { updateSession } from "../src/wrapup/state.mjs";
import { listProposals } from "../src/wrapup/store.mjs";
import { wrapupMain, configWrapupMain } from "../src/wrapup/cli.mjs";
import { realToken } from "../testkit/wrapup-fixtures.mjs";
import { readConfig } from "../src/wrapup/config.mjs";

const world = makeWorld();
after(() => world.cleanup());
const P = world.project;
const run = async (argv, opts = {}) => {
  const lines = [];
  const code = await withWorkDir(P, () => main(argv, { log: (l) => lines.push(l), env: { ...process.env }, ...opts }));
  return { code, text: lines.join("\n") };
};

test("wrapup status, skip, brief and submit from the command line (an agent's shell may run these: they write pending data only)", async () => {
  assert.match((await run(["wrapup", "status"])).text, /wrap-up mode: auto/);
  const transcript = writeTranscript(world, "cli", [user("fix the parser"), assistant([toolUse("Edit", { file_path: path.join(P, "src/parser.js") }, "e1")])]);
  updateSession(P, "cli-1", (s) => ({ ...s, cwd: P, transcript, typed: 2, corrections: 0, status: "typed" }));
  const brief = (await run(["wrapup", "brief"])).text;
  const id = /^brief_id: (\S+)/m.exec(brief)?.[1];
  assert.ok(id);
  const file = path.join(world.base, "answer.json");
  fs.writeFileSync(file, JSON.stringify({ brief_id: id, proposals: [{ kind: "handoff", title: "h", body: hoBody("state") }] }));
  assert.match((await run(["wrapup", "submit", "--file", file])).text, /saved 1 for the user's review/);
  assert.match((await run(["wrapup", "status"])).text, /1 waiting/);
  assert.match((await run(["wrapup", "skip"])).text, /skipped for this session/);
  assert.equal((await run(["wrapup", "submit", "--file", path.join(world.base, "missing.json")])).code, 1);
  assert.equal((await run(["wrapup", "nope"])).code, 1);
});

test("config wrapup: narrowing needs nothing; turning it up needs the user's own terminal (an agent's shell is refused)", async () => {
  // the loop has run here (a brief was built above) and no settings file was ever written: it reads as offer, never as the default
  assert.match((await run(["config", "wrapup"])).text, /Wrap-up is offer/);
  assert.match((await run(["config", "wrapup", "off"])).text, /now off/);
  assert.equal(readConfig().mode, "off");
  // widening from a refused token: nothing changes
  const lines = [];
  const code = await configWrapupMain(["auto"], { out: (l) => lines.push(l), token: async () => ({ refused: "needs your own terminal" }) });
  assert.equal(code, 2);
  assert.equal(readConfig().mode, "off");
  // with the user's token
  const ok = await configWrapupMain(["offer"], { out: (l) => lines.push(l), token: async () => ({ token: await realToken() }) });
  assert.equal(ok, 0);
  assert.equal(readConfig().mode, "offer");
  assert.equal(await configWrapupMain(["auto"], { out: () => {}, token: async () => ({ token: await realToken() }) }), 0);
  assert.equal(await configWrapupMain(["kinds", "-skill", "-doc"], { out: () => {} }), 0);
  assert.deepEqual(readConfig().off.length, 6, "skill-new, -update, -lesson, -retire and doc-update, doc-new");
  assert.equal(await configWrapupMain(["exclude", "docs/internal/"], { out: () => {} }), 0);
  assert.deepEqual(readConfig().exclude, ["docs/internal/"]);
  assert.equal(await configWrapupMain(["bogus"], { out: () => {} }), 1);
  assert.equal(await configWrapupMain(["kinds", "+nothing"], { out: () => {} }), 1);
  assert.equal(await configWrapupMain(["kinds", "+skill", "+doc"], { out: () => {} }), 2, "no token given");
  await configWrapupMain(["kinds", "+skill", "+doc"], { out: () => {}, token: async () => ({ token: await realToken() }) });
  assert.deepEqual(readConfig().off, []);
  await configWrapupMain(["include", "docs/internal/"], { out: () => {}, token: async () => ({ token: await realToken() }) });
  assert.deepEqual(readConfig().exclude, []);
});

test("review --wrapup --list prints the queue and changes nothing; the plain list names it too; undo and restore parse", async () => {
  await world.reset();
  await submitVia(world, [{ kind: "handoff", title: "State", body: hoBody("next: the parser") }]);
  const l = await run(["review", "--wrapup", "--list"]);
  assert.match(l.text, /Wrap-up proposals \(1 waiting\)/);
  assert.match(l.text, /handoff\s+State/);
  assert.equal(listProposals(P, { status: "pending" }).length, 1);
  const plain = await run(["review", "--list"]);
  assert.match(plain.text, /Wrap-up proposals \(1 waiting\)/, "one queue: a plain review lists them too");
  // not a terminal here: no apply path runs
  const nt = await run(["review", "--wrapup"], { isTTY: () => false });
  assert.match(nt.text, /listing only|can't run|needs an interactive terminal/);
  assert.equal(listProposals(P, { status: "pending" }).length, 1);
  const u = await run(["review", "undo", "nothing"], { isTTY: () => false });
  assert.notEqual(u.code, 0);
  const bad = await run(["review", "--kind", "bogus", "--wrapup"], { isTTY: () => false });
  assert.ok(bad.code !== 0 || /no kind called/.test(bad.text));
  const r = await run(["review", "restore", "nothing"]);
  assert.match(r.text, /Can't restore/);
});

test("wrapupMain: brief for a project with no session says so; --last with nothing waiting says so", async () => {
  await world.reset();
  const out = [];
  assert.equal(await wrapupMain(["brief"], { out: (l) => out.push(l), cwd: P }), 0);
  assert.match(out.join("\n"), /no session has been recorded/);
  out.length = 0;
  await wrapupMain(["brief", "--last"], { out: (l) => out.push(l), cwd: P });
  assert.match(out.join("\n"), /no earlier session is waiting/);
});
