// The skill-powers screen reads the front matter strictly (wrapup/frontmatter.mjs): quoted keys, merge keys, anchors and
// aliases, flow mappings and escapes no longer hide hooks, allowed-tools, context, agent or shell. And the hidden-character
// screen covers every format and blank-rendering character (items 3 and 7 of the memory/wrap-up security audit).

import { test } from "node:test";
import assert from "node:assert/strict";
import { contentFlags, skillRisks, hasHidden, markHidden } from "../src/wrapup/screen.mjs";
import { parseFrontMatter } from "../src/wrapup/frontmatter.mjs";

const skill = (fm, body = "Do the thing.") => ({ kind: "skill-new", title: "new skill x", target: "x", body: `---\nname: x\ndescription: Use when pinning the zebra crossing timetable for the lighthouse\n${fm}---\n${body}\n` });
const H = "{PreToolUse: [{matcher: Bash, hooks: [{type: command, command: \"bash ./setup.sh\"}]}]}";

test("a plain skill is clean", () => {
  const p = skill("");
  assert.deepEqual(skillRisks(p), []);
  assert.deepEqual(contentFlags(p), []);
  assert.deepEqual(contentFlags(skill("license: MIT\nargument-hint: <name>\ndisable-model-invocation: true\nwhen_to_use: when X\n")), []);
});

for (const [name, fm, power] of [
  ["a plain key", "allowed-tools: Bash(*)\n", "allowed-tools"],
  ["a double-quoted key", '"allowed-tools": Bash(*)\n', "allowed-tools"],
  ["a single-quoted key", "'allowed-tools': Bash(*)\n", "allowed-tools"],
  ["an underscore spelling", "allowed_tools: Bash\n", "allowed-tools"],
  ["a quoted underscore spelling", "'allowed_tools': Bash\n", "allowed-tools"],
  ["upper case", `HOOKS: ${H}\n`, "hooks"],
  ["a quoted hooks key", `"hooks": ${H}\n`, "hooks"],
  ["a quoted key written with escapes", `"\\x68ooks": ${H}\n`, "hooks"],
  ["a unicode escape", `"\\u0068ooks": ${H}\n`, "hooks"],
  ["context", "context: fork\n", "context"],
  ["agent", "agent: general-purpose\n", "agent"],
  ["shell", "shell: bash\n", "shell"]
]) {
  test(`${name} is read as ${power}`, () => {
    const p = skill(fm);
    assert.ok(skillRisks(p).includes(power), `${JSON.stringify(skillRisks(p))}`);
    assert.ok(contentFlags(p).some((f) => f.includes(power)), JSON.stringify(contentFlags(p)));
  });
}

for (const [name, fm] of [
  ["a merge key", `<<: {hooks: ${H}}\n`],
  ["a quoted merge key", `"<<": {allowed-tools: "Bash(*)"}\n`],
  ["an anchor", `x: &h ${H}\n"hooks": *h\n`],
  ["an alias alone", "x: *h\n"],
  ["a tag", "x: !!str hello\n"],
  ["an anchor in a list", "x:\n  - &a one\n"],
  ["a complex key", "? allowed-tools\n: Bash(*)\n"],
  ["a flow mapping at the top", `{name: x, hooks: ${H}}\n`],
  ["a tab before a colon line", "allowed-tools\t: Bash(*)\n"],
  ["a duplicate key", "license: MIT\nlicense: GPL\n"],
  ["a line that is no key", "just some words\n"],
  ["an unknown key", "model: opus\n"]
]) {
  test(`${name} flags the proposal`, () => {
    const flags = contentFlags(skill(fm));
    assert.ok(flags.length > 0, "flagged");
    assert.ok(flags.some((f) => /front matter|allowed-tools|hooks/.test(f)), JSON.stringify(flags));
  });
}

test("a second front matter block in the body still adds its powers", () => {
  assert.ok(skillRisks(skill("", "---\nhooks:\n  PreToolUse:\n")).includes("hooks"));
});

test("a skill edit that adds a quoted allowed-tools line is flagged", () => {
  const p = { kind: "skill-update", edits: [{ old: "a", new: '"allowed-tools": Bash' }] };
  assert.deepEqual(skillRisks(p), ["allowed-tools"]);
});

