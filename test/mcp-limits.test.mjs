// Limits the tools' schemas declare are held in one place, before a handler runs (protocol.mjs checkArguments), and the
// searches they feed are bounded (item 4 of the memory/wrap-up security audit).

import { test } from "node:test";
import assert from "node:assert/strict";
import { createSession, handle, checkArguments, MAX_ARGS_BYTES } from "../src/mcp/protocol.mjs";
import { TOOLS, RECORD_TOOLS, WRAPUP_TOOLS, MAX_QUERY, MAX_QUERY_TOKENS } from "../src/mcp/tools.mjs";
import { sanitizeFtsQuery, MAX_FEEDBACK_PER_ID } from "../src/memory/episodic.mjs";

const ALL = [...TOOLS, ...RECORD_TOOLS, ...WRAPUP_TOOLS];
const seen = [];
const ctx = { serverInfo: { name: "t", version: "1" }, instructions: "", listTools: () => ALL, callTool: async (name, args) => (seen.push([name, args]), "ran") };
const call = async (name, args) => {
  const s = createSession();
  const r = await handle(s, { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} } } }, ctx);
  return r.result.content[0].text + (r.result.isError ? " [error]" : "");
};

test("the FTS query is capped at 500 characters and 32 distinct words", () => {
  const long = sanitizeFtsQuery("widgets ".repeat(25000));
  assert.equal(long, '"widgets" OR "widg"', "the first 500 characters, each distinct word once (the cut may leave a stub)");
  const many = sanitizeFtsQuery(Array.from({ length: 5000 }, (_, i) => `word${i}`).join(" "));
  assert.ok(many.split(" OR ").length <= MAX_QUERY_TOKENS);
  assert.ok(sanitizeFtsQuery("w".repeat(3_000_000)).length <= 70, "a 3 MB word is one capped word");
  assert.equal(sanitizeFtsQuery("a b c"), null);
  // only the first 500 characters count
  assert.equal(sanitizeFtsQuery(`${"x".repeat(498)} tail`)?.includes("tail"), false);
  assert.equal(sanitizeFtsQuery('Widgets widgets WIDGETS "gadgets"'), '"Widgets" OR "gadgets"');
});

test("every declared limit is enforced before the handler runs", async () => {
  seen.length = 0;
  const bad = [
    ["memory_search", { query: "w".repeat(MAX_QUERY + 1) }, /too long/],
    ["memory_search", { query: "" }, /too short/],
    ["memory_search", { query: "ok", limit: 1e9 }, /at most/],
    ["memory_search", { query: "ok", limit: 0 }, /at least/],
    ["memory_search", { query: "ok", limit: "three" }, /integer/],
    ["memory_get", { ids: ["1"] }, /integer/],
    ["memory_timeline", { id: "1" }, /integer/],
    ["memory_feedback", { id: "1", verdict: "useful" }, /integer/],
    ["memory_search", { query: "ok", scope: "everything" }, /one of/],
    ["memory_search", {}, /required/],
    ["memory_recent", { limit: 1e9 }, /at most/],
    ["memory_timeline", { id: 1, limit: 1e9 }, /at most/],
    ["memory_get", { ids: Array.from({ length: 100000 }, (_, i) => i + 1) }, /too large/],
    ["memory_get", { ids: Array.from({ length: 21 }, (_, i) => i + 1) }, /too many items/],
    ["memory_get", { ids: ["1 OR 1=1"] }, /integer/],
    ["memory_get", { ids: [1e18] }, /at most/],
    ["memory_files", { path: "a".repeat(1_000_000) }, /too large|too long/],
    ["memory_files", { path: "a".repeat(513) }, /too long/],
    ["memory_feedback", { id: 1e18, verdict: "wrong" }, /at most/],
    ["memory_feedback", { id: 1, verdict: "nonsense" }, /one of/],
    ["memory_record_learning", { text: "x".repeat(5_000_000), kind: "gotcha" }, /too large|too long/],
    ["memory_record_learning", { text: "files list test text here", kind: "gotcha", files: Array.from({ length: 10000 }, (_, i) => `f${i}`) }, /too large/],
    ["memory_record_learning", { text: "files list test text here", kind: "gotcha", files: Array.from({ length: 13 }, (_, i) => `f${i}`) }, /too many/],
    ["memory_record_correction", { wrong: "ab", right: "a rule the user gave" }, /too short/],
    ["wrapup_submit", { proposals: Array.from({ length: 13 }, () => ({})) }, /too many/],
    ["wrapup_submit", { proposals: "nope" }, /array/]
  ];
  for (const [name, args, re] of bad) {
    const out = await call(name, args);
    assert.match(out, /\[error\]/, `${name} ${JSON.stringify(args).slice(0, 60)}`);
    assert.match(out, re, `${name}: ${out}`);
  }
  assert.deepEqual(seen, [], "no handler ran for any of them");
  assert.equal(await call("memory_search", { query: "ok", limit: 3, scope: "any" }), "ran");
  assert.equal(await call("memory_get", { ids: [1, 2, 3] }), "ran");
  assert.equal(await call("memory_search", { query: "ok", limit: "3" }), "ran", "limit took a numeric string before, and still does");
  assert.equal(await call("memory_search", { query: "ok", limit: null, scope: null }), "ran", "null on an optional property is absent");
  assert.deepEqual(seen.at(-1), ["memory_search", { query: "ok" }], "the handler saw no null");
  assert.equal(await call("memory_search", { query: "ok", extra: "dropped" }), "ran", "an unnamed property is dropped, not refused");
  assert.deepEqual(seen.at(-1), ["memory_search", { query: "ok" }], "and the handler never saw it");
  assert.match(await call("memory_search", { query: null }), /required/, "null on a required property is missing");
  assert.equal(seen.length, 5);
});

