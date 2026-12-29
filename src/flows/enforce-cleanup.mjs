// Clean-up of a removed feature. `flows enforce on` (up to 3.6.0-beta.1) widened ad's tool.before matcher in Claude Code's
// settings with `Workflow|Agent` and recorded it in flows' own ledger (<ad root>/flows/ledger.json, kind "hook-matcher").
// The check is gone; install, repair, setup and `flows uninstall` call this to put such a matcher back exactly and to drop
// the items. Nothing recorded: nothing is read or written past the ledger file.

import fs from "node:fs";
import { classifyHandler } from "../hooks/routes.mjs";
import { applyOps, claudeSettingsFile, parseSettings } from "../memory-install/setup.mjs";
import { inspect, writeChecked } from "../memory-install/fsx.mjs";
import { dropItem, openLedger2ForWrite, writeLedger2 } from "../memory-install/ledger2.mjs";
import { flowsLedgerFile, withFlowsLedgerLock } from "./allow-write.mjs";

const KIND = "hook-matcher";
const HOST = "claude-code";

// ad's tool.before groups in a settings object: [{gi, matcher, script}].
function toolBeforeGroups(root) {
  const groups = root?.hooks?.PreToolUse;
  if (!Array.isArray(groups)) return [];
  const out = [];
  groups.forEach((g, gi) => {
    const hs = Array.isArray(g?.hooks) ? g.hooks : [];
    const info = hs.map((h) => classifyHandler(h, { hostEvent: "PreToolUse", matcher: g?.matcher })).find((i) => i?.event === "tool.before");
    if (info) out.push({ gi, matcher: typeof g?.matcher === "string" ? g.matcher : null, script: info.script ?? null });
  });
  return out;
}

const recorded = (file) => {
  try {
    return fs.readFileSync(file, "utf8").includes(`"${KIND}"`);
  } catch {
    return false;
  }
};

/** Put back every matcher the removed `flows enforce on` widened. → { code, lines } */
export async function cleanEnforce({ home, env = process.env, root, now }) {
  const ledgerFile = flowsLedgerFile(root);
  if (!recorded(ledgerFile)) return { code: 0, lines: [] };
  return withFlowsLedgerLock(root, async () => {
    const opened = openLedger2ForWrite(root, { now, file: ledgerFile });
    if (opened.refuse) return { code: 2, lines: [opened.refuse] };
    const ledger = opened.ledger;
    const mine = ledger.items.filter((i) => i.kind === KIND && i.host === HOST);
    if (!mine.length) return { code: 0, lines: [] };
    const file = claudeSettingsFile({ home, env, root });
    const t = inspect(file);
    const p = t.exists ? parseSettings(t.text) : null;
    if (p && !p.ok) return { code: 1, lines: [`hooks: ${file}: ${p.error}; the matcher was left as it is`] };
    const groups = p ? toolBeforeGroups(p.root) : [];
    const lines = [];
    const ops = [];
    for (const item of mine) {
      const live = groups.find((g) => g.matcher === item.value?.to && (!item.locator?.script || g.script === item.locator.script));
      if (live) ops.push({ path: ["hooks", "PreToolUse", live.gi, "matcher"], value: item.value.from });
      else if (groups.some((g) => g.script === item.locator?.script && /\b(?:Workflow|Agent)\b/.test(g.matcher ?? ""))) lines.push("hooks: the tool.before matcher was changed since flows wired it; left as it is");
      dropItem(ledger, item.id);
    }
    if (ops.length) {
      let next;
      try {
        next = p.bom + applyOps(p.body, ops).text;
      } catch (e) {
        return { code: 1, lines: [`hooks: ${e.message}; nothing changed in ${file}`] };
      }
      // The settings first, the items after; written only over the bytes it was planned from.
      await writeChecked(t.realFile, next, t.bytes);
      lines.push("hooks: `flows enforce` is gone; the tool.before matcher is back to what it was");
    }
    if (ledger.items.length) await writeLedger2(root, ledger, { file: ledgerFile });
    else fs.rmSync(ledgerFile, { force: true });
    return { code: 0, lines };
  });
}
