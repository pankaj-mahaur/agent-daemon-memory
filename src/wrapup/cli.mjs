// The wrap-up verbs of the command line:
//   wrapup status            what the loop did here: mode, this session, the queue
//   wrapup brief [--last] [--scope lessons]   the brief (what the MCP tool returns)
//   wrapup submit [--file <json>]             store proposals from JSON (a file, or stdin): pending only
//   wrapup skip                               no wrap-up for this session
//   config wrapup [off|offer|auto]            the mode (turning it up needs your own terminal)
//   config wrapup kinds -skill +doc           per-kind opt-outs
//   config wrapup exclude <path> | include <path>   path prefixes proposals stay out of
//   config wrapup backlog <path> | off        the backlog file backlog-item adds to (opt-in; choosing needs your own terminal)
// `brief` and `submit` write pending data only: they are what an agent's shell may run. The
// verbs that apply, reject or undo are `review` (review.mjs), token-only.

import fs from "node:fs";
import path from "node:path";
import { workDir } from "../env/workdir.mjs";
import { MODES, backlogFor, readConfig, effectiveMode, setBacklog, setExclude, setKinds, setMode } from "./config.mjs";
import { currentSession, updateSession, readLedger } from "./state.mjs";
import { listProposals } from "./store.mjs";
import { briefTool, submitTool } from "./tools.mjs";
import { KINDS } from "./kinds.mjs";
import { PRODUCT } from "../product.mjs";

const readStdin = async () => {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
};

/** @returns {Promise<number>} exit code */
export async function wrapupMain(argv, { out = (l) => console.log(l), cwd = workDir(), env = process.env, stdin = readStdin } = {}) {
  const [sub, ...rest] = argv;
  if (sub === "brief") {
    const last = rest.includes("--last");
    const i = rest.indexOf("--scope");
    out(await briefTool({ cwd, last, scope: i >= 0 ? rest[i + 1] : "full", env }));
    return 0;
  }
  if (sub === "submit") {
    const i = rest.indexOf("--file");
    let text;
    try {
      text = i >= 0 ? fs.readFileSync(path.resolve(cwd, rest[i + 1] ?? ""), "utf8") : await stdin();
    } catch (e) {
      out(`wrapup submit: can't read the answer (${e.code ?? e.message}).`);
      return 1;
    }
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      out("wrapup submit: the answer isn't valid JSON.");
      return 1;
    }
    out(await submitTool({ cwd, args: value, host: "cli", env }));
    return 0;
  }
  if (sub === "skip") {
    const cur = currentSession(cwd);
    if (!cur) {
      out("wrap-up: no session recorded here yet.");
      return 0;
    }
    updateSession(cwd, cur.session, (s) => ({ ...s, status: "skipped", reason: "skipped by the user" }));
    out("wrap-up: skipped for this session.");
    return 0;
  }
  if (!sub || sub === "status") {
    const cfg = readConfig({ env });
    const cur = currentSession(cwd);
    const all = listProposals(cwd);
    const n = (st) => all.filter((p) => p.status === st).length;
    const led = readLedger(cwd).passes;
    out(`wrap-up mode: ${effectiveMode({ env })}${env.AD_WRAPUP ? " (AD_WRAPUP)" : ""}${cfg.damaged ? " (the settings file is damaged)" : ""}`);
    if (cfg.off.length) out(`kinds switched off: ${cfg.off.join(", ")}`);
    if (cfg.exclude.length) out(`paths excluded: ${cfg.exclude.join(", ")}`);
    out(`backlog file: ${backlogFor(cwd, cfg) ?? "none chosen (no backlog items are proposed)"}`);
    out(`this session: ${cur ? `${cur.status ?? "no pass yet"}` : "none recorded"}`);
    out(`proposals: ${n("pending")} waiting, ${n("applied")} applied, ${n("rejected")} rejected, ${n("expired")} expired, ${n("outdated")} outdated; passes: ${led.length}`);
    return 0;
  }
  out("usage: wrapup status | brief [--last] [--scope lessons] | submit [--file <json>] | skip");
  return 1;
}

