// Verify's Stop step: the first row of hooks/stop-steps.mjs STEPS. A model that edits code, runs
// `npm test` and says "done" never reads the verify-change skill (the 3.4.0 evals: 0 of 6 runs),
// so this check runs where the model can't skip it, at the end of the turn.
//
// It acts only when ALL of these hold; it checks them cheapest first and returns null at the first
// that fails:
//   1. this Stop isn't inside a block already (`stop_hook_active`) and isn't a subagent's;
//   2. the reply isn't a pure question to the user (every sentence asks; "All done. Want a PR?" is not): the turn isn't over;
//   3. stopcheck isn't off, and the session's work mode isn't read-only or plan-only;
//   4. code files changed since the last verify evidence: the tree fingerprint of the folder
//      (verify/fingerprint.mjs) against the tree the last verify run recorded, or, with no
//      run, against the commit the session started at. The transcript only decides the shortcut: a session
//      whose tool calls were all reads (Read, Grep, Glob, web) changed nothing, so no git runs; ANY other
//      tool call (Bash, an MCP tool, a subagent), a transcript that can't be read or one cut at the front means
//      code may have changed in a way the edit tools don't show, and the tree decides;
//   5. it hasn't fired for this tree already (state in the verify folder): once, not every turn.
// The reply's wording is no gate (a hedge, a different word or a quiet "here is the diff" can't dodge the check):
// code changed and no verify evidence is the whole condition. Docs-only changes, no-change turns and questions
// stay quiet. claimsDone() is kept as the wording detector for the skills and the docs' examples.
// Only 4 needs git (the settings and mode files and the transcript before it). The whole step has
// one deadline (DEADLINE_MS) that every git call takes the rest of: a repository too big to fingerprint in time
// is skipped, and remembered in the state file so the session's later Stops skip straight away.
//
// Default action: block ONCE with a short reason, so the model runs verify and reports its result.
// `verify config stopcheck=warn` only tells the user (systemMessage); `stopcheck=off` is silent.
// Fails open: any error means "nothing to say".

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { VERIFY_STOP_REASON } from "../hooks/generated-prompts.mjs";
import { STATE_FORMAT, getRunState, readableState, verifyDir, writePrivate } from "./state.mjs";
import { stopcheckSetting } from "./settings.mjs";

export const STOP_STEP = "verify-stop";
export { VERIFY_STOP_REASON as STOP_REASON };

// ---------------------------------------------------------------- the claim

const NEG_BEFORE = /\b(?:not|never|isn'?t|aren'?t|wasn'?t|weren'?t|doesn'?t|didn'?t|can'?t|cannot|hasn'?t|haven'?t|yet to|until|unless|if|when|once|before|whether|to be|nahi|nhi|abhi tak|jab|agar|jaise hi)\s+(?:[\w']+\s+){0,2}$/i;
const NEG_AFTER = /^\s*(?:nahi|nhi|yet\b|abhi\b)/i;
// A sentence with one of these is a hedge, a plan or a report of something failing, never a done-claim.
const HEDGE = /\b(?:but|still|fail\w*|next|plan|should|might|once|if)\b/i;
const SUBJECT = "(?:i|we)(?:'ve|'m|'re|'ll)?\\s+(?:(?:have|am|are|now|just|also|successfully|all)\\s+)*";
const CLAIMS = [
  // done: "done reading the file" is no claim
  /\bdone\b(?!\s+(?:\w+ing\b|with\s+(?:reading|looking|checking)))/i,
  /\b(?:fixed|resolved)\b/i,
  // completed, finished, implemented: only as "I/we ...", never "the module is finished loading"
  new RegExp(`\\b${SUBJECT}(?:completed|finished|implemented)\\b(?!\\s+\\w+ing\\b)`, "i"),
  /\b(?:it|this|that|everything|the (?:fix|change|feature|code|build|app))\s+(?:now\s+)?(?:works?(?!\s+(?:by|with|as|on|for|like|in|when|if|around))|is working|runs)\b/i,
  // a runner, suite or build said to pass or be green, directly (a bare "checks" is no claim)
  /\b(?:tests?|specs?|suite|build|lint|ci|typecheck|checks?)\s+(?:(?:are|is|all|now|have|has)\s+){0,2}(?:pass(?:es|ed|ing)?|green)\b/i,
  /\b(?:all (?:tests? )?(?:pass(?:es|ed|ing)?|green)|all green|ready (?:to|for) (?:merge|ship|review|use|commit)|good to go|all set)\b/i,
  // Hinglish
  /\b(?:ho\s*(?:gaya|gya|gayi|gaye|gai)|ban\s*gaya|kar\s+diya|fix\s+(?:ho|kar)|(?:theek|thik)\s+ho|chal\s+(?:raha|rha|gaya)|pass\s+ho|complete\s+ho|kaam\s+ho|sab\s+(?:theek|thik|pass))\b/i,
];

