// The first hard rule of the build preset: "Nothing reaches the user's tree until they pick Apply."
// 3.4.0's evals found /flow:build sizing a task as small, running no agents and no workspace, and editing the
// user's main tree, while only saying so afterwards. Size-up's "chat" depth is the path that did it.
// This is a static check of every host's rendered text: an edit of the user's tree in place is allowed only
// where the text ties it to the user's own pick, and size-up's chat depth asks before the first edit and
// stops when nobody can answer. The checker is itself checked against the old wording.

import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSources } from "../src/flows/sources.mjs";
import { renderClaude } from "../src/flows/render-claude.mjs";
import { renderCodex } from "../src/flows/render-codex.mjs";
import { renderCursor } from "../src/flows/render-cursor.mjs";
import { renderGemini } from "../src/flows/render-gemini.mjs";
import { renderCopilot } from "../src/flows/render-copilot.mjs";

const SRC = loadSources();
// The build preset's rendered text on every host, and fix, iterate and parallel, which share its size-up.
const TEXTS = {
  "claude-code": ["skills/build/SKILL.md", "skills/fix/SKILL.md", "skills/iterate/SKILL.md", "skills/parallel/SKILL.md"].map((p) => [p, renderClaude(SRC)[p]]),
  codex: ["flow-build", "flow-fix", "flow-iterate", "flow-parallel"].map((n) => [`skills/${n}/SKILL.md`, renderCodex(SRC)[`skills/${n}/SKILL.md`]]),
  cursor: ["build", "fix", "iterate", "parallel"].map((n) => [`.cursor/commands/flow-${n}.md`, renderCursor(SRC)[`.cursor/commands/flow-${n}.md`]]),
  gemini: ["build", "fix", "iterate", "parallel"].map((n) => [`commands/flow/${n}.toml`, renderGemini(SRC)[`commands/flow/${n}.toml`]]),
  copilot: ["build", "fix", "iterate", "parallel"].map((n) => [`.github/prompts/flow-${n}.prompt.md`, renderCopilot(SRC)[`.github/prompts/flow-${n}.prompt.md`]]),
};

/** A line that sends an edit to the user's own tree in place... */
const IN_PLACE = /\bedit(?:s|ing)? (?:the |your |my )?(?:user's )?(?:tree|files?|working tree) directly\b|\bin[ -]place\b/i;
/** ...must say, on the same line, that the user's own pick, answer or approval is what allows it. */
const USER_CHOICE = /\b(?:user's choice|user's yes|picks? it|they pick|you pick|your pick|only when they|only after they|approval|answer)\b/i;

/** The lines of a rendered preset that send an edit in place without tying it to the user's choice. */
export function unguardedInPlace(text) {
  return text.split("\n").filter((l) => IN_PLACE.test(l) && !USER_CHOICE.test(l));
}

/** The chat-depth bullet of size-up, which is where the evals found the main tree edited. */
const chatBullet = (text) => text.split("\n").find((l) => l.startsWith("- **chat**")) ?? "";

for (const [host, files] of Object.entries(TEXTS)) {
  test(`${host}: no preset line edits the user's tree in place without the user's own pick`, () => {
    for (const [file, text] of files) {
      assert.ok(text, `${host}: ${file} is not rendered`);
      assert.deepEqual(unguardedInPlace(text), [], `${host} ${file}`);
    }
  });

  test(`${host}: size-up's chat depth edits nothing until the user picks, and stops when nobody can answer`, () => {
    for (const [file, text] of files) {
      const chat = chatBullet(text);
      assert.ok(chat, `${host} ${file}: no chat depth in size-up`);
      assert.match(chat, /edit nothing yet/, file);
      assert.match(chat, /\*\*Run in a workspace\*\*/, file);
      assert.match(chat, /\*\*Edit my tree directly\*\*/, file);
      assert.match(chat, /now, with no workspace, no Apply step and no undo point/, "the question says plainly that it edits in place");
      assert.match(chat, /only when they pick it there/, file);
      assert.match(chat, /nobody to answer[^.]*has not started, then stop/, file);
      assert.doesNotMatch(chat, /you will edit the tree directly/, "the one-line notice, then edit, is the old wording");
      // The ask comes before the first edit: the question is stated before the in-place edit is allowed.
      assert.ok(chat.indexOf("Ask once") < chat.indexOf("Edit in place only"), file);
    }
  });

  test(`${host}: the hard rule names its one exception`, () => {
    for (const [file, text] of files) assert.match(text, /Nothing reaches the user's tree until they pick Apply; the one exception is the in-place edit the user picks in size-up's chat question\./, file);
  });
}

test("the check bites: the 3.4.0 chat wording, and a bare in-place instruction, are both caught", () => {
  const old = "- **chat**: one file, obvious change. Say in one line that you will edit the tree directly, offer **run in a workspace** instead, then check the change.";
  assert.equal(unguardedInPlace(old).length, 1);
  assert.equal(unguardedInPlace("For a small change, edit in place and say so afterwards.").length, 1);
  assert.equal(unguardedInPlace("In place is the user's choice, or this fallback: edit the user's tree directly.").length, 0);
  assert.equal(unguardedInPlace("The user's yes to the run is then the yes to in place.").length, 0);
  assert.doesNotMatch(old, /edit nothing yet/);
});