/**
 * `config wrapup …`. `token`: () => Promise<{token}|{refused}> asked for only when a change widens.
 * @returns {Promise<number>}
 */
export async function configWrapupMain(argv, { out = (l) => console.log(l), env = process.env, command = (v) => `${PRODUCT.package} ${v}`, token = null, cwd = workDir() } = {}) {
  const [a, ...rest] = argv;
  const withToken = async (fn) => {
    let r = await fn(null);
    if (!r.ok && /your own terminal/.test(r.why ?? "") && token) {
      const t = await token();
      if (!t?.token) {
        out(t?.refused ?? "That needs your own terminal.");
        return 2;
      }
      r = await fn(t.token);
    }
    if (!r.ok) {
      out(r.why);
      return r.why && /your own terminal/.test(r.why) ? 2 : 1;
    }
    return r;
  };
  if (!a) {
    const cfg = readConfig({ env });
    out(`Wrap-up is ${effectiveMode({ env })}: ${effectiveMode({ env }) === "off" ? "nothing runs" : `it runs when you type /${PRODUCT.plugin}:wrap-up${effectiveMode({ env }) === "auto" ? ", and Claude may do it by itself for an earlier session that ended without one (offer turns that off)" : ""}. Notes it saves are used in this project at once, marked unreviewed; drafts for skills, docs and rules change nothing until you apply them`}.`);
    if (cfg.off.length) out(`Kinds switched off: ${cfg.off.join(", ")}.`);
    out(`Change: ${command("config wrapup")} ${MODES.join("|")}  ·  kinds -${Object.keys(KINDS)[0]} +<kind>  ·  exclude <path>  ·  backlog <path>`);
    return 0;
  }
  if (MODES.includes(a)) {
    const r = await withToken((t) => setMode(a, { token: t, env }));
    if (typeof r === "number") return r;
    out(r.changed ? `Wrap-up is now ${r.mode}.` : `Wrap-up was already ${r.mode}.`);
    return 0;
  }
  if (a === "kinds") {
    if (!rest.length) {
      out(`kinds: ${Object.keys(KINDS).join(", ")}. Switch off with -<kind>, on with +<kind> (on needs your own terminal).`);
      return 0;
    }
    const r = await withToken((t) => setKinds(rest, { token: t, env }));
    if (typeof r === "number") return r;
    out(r.off.length ? `Kinds switched off: ${r.off.join(", ")}.` : "No kind is switched off.");
    return 0;
  }
  if (a === "exclude" || a === "include") {
    if (!rest[0]) {
      out(`usage: ${command("config wrapup")} ${a} <path>`);
      return 1;
    }
    const r = await withToken((t) => setExclude(a === "exclude" ? { add: rest[0] } : { remove: rest[0] }, { token: t, env }));
    if (typeof r === "number") return r;
    out(r.exclude.length ? `Paths excluded: ${r.exclude.join(", ")}.` : "No path is excluded.");
    return 0;
  }
  if (a === "backlog") {
    if (!rest[0]) {
      out(`backlog file: ${backlogFor(cwd, readConfig({ env })) ?? "none chosen"}. Choose one: ${command("config wrapup")} backlog <path>  ·  clear it: backlog off`);
      return 0;
    }
    const r = await withToken((t) => setBacklog(cwd, rest[0] === "off" ? null : rest[0], { token: t, env }));
    if (typeof r === "number") return r;
    out(r.backlog ? `Backlog items will be proposed for ${r.backlog} (you review each one).` : "No backlog file: backlog items are not proposed.");
    return 0;
  }
  out(`usage: ${command("config wrapup")} [${MODES.join("|")}]  ·  kinds [-<kind>|+<kind>]  ·  exclude|include <path>  ·  backlog <path>|off`);
  return 1;
}