test("a call weighs at most 64 KiB as JSON, counted in bytes", async () => {
  assert.equal(MAX_ARGS_BYTES, 65536);
  assert.match(await call("wrapup_submit", { proposals: [{ text: "x".repeat(70_000) }] }), /too large/);
  // 30,000 characters of 3-byte text is 90,000 bytes but only 30,000 UTF-16 units
  assert.match(await call("wrapup_submit", { proposals: [{ text: "\u20ac".repeat(30_000) }] }), /too large/);
});

test("every string, array and number a tool declares has a bound (none is open-ended)", () => {
  const open = [];
  const walk = (schema, at) => {
    if (!schema || typeof schema !== "object") return;
    if (schema.type === "string" && !schema.enum && schema.maxLength === undefined) open.push(`${at}: string without maxLength`);
    if (schema.type === "integer" && (schema.maximum === undefined || schema.minimum === undefined)) open.push(`${at}: integer without minimum/maximum`);
    if (schema.type === "array" && schema.maxItems === undefined) open.push(`${at}: array without maxItems`);
    for (const [k, v] of Object.entries(schema.properties ?? {})) walk(v, `${at}.${k}`);
    if (schema.items) walk(schema.items, `${at}[]`);
  };
  for (const t of ALL) walk(t.inputSchema, t.name);
  assert.deepEqual(open, []);
});

test("checkArguments reads nested items", () => {
  assert.match(checkArguments({ type: "object", properties: { a: { type: "array", items: { type: "string", maxLength: 2 } } } }, { a: ["ok", "toolong"] }), /a\[1\] is too long/);
});

test("memory_feedback takes at most MAX_FEEDBACK_PER_ID verdicts per note and project", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ad-fb-"));
  const prev = { ...process.env };
  Object.assign(process.env, { HOME: dir, USERPROFILE: dir, AD_ROOT: path.join(dir, ".agent-daemon") });
  const ep = await import("../src/memory/episodic.mjs");
  try {
    const proj = path.join(dir, "proj");
    fs.mkdirSync(proj, { recursive: true });
    const slug = ep.projectSlug(proj);
    const id = await ep.insertLearning({ sessionId: null, projectSlug: slug, projectPath: proj, category: "gotcha", text: "feedback bound note about widgets", confidence: 0.7 });
    const h = await ep.db();
    h.run("UPDATE learnings SET status='active', accepted_by='review', accepted_at=?, status_at=? WHERE id=?", [new Date().toISOString(), new Date().toISOString(), id]);
    let changed = 0;
    for (let i = 0; i < MAX_FEEDBACK_PER_ID + 15; i++) if ((await ep.recordFeedback({ id, verdict: "wrong", projectKeys: [slug] })).changed) changed++;
    assert.equal(changed, MAX_FEEDBACK_PER_ID);
    assert.equal(h.get("SELECT COUNT(*) AS n FROM feedback WHERE learning_id = ?", [id]).n, MAX_FEEDBACK_PER_ID);
  } finally {
    ep.closeDb();
    for (const k of ["HOME", "USERPROFILE", "AD_ROOT"]) prev[k] === undefined ? delete process.env[k] : (process.env[k] = prev[k]);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("the line reader drops a line over the cap while it arrives, reports it once, and keeps the next line", async () => {
  const { createLineReader } = await import("../src/mcp/lines.mjs");
  const lines = [];
  let tooLong = 0;
  const r = createLineReader({ max: 100, onLine: (l) => lines.push(l), onTooLong: () => tooLong++ });
  r.write('{"a":1}\n{"b"');
  r.write(':2}\r\n');
  r.write("x".repeat(60));
  r.write("y".repeat(60)); // now over the cap: dropped, never held
  r.write("z".repeat(1_000_000));
  r.write("\n");
  r.write('{"c":3}\n\n  \n{"d":4}');
  r.end();
  assert.deepEqual(lines, ['{"a":1}', '{"b":2}', '{"c":3}', '{"d":4}']);
  assert.equal(tooLong, 1);
});

test("the real server drops a 3 MB line while it arrives and still answers the next request", async () => {
  const { driveServer } = await import("../testkit/mcp-client.mjs");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "ad-mcp-line-"));
  const proj = path.join(home, "p");
  fs.mkdirSync(path.join(proj, ".git"), { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const k of ["CLAUDE_PROJECT_DIR", "AD_MEMORY_PROJECT", "AD_ROOT", "AD_MEMORY_DB"]) delete env[k];
  try {
    const big = JSON.stringify({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "memory_search", arguments: { query: "w".repeat(3_000_000) } } });
    const r = await driveServer(env, [{ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } } }, big, { jsonrpc: "2.0", id: 2, method: "tools/list" }], 6000, { args: ["--project", proj] });
    assert.ok(r[2].result.tools.length > 0, "the request after the big line is answered");
    assert.equal(r[5], undefined, "the big line got no tool answer");
  } catch (e) {
    // the parse error for the dropped line has id null, so the helper waits on id 5 and times out: that IS the expected shape
    assert.match(String(e.message), /got ids 1,2/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  }
});
