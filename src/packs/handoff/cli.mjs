// `packs handoff list|show|save|pin|unpin|rm|config` (packs-2 plan 4.2): the handoff of the folder you run it in. Nothing here seals anything or
// loosens a switch by itself: `config` hands over to `packs config`, which asks for the dialog code where a value loosens.

import { adRoot } from "../../ad-root.mjs";

// Who may run what. `save`, `pin` and `unpin` write facts only and cap what they keep (3 pins), so the agent may run them (the typed handoff skill
// names them as its fallback when the prompt hook did not). `rm` deletes records, including reviewed and pinned ones, and `config` changes switches:
// both are the user's own, and refuse in the agent's shell (AD_TOOL_SHELL=1), as a loosening already does through the dialog.
const USER_ONLY = new Set(["rm", "config"]);

export const HANDOFF_USAGE = [
  "usage: packs handoff <command>",
  "  list                       the handoffs of this worktree and branch (newest first), and the other worktrees' by name",
  "  show                       the latest one, as handoff_get shows it",
  "  save                       write the draft now (facts only, nothing is asked of a model)",
  "  pin | unpin                keep the latest one past its expiry (at most 3 pinned; the pin moves to each new draft); unpin clears every pin of this worktree and branch",
  "  rm [--all]                 remove the latest one (or every one of this worktree and branch): your own terminal only",
  "  config [handoff.<k>=<v>]   the handoff switches (handoff.draft, handoff.inject); same as `packs config`: your own terminal only",
].join("\n");

export async function handoffMain(argv, { out = (l) => console.log(l), err = (l) => console.error(l), env = process.env, cwd = process.cwd(), packsMain, gate = {}, root: givenRoot, projectKey: givenKey } = {}) {
  const [cmd, ...rest] = argv;
  if (!cmd || ["help", "--help", "-h"].includes(cmd)) {
    out(HANDOFF_USAGE);
    return cmd ? 0 : 2;
  }
  if (USER_ONLY.has(cmd)) {
    const { agentShell } = await import("../../memory/gate-env.mjs");
    if (agentShell(env)) {
      err(`packs handoff ${cmd}: this is your own step (it ${cmd === "rm" ? "deletes records, reviewed and pinned ones too" : "changes the switches"}): run it in your own terminal, not from the agent's shell`);
      return 2;
    }
  }
  const root = givenRoot ?? adRoot({ env });
  const { untrustedInline } = await import("../untrusted.mjs");
  // Recorded text (a branch, a folder name) is printed under the same screen as everywhere else: one line, capped, an instruction-shaped value withheld.
  const shown = (v, n = 40) => untrustedInline("handoff", v ?? "", { maxChars: n, fact: true }) || (v ? "(withheld)" : "detached");
  const { identityOf } = await import("./identity.mjs");
  const R = await import("./record.mjs");
  if (cmd === "config") {
    const bad = rest.find((a) => !/^handoff\.[a-z]+(=.*)?$/.test(a));
    if (bad) {
      err(`packs handoff config: ${JSON.stringify(bad.slice(0, 40))} is not a handoff switch (handoff.draft, handoff.inject)\n${HANDOFF_USAGE}`);
      return 2;
    }
    const code = await packsMain(["config", ...rest], { out, err, env, gate, cwd });
    return code;
  }
  if (!["list", "show", "save", "pin", "unpin", "rm"].includes(cmd)) {
    err(`packs handoff: unknown command ${JSON.stringify(String(cmd).slice(0, 40))}\n${HANDOFF_USAGE}`);
    return 2;
  }
  const id = identityOf(cwd, { env, remainingMs: 3000 });
  if (!id) {
    err("packs handoff: this folder is not in a git repository (a handoff is recorded per git worktree and branch)");
    return 1;
  }
  const keys = givenKey ? [givenKey] : await R.projectKeysFor(cwd, { env });
  const projectKey = keys[0];
  if (cmd === "save") {
    const { writeDraft } = await import("./draft.mjs");
    const r = await writeDraft({ cwd, session: null, host: "other", source: "typed", env, deadline: Date.now() + 5000, force: true, root, projectKey });
    out(r.ok ? `saved: ${shown(r.rec.facts.branch)}, ${r.rec.facts.fileCount} file(s) (facts only)` : `not saved: ${r.why}`);
    return r.ok ? 0 : 1;
  }
  if (cmd === "pin" || cmd === "unpin") {
    const { setPinned } = await import("./draft.mjs");
    const r = await setPinned({ cwd, pinned: cmd === "pin", env, root, projectKey });
    out(r.ok ? (cmd === "pin" ? "pinned" : `unpinned (${r.cleared} record${r.cleared === 1 ? "" : "s"})`) : `not ${cmd}ned: ${r.why}`);
    return r.ok ? 0 : 1;
  }
  if (cmd === "show") {
    const { handoffGet } = await import("./tools.mjs");
    out(await handoffGet({ cwd, env, root, projectKey }));
    return 0;
  }
  if (cmd === "list") {
    const rows = keys.flatMap((k) => R.listKey(root, k, id.key)).sort((a, b) => (b.rec?.capturedAt ?? 0) - (a.rec?.capturedAt ?? 0));
    const now = Date.now();
    if (!rows.length) out(`no handoff for this worktree and branch (${shown(id.branch)})`);
    for (const r of rows) {
      if (!r.ok) out(`${r.name}  ${R.refusalText(r.reason)}`);
      else out(`${r.rec.id}  ${R.ageWord(now - r.rec.capturedAt)}  ${R.ageState(r.rec, now)}${r.rec.pinned ? "  pinned" : ""}  ${r.rec.source}  ${shown(r.rec.facts.branch)}  ${r.rec.facts.fileCount} file(s)${r.rec.notes ? "  notes" : ""}`);
    }
    for (const s of R.siblingsOf(root, { projectKey, key: id.key, commonDir: id.commonDir, now })) out(`other: ${shown(s.branch)}${s.worktree ? ` in ${shown(s.worktree, 30)}` : ""} (${R.ageWord(s.ageMs)})`);
    return 0;
  }
  // rm
  const found = keys.flatMap((k) => R.namesFor(root, k, id.key).map((name) => ({ k, name }))).sort((a, b) => (a.name.split("-")[1] < b.name.split("-")[1] ? -1 : 1));
  const doomed = rest.includes("--all") ? found : found.slice(-1);
  let n = 0;
  for (const d of doomed) if (R.removeRecord(root, d.k, d.name)) n++;
  out(`removed ${n} handoff${n === 1 ? "" : "s"}`);
  return 0;
}