/** Does this message claim the work is finished? Pure string work. Only its last two sentences count; questions, hedges, conditions, negations and code quotes don't. */
export function claimsDone(text) {
  if (typeof text !== "string" || text.length < 4) return false;
  const body = text.slice(-2500).replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/`[^`\n]*`/g, " ");
  const sentences = body.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean).slice(-2);
  for (const s of sentences) {
    if (s.endsWith("?") || HEDGE.test(s)) continue;
    for (const re of CLAIMS) {
      const m = re.exec(s);
      if (!m) continue;
      if (NEG_BEFORE.test(s.slice(Math.max(0, m.index - 24), m.index))) continue;
      if (NEG_AFTER.test(s.slice(m.index + m[0].length, m.index + m[0].length + 12))) continue;
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- code changed

// css and html are style and markup, not code to run (a page's inline script is the one case this misses; html files
// tell the check nothing without a reliable way to tell a page from a coverage report); generated output at the repo root
// (dist/, build/, ...) and minified or bundled files aren't the author's. The build and infra languages count.
const CODE = /\.(?:[cm]?[jt]sx?|py|pyi|go|rs|java|kt|kts|swift|rb|php|cs|c|cc|cpp|h|hpp|m|mm|scala|dart|lua|ex|exs|clj|sh|bash|zsh|ps1|bat|cmd|pl|pm|groovy|gradle|tf|sql|vue|svelte)$/i;
// Anchored at the repo root: src/build/ and lib/out/ are the author's folders. node_modules and __pycache__ are nobody's anywhere.
const GENERATED_ROOT = /^(?:dist|build|out|coverage|\.next|\.nuxt|target|vendor)[\\/]/i;
const GENERATED_ANY = /(?:^|[\\/])(?:node_modules|__pycache__)[\\/]|\.min\.[cm]?js$|\.bundle\.js$|\.d\.ts$/i;

/** A code file the author wrote: a code extension, outside generated folders. `cwd` makes an absolute path folder-relative (a path outside the folder is none of the repository's). */
export function isCodePath(p, cwd = null) {
  let f = String(p);
  if (cwd && path.isAbsolute(f)) {
    f = path.relative(cwd, f);
    if (f.startsWith("..") || path.isAbsolute(f)) return false;
  }
  return CODE.test(f) && !GENERATED_ROOT.test(f) && !GENERATED_ANY.test(f);
}

const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
// Tools that read or ask and change nothing. Anything else (Bash, an MCP tool, a subagent, a tool this list has
// never heard of) may change code the edit tools don't show.
const READ_ONLY_TOOLS = new Set(["Read", "Grep", "Glob", "LS", "NotebookRead", "WebFetch", "WebSearch", "TodoWrite", "AskUserQuestion", "ExitPlanMode", "ToolSearch", "BashOutput"]);
const TAIL_BYTES = 4 * 1024 * 1024;

/**
 * What this session's transcript (Claude Code's JSONL) shows of code changes:
 * { files: Set of the code files an edit tool touched, opaque: true when a tool call other than a known read-only
 * one exists or the file was cut at the front }; null when the transcript can't be read or isn't that shape (the
 * check then goes by the tree alone).
 */
// One Stop reads the transcript twice (the dispatcher's early gate, then the step): the second read of an unchanged file is the first's.
let lastEdits = null; // { key, value }
export function sessionEdits(file, cwd = null) {
  if (typeof file !== "string" || !file) return null;
  let key = null;
  try {
    const st = fs.statSync(file);
    key = `${file}\0${cwd ?? ""}\0${st.size}\0${st.mtimeMs}\0${st.ino}`;
  } catch {
    return null;
  }
  if (lastEdits?.key === key) return lastEdits.value;
  const value = readSessionEdits(file, cwd);
  lastEdits = { key, value };
  return value;
}

function readSessionEdits(file, cwd) {
  let text;
  let cut = false;
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return null;
    const n = Math.min(st.size, TAIL_BYTES);
    cut = st.size > TAIL_BYTES;
    const buf = Buffer.alloc(n);
    const fd = fs.openSync(file, "r");
    try {
      fs.readSync(fd, buf, 0, n, st.size - n);
    } finally {
      fs.closeSync(fd);
    }
    text = buf.toString("utf8");
  } catch {
    return null;
  }
  const files = new Set();
  let shaped = false;
  let opaque = cut;
  for (const line of text.split("\n")) {
    if (!line.includes('"assistant"')) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue; // a cut first line, or noise
    }
    const content = o?.message?.content;
    if (typeof content === "string") {
      shaped = true; // a reply with no tool call
      continue;
    }
    if (!Array.isArray(content)) continue;
    shaped = true;
    for (const b of content) {
      if (b?.type !== "tool_use" && b?.type !== "server_tool_use") continue;
      if (EDIT_TOOLS.has(b.name)) {
        const f = b.input?.file_path ?? b.input?.notebook_path;
        if (typeof f === "string" && isCodePath(f, cwd)) files.add(f);
      } else if (!READ_ONLY_TOOLS.has(b.name)) opaque = true;
    }
  }
  return shaped ? { files, opaque } : null;
}

/** The code files an edit tool touched in this session's transcript, as a Set; null when it can't be read or isn't that shape. */
export const editedCodeFiles = (file, cwd = null) => sessionEdits(file, cwd)?.files ?? null;

/** A pure question: every sentence of the reply asks the user something ("Should I run the tests?"). A question after a statement ("All done. Want a PR?") is no pure question. */
export function endsWithQuestion(text) {
  if (typeof text !== "string") return false;
  const body = text.slice(-2000).replace(/```[\s\S]*?(?:```|$)/g, " ").trim();
  const sentences = body.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
  return sentences.length > 0 && sentences.every((x) => /\?["')\]]*$/.test(x));
}

// ---------------------------------------------------------------- once per tree

const stateFile = (cwd, session, env) => path.join(verifyDir(cwd, { env }), "stopcheck", `${createHash("sha256").update(`${session}\0${path.resolve(cwd)}`).digest("hex").slice(0, 24)}.json`);

function readState(cwd, session, env) {
  try {
    return readableState(JSON.parse(fs.readFileSync(stateFile(cwd, session, env), "utf8"))) ?? {};
  } catch {
    return {};
  }
}

/** Merge into the session's record: `tree` (fired for it), `big` (the folder couldn't be fingerprinted in time). */
function remember(cwd, session, env, patch, now) {
  try {
    writePrivate(stateFile(cwd, session, env), JSON.stringify({ ...readState(cwd, session, env), ...patch, format: STATE_FORMAT, at: now }) + "\n");
  } catch {
    // best effort: without the record a later Stop can fire once more
  }
}

const readJson = (f) => {
  try {
    return readableState(JSON.parse(fs.readFileSync(f, "utf8")));
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------- the step

export const WARN_LINE = "verify: you changed code and the last reply says done, but no verify run covers the current tree. Run the verify-change skill (or verify_run) before relying on it.";
export const BLOCK_LINE = "verify: code changed with no verify evidence; asked the agent to run it before saying done.";

/**
 * The Stop step → { decision: "block", reason, systemMessage } | { systemMessage } | null.
 */
export const DEADLINE_MS = 2500;
const MIN_LEFT_MS = 150;
const BIG_MS = 10 * 60 * 1000;

/**
 * verify-stop's checks before any git, cheapest first: null when this Stop never fingerprints the folder, else what the step needs
 * ({ sid, mode, state, edited }). The Stop hook's early fingerprint start (hooks/dispatch.mjs) calls it too, so the two cannot drift:
 * a Stop that skips here runs no git (no read-tree, no add -A writing loose objects).
 * `deadline`/`sharedBinds`/`t0` are stopStep's; the early start passes its own deadline with sharedBinds true.
 */
export async function shouldFingerprint(input, cwd, env = process.env, { now = Date.now(), deadline = Infinity, sharedBinds = false, t0 = Date.now() } = {}) {
  try {
    if (sharedBinds && deadline - t0 < MIN_LEFT_MS) return null; // too little left to fingerprint: skip cleanly
    if (input?.stop_hook_active === true) return null; // inside a block already: this turn's say was had
    if (input?.agent_id || input?.agent_type) return null;
    if (endsWithQuestion(input?.last_assistant_message)) return null; // a pure question: the turn isn't over
    const sid = input?.session_id;
    if (!sid || !cwd) return null;
    const mode = stopcheckSetting({ env });
    if (mode === "off") return null;
    const { readMode } = await import("../work-mode-core.mjs");
    const wm = readMode(sid, { root: (await import("../ad-root.mjs")).adRoot({ env }) });
    if (wm.corrupt || wm.modes.includes("read-only") || wm.modes.includes("plan-only")) return null;
    const state = readState(cwd, sid, env);
    // This folder was too big to fingerprint in time: skip straight away, but only for 10 minutes (a repository that was
    // slow once, a cold disk or a busy machine, is checked again).
    if (state.big && now - (state.bigAt ?? 0) < BIG_MS) return null;
    const seen = sessionEdits(input?.transcript_path, cwd);
    // Only a session of reads alone is skipped: any Bash, MCP or unknown tool call, or no readable transcript, goes to the tree.
    if (seen && !seen.opaque && seen.files.size === 0) return null;
    return { sid, mode, state, edited: seen?.files ?? null };
  } catch {
    return null;
  }
}

export async function stopStep({ input, cwd, env = process.env, now = Date.now(), deadline: shared = Infinity, treeOf: memoTreeOf = null }) {
  const t0 = Date.now(); // the real clock: `now` is the record's time and a test can fix it
  // Its own 2.5 s, or what is left of the Stop's shared deadline (hooks/stop-steps.mjs), whichever ends first.
  const own = t0 + DEADLINE_MS;
  const deadline = Math.min(own, shared);
  // When the shared deadline is what binds, "out of time" says nothing about the folder: a cut-short run is never remembered as too big.
  const sharedBinds = shared < own;
  try {
    const gate = await shouldFingerprint(input, cwd, env, { now, deadline, sharedBinds, t0 });
    if (!gate) return null;
    const { sid, mode, state, edited } = gate;
    const { treeOf, changedPaths } = await import("./fingerprint.mjs");
    const tree = await (memoTreeOf ?? treeOf)(cwd, { env, deadline });
    if (!tree) {
      // not a git folder, or git failed (no claim to check); out of time means too big: remember it
      if (!sharedBinds && deadline - Date.now() < MIN_LEFT_MS) remember(cwd, sid, env, { big: true, bigAt: now }, now);
      return null;
    }
    if (state.tree === tree) return null; // fired for this tree already
    // Fresh evidence: a verify run (this session's, or the folder's last) whose tree is the tree now.
    const runs = [getRunState(cwd, sid, { env, now }), readJson(path.join(verifyDir(cwd, { env }), "last-run.json"))].filter((r) => r && typeof r.tree === "string");
    if (runs.some((r) => r.tree === tree)) return null;
    // What changed since the last evidence, or since the commit the session started at.
    const latest = runs.sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0];
    let base = latest?.tree;
    let started = typeof latest?.at === "number" ? latest.at : null;
    if (!base) {
      // The tree the session started on (the user's own earlier uncommitted edits are not this session's), else its commit.
      const { readSession } = await import("../wrapup/state.mjs");
      const sess = readSession(cwd, sid);
      started = typeof sess?.started === "number" ? sess.started : null;
      const head = sess?.head;
      base = /^[0-9a-f]{40,64}$/.test(sess?.tree0 ?? "") ? sess.tree0 : /^[0-9a-f]{40,64}$/.test(head ?? "") ? head : "HEAD";
    }
    const tooBig = () => {
      if (!sharedBinds) remember(cwd, sid, env, { big: true, bigAt: now }, now);
      return null;
    };
    if (deadline - Date.now() < MIN_LEFT_MS) return tooBig();
    const paths = changedPaths(cwd, base, tree, { env, deadline });
    if (!paths && deadline - Date.now() < MIN_LEFT_MS) return tooBig();
    // git's paths are the repository's own (relative); the transcript's were checked against the folder already
    let changed = paths ? paths.filter((f) => isCodePath(f)) : edited ? [...edited] : [];
    // A package.json counts when its scripts changed (a dependency bump is not code).
    if (!changed.length && paths) {
      const { scriptsChanged } = await import("./fingerprint.mjs");
      if (paths.some((f) => /(?:^|\/)package\.json$/.test(f) && scriptsChanged(cwd, base, tree, f, { env }))) changed = ["package.json"];
    }
    // Code files git ignores (a new file under an ignored folder, one in .git/info/exclude) are in no tree: look for them by time.
    if (!changed.length && started != null && deadline - Date.now() >= MIN_LEFT_MS) {
      const { ignoredCodeSince } = await import("./ignored-code.mjs");
      changed = ignoredCodeSince(cwd, started, { env, deadline, isCode: (f) => isCodePath(f) });
    }
    if (!changed.length) return null;
    remember(cwd, sid, env, { tree }, now);
    return mode === "warn" ? { systemMessage: WARN_LINE } : { decision: "block", reason: VERIFY_STOP_REASON, systemMessage: BLOCK_LINE };
  } catch {
    return null;
  }
}
