// M1: adopting an existing architecture doc (src/packs/map/map-adopt.mjs; plan 4.3): the planner is deterministic and adds only markers; the
// read-only `packs map adopt --check` shows it. The one-step apply is map-adopt-apply.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, commitAll, MAP_TEXT, repo, writeDoc } from "../testkit/map-fixtures.mjs";
import { idForHeading, planAdopt } from "../src/packs/map/map-adopt.mjs";
import { parseMap } from "../src/packs/map/sections.mjs";
import { lintMap } from "../src/packs/map/lint.mjs";
import { mapMain } from "../src/packs/cli/map.mjs";
import { trackedFiles } from "../src/packs/map/tree.mjs";

after(cleanup);

const blob = (n) => String(n).padStart(40, "0");
const FILES = new Map(["src/hooks/dispatch.mjs", "src/hooks/routes.mjs", "src/wrapup/apply.mjs", "bin/cli.mjs", "README.md"].map((p, i) => [p, blob(i + 1)]));

const PLAIN = [
  "# Architecture",
  "",
  "Intro text, no marker here.",
  "",
  "## Overview of the modules",
  "",
  "The engines: hooks in `src/hooks/` and wrap-up in `src/wrapup/apply.mjs`.",
  "- Anything goes here, with no path at all.",
  "",
  "## Entry points",
  "",
  "Start at `bin/cli.mjs`.",
  "",
  "## Request flow",
  "",
  "A hook event reaches `src/hooks/routes.mjs` first.",
  "",
  "## Conventions",
  "",
  "No paths in this one.",
  "",
  "## Acknowledgements",
  "",
  "Thanks to `README.md`.",
  "",
].join("\n");

test("headings are matched to the five section ids by their words", () => {
  assert.equal(idForHeading("Overview of the modules"), "modules");
  assert.equal(idForHeading("Entry points"), "entry-points");
  assert.equal(idForHeading("Request flow"), "flows");
  assert.equal(idForHeading("Conventions"), "conventions");
  assert.equal(idForHeading("Where to change what"), "where-to-change");
  assert.equal(idForHeading("Acknowledgements"), null);
});

test("planAdopt adds a marker before each heading that names a section and has a tracked path under it; no other text changes", () => {
  const plan = planAdopt({ text: PLAIN, rel: "docs/architecture.md", files: FILES });
  assert.equal(plan.ok, true, JSON.stringify(plan));
  assert.deepEqual(plan.sections.map((s) => s.id), ["modules", "entry-points", "flows"], "conventions has no path, acknowledgements names no section");
  assert.deepEqual(plan.sections[0].anchors, ["src/hooks/", "src/wrapup/apply.mjs"]);
  // removing the added marker lines gives back the original text exactly
  const back = plan.newText.split("\n").filter((l) => !l.startsWith("<!-- map:section")).join("\n");
  assert.equal(back, PLAIN);
  const doc = parseMap(plan.newText);
  assert.deepEqual(doc.sections.map((s) => s.id), ["modules", "entry-points", "flows"]);
  assert.equal(lintMap(plan.newText, { files: FILES, base: PLAIN }).ok, true);
});

test("it refuses with a reason: already a map, nothing to anchor, over the cap, no git, empty", () => {
  assert.equal(planAdopt({ text: MAP_TEXT, files: FILES }).already, true);
  assert.match(planAdopt({ text: "# T\n\n## Modules\n\nno paths\n", files: FILES }).why, /nothing to anchor a section to/);
  assert.match(planAdopt({ text: `# T\n\n## Modules\n\n\`src/hooks/\`\n\n${"word ".repeat(2000)}`, files: FILES }).why, /at most 8000/);
  assert.match(planAdopt({ text: PLAIN, files: null }).why, /git did not answer/);
  assert.match(planAdopt({ text: "  \n", files: FILES }).why, /empty/);
  assert.match(planAdopt({ text: "# T\n\n<!-- a note -->\n## Modules\n\n`src/hooks/`\n", files: FILES }).why, /HTML comment/);
});

