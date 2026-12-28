// What a typed prompt says about the wrap-up: the typed /wrap-up command and its arguments, and
// the opt-out words. Typed prompts only (the caller passes the prompt-source verdict); quoted
// text, code and questions don't count. Plain data: the prompt hook loads it on every prompt.

import { PRODUCT } from "../product.mjs";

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
