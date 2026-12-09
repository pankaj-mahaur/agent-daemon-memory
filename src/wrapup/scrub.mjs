// Scrubbing for the wrap-up loop (13 §7.3): secrets and personal content come out of the
// brief before the model sees it and out of every proposal before it is stored.
//
//   secrets     security/secret-patterns.mjs (the same patterns capture uses)
//   personal    the home folder becomes ~, e-mail addresses become [email], other users'
//               home folders become ~user, a phone-number-like run becomes [phone]
//   private     <private>…</private> regions (stripPrivate)
//   controls    the brief only: control, zero-width and bidi characters, fence breaks (neutralizeText).
//               A proposal keeps its markdown as written: hidden characters in it are what the
//               injection screen flags, and a flagged proposal is never applied.
// Deterministic, no model.

import os from "node:os";
import { redactSecrets, findSecrets } from "../security/secret-patterns.mjs";
import { neutralizeText, stripPrivate } from "../digest/sanitize.mjs";
import { homeToTilde } from "./util.mjs";

const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g;
const OTHER_HOME = /(?:\/home\/|\/Users\/|[A-Za-z]:[\\/]Users[\\/])([A-Za-z0-9._-]+)/g;
const PHONES = [/\+\d{1,3}[\s-]?\(?\d{1,5}\)?(?:[\s-]?\d{2,5}){2,4}(?!\d)/g, /\(\d{3}\)\s?\d{3}[\s-]\d{4}/g, /(?<![\d.-])\d{3}[ -]\d{3}[ -]\d{4}(?![\d.-])/g];

/**
 * @param {string} text
 * @param {{max?:number, home?:string, neutralize?:boolean}} [o]  neutralize: for text shown to the model (the brief)
 * @returns {{text:string, secrets:string[], personal:number}}
 */
export function scrub(text, { max = 0, home = os.homedir(), neutralize = false } = {}) {
  let t = stripPrivate(String(text ?? ""));
  if (neutralize) t = neutralizeText(t, { maxChars: max || 1_000_000 });
  else if (max && t.length > max) t = t.slice(0, max);
  const red = redactSecrets(t);
  t = red.text;
  let personal = 0;
  t = homeToTilde(t, home);
  t = t.replace(EMAIL, () => (personal++, "[email]"));
  t = t.replace(OTHER_HOME, () => (personal++, "~user"));
  // Phone numbers in the usual spellings (+cc ..., (nnn) nnn-nnnn, nnn nnn nnnn); not timestamps, versions or hashes.
  for (const re of PHONES) t = t.replace(re, () => (personal++, "[phone]"));
  return { text: t, secrets: red.kinds, personal };
}

/** Does text still hold a high-confidence secret? (A proposal that does is dropped, not stored.) */
export const holdsSecret = (text) => findSecrets(String(text ?? ""), { minConfidence: "high" }).length > 0;
export const holdsAnySecret = (text) => findSecrets(String(text ?? "")).length > 0;
