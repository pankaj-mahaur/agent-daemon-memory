// P0.2: who may seal with the user's signer. The pack purposes (pack-settings, plan-approve, map-accepted, handoff-reviewed) are the
// user's. Only a user-only module signs them; the agent-side code (the MCP server, the record store, the pack tools, any hook step)
// can neither import sealRecord/ensureSealKey from user-seal.mjs nor reach the user-only pack modules. An import-graph check over src/.
// A later part that adds a user-only sealer (the typed approve handler, `map accept`) adds its module to USER_ONLY_PACK_MODULES here,
// in review: that is the point of this list.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../src", import.meta.url));
const rel = (f) => path.relative(SRC, f).split(path.sep).join("/");

/** The user-only modules allowed to seal with a pack purpose (and to name those purposes as a signer). */
const USER_ONLY_PACK_MODULES = ["packs/settings-write.mjs", "packs/plan/approve-hook.mjs", "packs/handoff/review.mjs"];
/**
 * Modules that seal with the user's signer but only on proof of the user's own terminal: each checks a review token (an object only
 * memory/review-service.mjs issues, and only there) before it signs. They are reachable from agent-side code (wrap-up's apply passes its token
 * to the map's afterApply), because reaching one gives no power: no token, no seal. The test below holds each to the check.
 */
const TOKEN_GATED_PACK_MODULES = ["packs/map/seal.mjs"];
/** Modules that read a pack seal (verifySealed) and may therefore name the purpose. */
const PURPOSE_READERS = ["packs/settings.mjs", "security/user-seal.mjs", "packs/plan/approval.mjs", "packs/handoff/review-check.mjs", "packs/map/trust.mjs"];
/** The prompt hook's own handler is the one agent-unreachable path that may be loaded by hooks/. */
const HOOK_MAY_REACH = ["packs/plan/approve-hook.mjs"];

const walk = (d, out = []) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) walk(path.join(d, e.name), out);
    else if (e.name.endsWith(".mjs")) out.push(path.join(d, e.name));
  }
  return out;
};
const stripComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");

/** → { static: [{spec, names}], dynamic: [spec] } for the relative imports of one source text. */
export function importsOf(text) {
  const code = stripComments(text);
  const out = { static: [], dynamic: [] };
  for (const m of code.matchAll(/\bimport\s*(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}\s*|\*\s+as\s+[\w$]+\s*)?from\s*["']([^"']+)["']/g)) {
    const names = (m[2] ?? "").split(",").map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean);
    out.static.push({ spec: m[3], names });
  }
  for (const m of code.matchAll(/\bexport\s*(?:\{([^}]*)\}|\*)\s*from\s*["']([^"']+)["']/g)) out.static.push({ spec: m[2], names: (m[1] ?? "").split(",").map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean) });
  for (const m of code.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) out.dynamic.push(m[1]);
  return out;
}

/**
 * Edges the reach check does not follow, each reviewed here. A wrap-up kind row loads its apply body on demand, and that body runs only
 * behind the review token (wrapup/apply.mjs `must`) and refuses the agent's shell: the registry that holds the row is read by hooks and the
 * MCP server, but nothing there ever calls `apply`. The edge is named, so a second one is a visible change to this file.
 */
const APPLY_EDGES = ["packs/handoff/kind.mjs -> packs/handoff/review.mjs"];

const FILES = walk(SRC);
const GRAPH = new Map(
  FILES.map((f) => {
    const im = importsOf(fs.readFileSync(f, "utf8"));
    const deps = [...im.static.map((s) => s.spec), ...im.dynamic].filter((s) => s.startsWith(".")).map((s) => path.resolve(path.dirname(f), s)).filter((p) => fs.existsSync(p));
    return [rel(f), { deps: deps.map(rel).filter((d) => !APPLY_EDGES.includes(`${rel(f)} -> ${d}`)), im }];
  })
);
const reach = (from, { skipOut = [] } = {}) => {
  const seen = new Set();
  const stack = [from];
  while (stack.length) {
    const cur = stack.pop();
    if (skipOut.includes(cur) && cur !== from) continue;
    for (const d of GRAPH.get(cur)?.deps ?? []) if (!seen.has(d)) (seen.add(d), stack.push(d));
  }
  return seen;
};
/**
 * hooks/step-table.mjs lists the dispatcher's rows as lazy imports and routes.mjs reads it (for OWN_ONLY_STEPS), so anything that
 * imports routes.mjs (doctor, `packs status`) lexically "reaches" every hook body, including the prompt hook that loads the approve
 * handler. That is the dispatcher's own loading, not a way to call the handler: a module counts as reaching a user-only module
 * here when it does so without going through the step table's rows.
 */
const TABLE = ["hooks/step-table.mjs"];

const isAgentSide = (r) =>
  r.startsWith("mcp/") ||
  r.startsWith("hooks/") ||
  r === "verify/stop.mjs" ||
  r === "wrapup/hooks.mjs" ||
  (r.startsWith("packs/") && !USER_ONLY_PACK_MODULES.includes(r) && !TOKEN_GATED_PACK_MODULES.includes(r) && r !== "packs/cli.mjs" && !r.startsWith("packs/cli/"));

