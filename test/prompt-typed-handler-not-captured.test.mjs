// packs-2 P0.1a: a typed pack command is neither captured nor extracted. The typedHandlers phase (hooks/step-table.mjs
// TYPED_HANDLERS) is empty today, so the handler here is a dummy that exists in this test only. A claiming handler sets
// ctx.suppress, which prompt.submit's core row treats exactly as a typed /mode: no capturePrompt, an empty prompt for the extractor.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { TYPED_HANDLERS } from "../src/hooks/step-table.mjs";
import { buildTemplate, newRoot, runCase } from "../testkit/dispatch-golden.mjs";

const root = newRoot();
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const STATE = { plugin: false, ad: "none", launched: false, host: "claude" };
// The corpus's "up correction" prompt: captured as a correction unless a handler claims it.
const WORDS = "always use pnpm, never npm, in this repo";
const up = (prompt) => ({ name: "typed", event: "prompt.submit", payload: (h) => ({ session_id: "s-golden-1", cwd: `${h}/work/app`, transcript_path: `${h}/transcript.jsonl`, hook_event_name: "UserPromptSubmit", prompt }) });
const text = (files) => Object.values(files).map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join("\n");

let seen = [];
const dummy = {
  name: "dummy-pack",
  own: false,
  match: (prompt) => prompt.includes("never npm"),
  run: async (ctx) => {
    seen.push({ suppress: ctx.suppress, host: ctx.host, typed: ctx.source?.typed });
    return { systemMessage: "dummy-pack: handled", context: "dummy-pack context line" };
  },
};

async function withHandler(fn) {
  TYPED_HANDLERS.push(dummy);
  try {
    return await fn();
  } finally {
    TYPED_HANDLERS.splice(TYPED_HANDLERS.indexOf(dummy), 1);
  }
}

test("prompt-typed-handler-not-captured: the control: without a handler, the same words are captured as a correction", async () => {
  await buildTemplate(root);
  const r = await runCase(root, up(WORDS), STATE, { raw: true });
  assert.match(r.stdout, /Saved your correction/);
  assert.match(text(r.files), /never npm/, "the words are in the store");
});

test("prompt-typed-handler-not-captured: a claimed prompt is not captured, not extracted, and its answer joins the output", async () => {
  await buildTemplate(root);
  seen = [];
  const r = await withHandler(() => runCase(root, up(WORDS), STATE, { raw: true }));
  assert.deepEqual(seen, [{ suppress: false, host: "claude", typed: true }], "the handler ran once, after the claim; suppress is set once its run has succeeded");
  const out = JSON.parse(r.stdout);
  assert.match(out.systemMessage, /dummy-pack: handled/);
  assert.doesNotMatch(out.systemMessage, /Saved your correction/);
  assert.match(out.hookSpecificOutput.additionalContext, /dummy-pack context line/);
  // nothing of the words reached the store, the journal or the extractor's files (the guard rule's own text is in guards.json, not these words)
  const all = text(Object.fromEntries(Object.entries(r.files).filter(([k]) => !k.endsWith("guards.json"))));
  assert.doesNotMatch(all, /never npm/, "the prompt was neither captured nor extracted");
  assert.doesNotMatch(r.files[".agent-daemon/episodic.db"]?.learnings ?? "", /\w/, "no learning row");
});

test("prompt-typed-handler-not-captured: the wrap-up counters see it as they see a typed /mode", async () => {
  await buildTemplate(root);
  const mode = await runCase(root, up("/agent-daemon-memory:mode part-by-part"), STATE, { raw: true });
  const claimed = await withHandler(() => runCase(root, up(WORDS), STATE, { raw: true }));
  const session = (files) => Object.entries(files).find(([k]) => k.endsWith("sessions/s-golden-1.json"))?.[1] ?? "";
  const count = (files, key) => Number(new RegExp(`"${key}":\\s*(\\d+)`).exec(session(files))?.[1] ?? 0);
  for (const k of ["prompts", "typed"]) assert.equal(count(claimed.files, k), count(mode.files, k), `${k}: counted as the /mode is`);
  assert.equal(count(mode.files, "prompts"), 1);
  assert.equal(count(claimed.files, "corrections"), count(mode.files, "corrections"), "counted as the /mode is: the wrap-up counters read the prompt itself");
});

test("prompt-typed-handler-not-captured: a prompt no handler claims goes the old way, and a throwing matcher claims nothing", async () => {
  await buildTemplate(root);
  const angry = { name: "angry", own: false, match: () => { throw new Error("x"); }, run: async () => ({ systemMessage: "never" }) };
  TYPED_HANDLERS.push(angry, dummy);
  try {
    const r = await runCase(root, up("always use pnpm in this repo, not npm"), STATE, { raw: true });
    assert.match(r.stdout, /Saved your correction/);
    assert.doesNotMatch(r.stdout, /dummy-pack/);
  } finally {
    TYPED_HANDLERS.length = 0;
  }
});

test("prompt-typed-handler-not-captured: the first handler that claims wins; later ones do not run", async () => {
  await buildTemplate(root);
  const order = [];
  const mk = (name, claims) => ({ name, own: false, match: () => (order.push(`match ${name}`), claims), run: async () => (order.push(`run ${name}`), { systemMessage: name }) });
  TYPED_HANDLERS.push(mk("first", false), mk("second", true), mk("third", true));
  try {
    const r = await runCase(root, up("/anything"), STATE, { raw: true });
    assert.deepEqual(order, ["match first", "match second", "run second"]);
    assert.match(JSON.parse(r.stdout).systemMessage, /^second/);
  } finally {
    TYPED_HANDLERS.length = 0;
  }
});

test("prompt-typed-handler-not-captured: a handler whose run fails holds nothing back: the prompt goes the old way", async () => {
  await buildTemplate(root);
  const broken = { name: "broken", own: false, match: (p) => p.includes("never npm"), run: async () => { throw new Error("x"); } };
  TYPED_HANDLERS.push(broken);
  try {
    const r = await runCase(root, up(WORDS), STATE, { raw: true });
    assert.match(r.stdout, /Saved your correction/, "not suppressed: the words are captured as they would be");
  } finally {
    TYPED_HANDLERS.length = 0;
  }
});

test("prompt-typed-handler-not-captured: a handler's {block} is user-only output: the prompt is blocked with the text as the reason, nothing is captured, nothing reaches the model", async () => {
  await buildTemplate(root);
  const blocker = { name: "blocker", own: false, match: (p) => p.includes("never npm"), run: async () => ({ block: "for you alone" }) };
  TYPED_HANDLERS.push(blocker);
  try {
    const r = await runCase(root, up(WORDS), STATE, { raw: true });
    assert.deepEqual(JSON.parse(r.stdout), { decision: "block", reason: "for you alone" });
    assert.doesNotMatch(r.stdout, /Saved your correction/);
    const all = Object.values(r.files).map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join("\n");
    assert.doesNotMatch(all, /never npm/, "the prompt was neither captured nor extracted");
    // a prompt the handler does not claim goes the old way, untouched
    const other = await runCase(root, up("always use pnpm in this repo, not npm"), STATE, { raw: true });
    assert.match(other.stdout, /Saved your correction/);
    assert.doesNotMatch(other.stdout, /decision/);
  } finally {
    TYPED_HANDLERS.length = 0;
  }
});
