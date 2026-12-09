// A reader for a host's session transcript (13 §3 "trimmed transcript", §7.2): what the
// collector may use. Typed user turns, the last assistant message, tool NAMES, the files an
// edit tool touched, and short failure excerpts. Never raw tool results or file contents.
//
// Claude Code's JSONL is understood (an `assistant` entry with tool_use blocks, a `user`
// entry with tool_result blocks, plus the flat `tool_use` / `tool_result` entries older
// fixtures use). A transcript this reader can't make sense of yields ok:false and the
// collector falls back to the journal, git and the hook's last_assistant_message (Codex's
// rollout, or an ephemeral run with no transcript at all).

import fs from "node:fs";
import { typedText } from "../hooks/typed-text.mjs";

export const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const MAX_BYTES = 24 * 1024 * 1024;
const EXCERPT = 200;

const blocks = (content) => (Array.isArray(content) ? content : typeof content === "string" ? [{ type: "text", text: content }] : []);
const textOf = (b) => (typeof b?.text === "string" ? b.text : typeof b?.content === "string" ? b.content : Array.isArray(b?.content) ? b.content.map((x) => x?.text ?? "").join(" ") : "");

/** The file a tool call names, when it is an edit tool. */
export const editedFile = (name, input) => (EDIT_TOOLS.has(name) ? String(input?.file_path ?? input?.notebook_path ?? input?.path ?? "") || null : null);

/**
 * @param {string|null} file
 * @param {{maxBytes?:number}} [o]
 * @returns {{ok:boolean, turns:{text:string, at?:string}[], tools:Record<string,number>, edits:string[], failures:{tool:string, exit:number|null, excerpt:string}[], lastAssistant:string, truncated:boolean, entries:number}}
 */
export function readTranscript(file, { maxBytes = MAX_BYTES } = {}) {
  const out = { ok: false, turns: [], tools: {}, edits: [], failures: [], lastAssistant: "", truncated: false, entries: 0 };
  if (!file || typeof file !== "string") return out;
  let text;
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return out;
    const fd = fs.openSync(file, "r");
    try {
      const n = Math.min(st.size, maxBytes);
      const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, st.size - n);
      text = buf.toString("utf8");
      out.truncated = st.size > n;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return out;
  }
  const edits = new Set();
  const names = new Map(); // tool_use id → name
  for (const line of text.split("\n")) {
    if (!line.trim() || line[0] !== "{") continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue; // a cut first line, or a damaged one
    }
    out.entries++;
    if (e.isSidechain === true || e.isMeta === true) continue;
    const at = typeof e.timestamp === "string" ? e.timestamp : undefined;
    const role = e.message?.role ?? e.type;
    const content = e.message?.content ?? e.content;
    if (e.type === "tool_use") {
      note(out, edits, names, e);
      continue;
    }
    if (e.type === "tool_result") {
      result(out, names, e);
      continue;
    }
    if (role === "user") {
      const parts = blocks(content);
      const typed = parts.filter((b) => b?.type === "text").map(textOf).join("\n");
      const t = typedText(typed);
      if (t) out.turns.push({ text: t, at });
      for (const b of parts) if (b?.type === "tool_result") result(out, names, b);
    } else if (role === "assistant") {
      const say = [];
      for (const b of blocks(content)) {
        if (b?.type === "text") say.push(textOf(b));
        else if (b?.type === "tool_use") note(out, edits, names, b);
      }
      if (say.join("").trim()) out.lastAssistant = say.join("\n").trim();
    }
  }
  out.edits = [...edits];
  out.ok = out.entries > 0;
  return out;
}

function note(out, edits, names, b) {
  const name = String(b.name ?? "");
  if (!name) return;
  out.tools[name] = (out.tools[name] ?? 0) + 1;
  if (b.id) names.set(b.id, name);
  const f = editedFile(name, b.input);
  if (f) edits.add(f);
}

function result(out, names, b) {
  const body = textOf(b);
  const exit = /^Exit code (\d+)/i.exec(body)?.[1];
  const failed = b.is_error === true || (exit !== undefined && Number(exit) !== 0);
  if (!failed || out.failures.length >= 12) return;
  out.failures.push({ tool: names.get(b.tool_use_id) ?? "tool", exit: exit === undefined ? null : Number(exit), excerpt: body.replace(/\s+/g, " ").slice(0, EXCERPT) });
}

/** A fast check for the gate and the SessionEnd marker: did an edit tool run? No JSON parse of every line. */
export function transcriptHasEdits(file, { maxBytes = MAX_BYTES } = {}) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return null;
    const fd = fs.openSync(file, "r");
    try {
      const n = Math.min(st.size, maxBytes);
      const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, st.size - n);
      return /"name"\s*:\s*"(?:Edit|Write|MultiEdit|NotebookEdit)"/.test(buf.toString("utf8"));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}