test("the scanner sees what it should (not vacuous)", () => {
  const im = importsOf(`import { a, sealRecord as s } from "../security/user-seal.mjs";\nconst m = await import("./x.mjs");\nexport { q } from "./y.mjs";\n// import { sealRecord } from "nope"`);
  assert.deepEqual(im.static[0], { spec: "../security/user-seal.mjs", names: ["a", "sealRecord"] });
  assert.deepEqual(im.dynamic, ["./x.mjs"]);
  assert.equal(im.static.some((s) => s.spec === "nope"), false, "comments are skipped");
  assert.ok(FILES.length > 200);
  assert.ok(GRAPH.get("packs/settings-write.mjs").deps.includes("security/user-seal.mjs"), "the one user-only sealer does import the signer");
  assert.ok(reach("packs/settings-write.mjs").has("security/user-only.mjs"));
  assert.ok([...GRAPH.keys()].filter(isAgentSide).length > 30);
});

test("agent-side code never imports sealRecord or ensureSealKey from user-seal", () => {
  const bad = [];
  for (const [r, { im }] of GRAPH) {
    if (!isAgentSide(r)) continue;
    for (const s of im.static) if (/security\/user-seal\.mjs$/.test(s.spec) && s.names.some((n) => n === "sealRecord" || n === "ensureSealKey")) bad.push(`${r}: ${s.names.join(",")}`);
    for (const d of im.dynamic) if (/security\/user-seal\.mjs$/.test(d)) bad.push(`${r}: dynamic import of user-seal`);
  }
  assert.deepEqual(bad, []);
});

test("nothing agent-side reaches a user-only pack module", () => {
  const bad = [];
  for (const [r] of GRAPH) {
    if (!isAgentSide(r)) continue;
    const reached = reach(r, { skipOut: TABLE });
    for (const u of USER_ONLY_PACK_MODULES) if (reached.has(u) && !(r.startsWith("hooks/") && HOOK_MAY_REACH.includes(u))) bad.push(`${r} -> ${u}`);
  }
  assert.deepEqual(bad, []);
});

test("the typed approve handler is loaded by one named hook file, and no agent-side file imports that file", () => {
  const importers = [...GRAPH].filter(([, { deps }]) => deps.includes("packs/plan/approve-hook.mjs")).map(([r]) => r);
  assert.deepEqual(importers, ["hooks/core/pack-typed.mjs"]);
  const loaders = [...GRAPH].filter(([, { deps }]) => deps.includes("hooks/core/pack-typed.mjs")).map(([r]) => r);
  assert.deepEqual(loaders, ["hooks/core/prompt-submit.mjs"]);
  // and neither the MCP server nor a pack's own code reaches the handler, even through the dispatcher
  for (const [r] of GRAPH) if (r.startsWith("mcp/") || (r.startsWith("packs/") && r !== "packs/plan/approve-hook.mjs")) assert.equal(reach(r, { skipOut: TABLE }).has("packs/plan/approve-hook.mjs"), false, r);
});

test("only a user-only module (or a reader of the seal) names a pack purpose of the user's signer", () => {
  const names = /SEAL_PURPOSE\s*\.\s*(?:packSettings|packSettingsEpoch|planApprove|mapAccepted|handoffReviewed)\b|["'`](?:pack-settings|pack-settings-epoch|plan-approve|map-accepted|handoff-reviewed)["'`]/;
  const bad = [];
  for (const f of FILES) {
    const r = rel(f);
    if (USER_ONLY_PACK_MODULES.includes(r) || TOKEN_GATED_PACK_MODULES.includes(r) || PURPOSE_READERS.includes(r)) continue;
    if (names.test(stripComments(fs.readFileSync(f, "utf8")))) bad.push(r);
  }
  assert.deepEqual(bad, []);
});

test("the agent signer is not a user-only module and is reachable from agent-side code (it is meant to be)", () => {
  assert.ok(!USER_ONLY_PACK_MODULES.includes("security/agent-seal.mjs"));
  assert.ok(reach("packs/store.mjs").has("security/agent-seal.mjs"));
  // and the store never reaches the user's signer at all
  assert.equal(reach("packs/store.mjs").has("security/user-seal.mjs"), false);
  assert.equal(reach("security/agent-seal.mjs").has("security/user-seal.mjs"), false);
});

test("a token-gated sealer checks the review token before it signs, and takes no other way in", () => {
  for (const r of TOKEN_GATED_PACK_MODULES) {
    const code = stripComments(fs.readFileSync(path.join(SRC, r), "utf8"));
    const check = code.indexOf("isReviewToken(");
    const seal = code.indexOf("sealRecord(");
    assert.ok(check > 0 && seal > check, `${r}: isReviewToken( comes before sealRecord(`);
    assert.match(code, /import\s*\{[^}]*\bisReviewToken\b[^}]*\}\s*from\s*["'][^"']*memory\/review-service\.mjs["']/, `${r}: the token is the review service's own`);
    // not a way around the check: no other module in src/ imports sealRecord with a map purpose, and this module takes no env or file path of a key
    assert.ok(!/AD_TOOL_SHELL|process\.env/.test(code), `${r}: no environment switch stands in for the token`);
  }
});

test("wrap-up's apply gives a post-apply step a named seal operation, not the review token", () => {
  const code = stripComments(fs.readFileSync(path.join(SRC, "wrapup/apply.mjs"), "utf8"));
  assert.match(code, /const sealMapAccepted = async \(args\) =>/);
  assert.doesNotMatch(code, /useToken/);
  assert.doesNotMatch(code, /aug\(\{[^}]*\btoken\b/, "no row is given the token");
});
