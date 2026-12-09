// Verify's Stop step: the first row of hooks/stop-steps.mjs STEPS. A model that edits code, runs
// `npm test` and says "done" never reads the verify-change skill (the 3.4.0 evals: 0 of 6 runs),
// so this check runs where the model can't skip it, at the end of the turn.
//
// It acts only when ALL of these hold; it checks them cheapest first and returns null at the first
// that fails:
//   1. this Stop isn't inside a block already (`stop_hook_active`) and isn't a subagent's;
//   2. the last assistant message CLAIMS completion (done, fixed, works, passing, "ho gaya", ...),
//      in a sentence that isn't a question, a condition or a negation: pure string work, no I/O;
//   3. stopcheck isn't off, and the session's work mode isn't read-only or plan-only;
//   4. code files changed this session since the last verify evidence: the tree fingerprint of the
//      folder (verify/fingerprint.mjs) against the tree the last verify run recorded, or, with no
//      run, against the commit the session started at; and an edit tool touched a code file;
//   5. it hasn't fired for this tree already (state in the verify folder): once, not every turn.
// Only 4 needs git (3 file reads before it); the no-match path (1, 2) reads nothing at all.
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
const CLAIMS = [
  /\b(?:done|finished|completed|fixed|resolved|implemented)\b/i,
  /\b(?:it|this|that|everything|the (?:fix|change|feature|code|build|app))\s+(?:now\s+)?(?:works?(?!\s+(?:by|with|as|on|for|like|in|when|if|around))|is working|runs)\b/i,
  /\b(?:tests?|specs?|suite|checks?|build|lint|ci|typecheck)\b[^.!?\n]{0,30}?\b(?:pass(?:es|ed|ing)?|green|succeed(?:s|ed)?)\b/i,
  /\b(?:all (?:tests? )?(?:pass(?:es|ed|ing)?|green)|passing|all green|ready (?:to|for) (?:merge|ship|review|use|commit)|good to go|all set)\b/i,
  // Hinglish
  /\b(?:ho\s*(?:gaya|gya|gayi|gaye|gai)|ban\s*gaya|kar\s+diya|fix\s+(?:ho|kar)|(?:theek|thik)\s+ho|chal\s+(?:raha|rha|gaya)|pass\s+ho|complete\s+ho|kaam\s+ho|sab\s+(?:theek|thik|pass))\b/i,
];

/** Does this message claim the work is finished? Pure string work. Questions, conditions, negations and code quotes don't count. */
export function claimsDone(text) {
  if (typeof text !== "string" || text.length < 4) return false;
  const body = text.slice(-2500).replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/`[^`\n]*`/g, " ");
  for (const sentence of body.split(/(?<=[.!?])\s+|\n+/)) {
    const s = sentence.trim();
    if (!s || s.endsWith("?")) continue;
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

const CODE = /\.(?:[cm]?[jt]sx?|py|pyi|go|rs|java|kt|kts|swift|rb|php|cs|c|cc|cpp|h|hpp|m|mm|scala|dart|lua|ex|exs|clj|sh|bash|ps1|sql|vue|svelte|css|scss|html)$/i;
export const isCodePath = (p) => CODE.test(String(p));

const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const EDIT_LINE = /"name"\s*:\s*"(?:Edit|Write|MultiEdit|NotebookEdit)"/;
const TAIL_BYTES = 4 * 1024 * 1024;

/**
 * The code files an edit tool touched in this session's transcript (Claude Code's JSONL), as a Set; null when the
 * transcript can't be read or isn't that shape (the check then goes by the tree alone).
 */
export function editedCodeFiles(file) {
  if (typeof file !== "string" || !file) return null;
  let text;
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return null;
    const n = Math.min(st.size, TAIL_BYTES);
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
  const out = new Set();
  let shaped = false;
  for (const line of text.split("\n")) {
    if (!line.includes('"assistant"')) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue; // a cut first line, or noise
    }
    const content = o?.message?.content;
    if (!Array.isArray(content)) continue;
    shaped = true;
    if (!EDIT_LINE.test(line)) continue;
    for (const b of content) {
      if (b?.type === "tool_use" && EDIT_TOOLS.has(b.name)) {
        const f = b.input?.file_path ?? b.input?.notebook_path;
        if (typeof f === "string" && isCodePath(f)) out.add(f);
      }
    }
  }
  return shaped ? out : null;
}

// ---------------------------------------------------------------- once per tree

const stateFile = (cwd, session, env) => path.join(verifyDir(cwd, { env }), "stopcheck", `${createHash("sha256").update(`${session}\0${path.resolve(cwd)}`).digest("hex").slice(0, 24)}.json`);

function firedFor(cwd, session, tree, env) {
  try {
    return readableState(JSON.parse(fs.readFileSync(stateFile(cwd, session, env), "utf8")))?.tree === tree;
  } catch {
    return false;
  }
}

function markFired(cwd, session, tree, env, now) {
  try {
    writePrivate(stateFile(cwd, session, env), JSON.stringify({ format: STATE_FORMAT, at: now, tree }) + "\n");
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
export async function stopStep({ input, cwd, env = process.env, now = Date.now() }) {
  try {
    if (input?.stop_hook_active === true) return null; // inside a block already: this turn's say was had
    if (input?.agent_id || input?.agent_type) return null;
    if (!claimsDone(input?.last_assistant_message)) return null; // the no-match path ends here: nothing was read
    const sid = input?.session_id;
    if (!sid || !cwd) return null;
    const mode = stopcheckSetting({ env });
    if (mode === "off") return null;
    const { readMode } = await import("../work-mode-core.mjs");
    const wm = readMode(sid, { root: (await import("../ad-root.mjs")).adRoot({ env }) });
    if (wm.corrupt || wm.modes.includes("read-only") || wm.modes.includes("plan-only")) return null;
    const edited = editedCodeFiles(input?.transcript_path);
    if (edited && edited.size === 0) return null; // no edit tool touched a code file this session
    const { treeOf, changedPaths } = await import("./fingerprint.mjs");
    const tree = treeOf(cwd, { env, timeoutMs: 3000 });
    if (!tree) return null; // not a git folder, or git failed: no fingerprint, no claim to check
    if (firedFor(cwd, sid, tree, env)) return null;
    // Fresh evidence: a verify run (this session's, or the folder's last) whose tree is the tree now.
    const runs = [getRunState(cwd, sid, { env, now }), readJson(path.join(verifyDir(cwd, { env }), "last-run.json"))].filter((r) => r && typeof r.tree === "string");
    if (runs.some((r) => r.tree === tree)) return null;
    // What changed since the last evidence, or since the commit the session started at.
    let base = runs.sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0]?.tree;
    if (!base) {
      const { readSession } = await import("../wrapup/state.mjs");
      const head = readSession(cwd, sid)?.head;
      base = /^[0-9a-f]{40,64}$/.test(head ?? "") ? head : "HEAD";
    }
    const paths = changedPaths(cwd, base, tree, { env, timeoutMs: 3000 }) ?? (edited ? [...edited] : null);
    if (!paths || !paths.some(isCodePath)) return null;
    markFired(cwd, sid, tree, env, now);
    return mode === "warn" ? { systemMessage: WARN_LINE } : { decision: "block", reason: VERIFY_STOP_REASON, systemMessage: BLOCK_LINE };
  } catch {
    return null;
  }
}
