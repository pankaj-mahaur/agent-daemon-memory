// What a typed prompt says about the end of a session (13 §2.1): an end phrase, the
// typed /wrap-up command and its arguments, and the opt-out words. Typed prompts only (the
// caller passes the prompt-source verdict); quoted text, code and questions don't count.
// Plain data, no imports: the prompt hook loads it on every prompt.

import { PRODUCT } from "../product.mjs";

// English and common Hinglish. A phrase matches on word boundaries and only in a short prompt:
// "add a bye endpoint to the api" is no goodbye.
const END_PHRASES = [
  "bye", "goodbye", "good bye", "bye bye", "see you", "see ya", "good night", "goodnight", "signing off",
  "done for today", "done for the day", "that's it for today", "thats it for today", "that's all for today",
  "that's all for now", "thats all for now", "wrapping up", "wrap up", "wrap it up", "end session", "end the session",
  "close session", "close the session", "session done", "session over", "i'm done", "im done", "we're done", "we are done",
  "session khatam", "session band karo", "aaj ka kaam ho gaya", "aaj ke liye bas", "ho gaya kaam", "kal milte hain", "kal milte hai",
  "chalo bye", "chalta hoon", "chalta hun", "chalte hain", "ok bye", "okay bye", "tata",
];
const MAX_CHARS = 160;
const MAX_WORDS = 20;
const NEGATION = /(?:\b(?:don'?t|do not|dont|not yet|not|no|never|won'?t|wont|cannot|can'?t|cant|isn'?t|aren'?t|mat|nahi|nahin|na)\b[\w\s,'-]{0,14})$/i;
const NO_WRAPUP = /\b(?:no|skip|don'?t|dont|do not|without)\s+(?:the\s+)?wrap[\s-]?up\b/i;

/** The prompt with fenced code, inline code, quoted lines and quoted strings taken out. */
function visible(prompt) {
  return String(prompt ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(/^\s*>.*$/gm, " ")
    .replace(/"[^"\n]*"|“[^”\n]*”/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Does this typed prompt end the session ("bye", "done for today", "kal milte hain")? */
export function endPhrase(prompt) {
  const text = visible(prompt).toLowerCase();
  if (!text || text.length > MAX_CHARS || text.split(" ").length > MAX_WORDS) return null;
  if (text.endsWith("?")) return null;
  if (NO_WRAPUP.test(text)) return null;
  for (const phrase of END_PHRASES) {
    const re = new RegExp(`(?<![\\w'])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w'])`, "g");
    for (const m of text.matchAll(re)) {
      if (!NEGATION.test(text.slice(Math.max(0, m.index - 30), m.index))) return phrase;
    }
  }
  return null;
}

/** "no wrap-up" in a prompt: this session opts out. */
export const optsOut = (prompt) => NO_WRAPUP.test(visible(prompt)) && !/\?\s*$/.test(visible(prompt));

const COMMAND = new RegExp(`^\\s*(?:/(?:${PRODUCT.plugin}:)?wrap-up|\\$${PRODUCT.package}-wrap-up)(?=\\s|$)(.*)$`, "is");

/** The typed /wrap-up command: { args } or null. Claude Code's namespaced form, the bare /wrap-up, Codex's $ form. */
export function wrapCommand(prompt) {
  const m = COMMAND.exec(String(prompt ?? ""));
  if (!m) return null;
  const args = m[1].trim().toLowerCase();
  return { args, skip: /^skip\b/.test(args), last: /(^|\s)--last\b/.test(args) };
}
