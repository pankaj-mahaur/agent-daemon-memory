// The link tokens in item text, <<item:id>> and <<shipped:name>>. Pure.
const TOKEN = /<<(item|shipped):([a-z0-9-]+)>>/g;

/** Runs `onText` over each line that is not inside a code fence; fenced lines are left alone. */
function outsideFences(text, onText) {
  let fence = null;
  return String(text).split("\n").map((line) => {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) fence = null;
      return line;
    }
    if (mark) {
      fence = mark;
      return line;
    }
    return onText(line);
  }).join("\n");
}

/** The link tokens of an item's text, as [{ kind: "item" | "shipped", name }]. */
export function findTokens(text) {
  const out = [];
  outsideFences(text, (line) => {
    for (const [, kind, name] of line.matchAll(TOKEN)) out.push({ kind, name });
    return line;
  });
  return out;
}

/** `resolve.item(id, before)` and `resolve.shipped(name, before)` give the text for a token, `before` being its line up to there; no text is an error. */
export function resolveTokens(text, resolve) {
  return outsideFences(text, (line) => line.replace(TOKEN, (token, kind, name, at) => {
    const to = resolve[kind]?.(name, line.slice(0, at));
    if (!to) throw new Error(`${token} does not resolve`);
    return to;
  }));
}