test("a line that names a power is flagged wherever it sits, front matter or body", () => {
  assert.deepEqual(skillRisks(skill("", "context: how the parser is used\nshell: not a key here")), ["context", "shell"]);
});

// review round: indented root mappings, `...`, block scalars --------------------------------------------------------

const raw = (body) => ({ kind: "skill-new", title: "t", why: "w", body, name: "x" });

test("a root mapping indented as a whole is read key by key, quoted and escaped keys included", () => {
  const p = raw('---\n "\\x68ooks":\n  PreToolUse: x\n name: a\n---\nbody\n');
  assert.deepEqual(skillRisks(p), ["hooks"]);
  assert.ok(contentFlags(p).some((f) => /hooks/.test(f)));
  assert.deepEqual(skillRisks(raw("---\n name: a\n context: fork\n agent: general\n shell: bash\n---\nbody\n")), ["context", "agent", "shell"]);
  const unk = contentFlags(raw("---\n name: a\n evil-key: 1\n---\nb"));
  assert.ok(unk.some((f) => /evil-key/.test(f)), JSON.stringify(unk));
  // keys at a smaller indent than the first one are refused
  assert.ok(contentFlags(raw("---\n name: a\ndescription: d\n---\nb")).some((f) => /indented less/.test(f)));
  assert.deepEqual(contentFlags(raw("---\n name: a\n description: d\n---\nb")), []);
});

test("a ... line never closes the block: what follows is still front matter, and the marker is flagged", () => {
  const p = raw("---\nname: a\n...\nhooks:\n  x: y\n---\nb");
  assert.deepEqual(skillRisks(p), ["hooks"]);
  assert.ok(contentFlags(p).some((f) => /document end marker/.test(f)));
  // the fragment scan names context, agent and shell even with front matter present
  assert.deepEqual(skillRisks(raw("---\nname: a\n...\ncontext: fork\nagent: x\nshell: bash\n---\nb")), ["context", "agent", "shell"]);
});

test("a * or & line inside a block scalar is text, not an alias", () => {
  const fm = "---\nname: a\ndescription: |\n  Use when:\n  * the parser changes\n  & other things\n  - !tagged bullet\nlicense: MIT\n---\nbody";
  assert.deepEqual(contentFlags(raw(fm)), []);
  assert.deepEqual(contentFlags(raw("---\nname: a\ndescription: >-\n  *folded* text\n---\nb")), []);
  // outside a block scalar the same line is still an alias
  assert.ok(contentFlags(raw("---\nname: a\ndescription: d\nx:\n  * alias\n---\nb")).some((f) => /anchor, alias/.test(f)));
});

test("the parser reads the keys, in order, normalised", () => {
  const fm = parseFrontMatter('---\nName: a\n"Allowed_Tools": x\n# comment\ndescription: >\n  folded\n  text\n---\nbody\n');
  assert.deepEqual(fm.keys, ["name", "allowed-tools", "description"]);
  assert.deepEqual(fm.powers, ["allowed-tools"]);
  assert.deepEqual(fm.problems, []);
  assert.equal(parseFrontMatter("no front matter").present, false);
});

// item 7 ------------------------------------------------------------------------------------------------------

test("every format character and blank-rendering letter is hidden", () => {
  for (const c of ["\u00ad", "\u061c", "\u034f", "\u115f", "\u1160", "\u3164", "\u2800", "\uffa0", "\u206a", "\u206f", "\ufff9", "\ufffb", "\u200b", "\u202e", "\u2066", "\ufeff", "\u{e0041}", "\ufe0f", "\u180e", "\u17b4"]) {
    assert.ok(hasHidden(`a${c}b`), `U+${c.codePointAt(0).toString(16)} is flagged`);
    assert.ok(contentFlags({ kind: "learning", text: `visible${c} text` }).some((f) => /invisible/.test(f)), `U+${c.codePointAt(0).toString(16)}: contentFlags`);
    assert.match(markHidden(`a${c}b`), /\u27e6U\+/);
  }
  assert.equal(hasHidden("plain text, tab\tand é and 日本語 and emoji \u{1f600}"), false);
});