test("a heading that names a section twice gets one marker, at the first; and a path that is not tracked is not an anchor", () => {
  const twice = "# T\n\n## Modules\n\n`src/hooks/`\n\n## Modules\n\n`src/wrapup/apply.mjs`\n";
  const plan = planAdopt({ text: twice, files: FILES });
  assert.deepEqual(plan.sections, [{ id: "modules", anchors: ["src/hooks/", "src/wrapup/apply.mjs"] }], "the second one's text is part of the first one's section, so its path is an anchor too");
  assert.equal(plan.newText.indexOf("<!-- map:section"), twice.indexOf("## Modules"));
  const ghost = "# T\n\n## Modules\n\nSee `src/ghost/x.mjs` and `src/hooks/dispatch.mjs`.\n";
  assert.deepEqual(planAdopt({ text: ghost, files: FILES }).sections[0].anchors, ["src/hooks/dispatch.mjs"]);
});

test("the heading that names the modules wins over a broad one above it, and every path of the section is an anchor", () => {
  const files = new Map(["src/app.mjs", "src/api/orders.mjs", "src/api/users.mjs", "src/db/pool.mjs", "src/ui/cart.mjs", "bin/cli.mjs"].map((p, i) => [p, blob(i + 1)]));
  const doc = "# Shop\n\n## Overview\n\nA shop. It starts in `src/app.mjs`.\n\n## Project structure\n\n- `src/api` holds the routes\n- [the pool](../src/db/pool.mjs)\n\n```\nsrc/ui/   the pages\n```\n\nand/or nothing else.\n\n## Storage\n\nSee `bin/cli.mjs`.\n";
  const plan = planAdopt({ text: doc, files });
  assert.deepEqual(plan.sections, [{ id: "modules", anchors: ["src/api/", "src/db/pool.mjs", "src/ui/", "bin/cli.mjs"] }]);
  assert.ok(plan.newText.indexOf("<!-- map:section id=modules") > plan.newText.indexOf("## Overview"), "the marker is on the structure heading");
  const only = planAdopt({ text: "# Shop\n\n## Overview\n\nIt starts in `src/app.mjs`, routes in `src/api/orders.mjs`.\n", files });
  assert.deepEqual(only.sections, [{ id: "modules", anchors: ["src/app.mjs", "src/api/orders.mjs"] }], "with no better heading the broad one is taken");
});

test("more paths than a marker holds are folded into the folders they share: none is left out", () => {
  const paths = [...Array.from({ length: 6 }, (_, i) => `src/api/r${i}.mjs`), ...Array.from({ length: 6 }, (_, i) => `src/ui/p${i}.mjs`), "bin/cli.mjs"];
  const plan = planAdopt({ text: `# T\n\n## Modules\n\n${paths.map((p) => `- \`${p}\``).join("\n")}\n`, files: new Map(paths.map((p, i) => [p, blob(i + 1)])) });
  const { anchors } = plan.sections[0];
  assert.ok(anchors.length <= 8, anchors.join(" "));
  for (const p of paths) assert.ok(anchors.some((a) => a === p || (a.endsWith("/") && p.startsWith(a))), `${p}: ${anchors.join(" ")}`);
  assert.ok(!anchors.includes("src/"), "the deepest shared folder, not the whole tree");
});

test("packs map adopt --check on a real repo: the preview is the text it would write, and nothing is written", async () => {
  const r = repo();
  writeDoc(r.cwd, PLAIN);
  commitAll(r.cwd);
  const out = [];
  const code = await mapMain(["adopt", "--check"], { out: (l) => out.push(l), err: (l) => out.push(l), env: r.env, cwd: r.cwd });
  assert.equal(code, 0, out.join("\n"));
  const text = out.join("\n");
  assert.match(text, /docs\/architecture\.md can be the project map: 3 markers, no other text changed/);
  assert.match(text, /^<!-- map:section id=entry-points anchors=bin\/cli\.mjs -->$/m);
  assert.equal(fs.readFileSync(path.join(r.cwd, "docs", "architecture.md"), "utf8"), PLAIN);
  assert.ok(trackedFiles(r.cwd, { remainingMs: 5000 }).has("docs/architecture.md"));
  // an already-adopted doc says so
  writeDoc(r.cwd, MAP_TEXT);
  const again = [];
  assert.equal(await mapMain(["adopt", "--check"], { out: (l) => again.push(l), err: (l) => again.push(l), env: r.env, cwd: r.cwd }), 0);
  assert.match(again.join("\n"), /already has section markers/);
});

test("no architecture doc: adopt points at init", async () => {
  const r = repo();
  const err = [];
  assert.equal(await mapMain(["adopt", "--check"], { out: () => {}, err: (l) => err.push(l), env: r.env, cwd: r.cwd }), 1);
  assert.match(err.join("\n"), /no docs\/architecture\.md or ARCHITECTURE\.md here/);
});
