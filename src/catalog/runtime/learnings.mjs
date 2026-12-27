// The lessons of a `learning` item as the file `learnings import` reads: every note lands in the
// user's review there, never accepted. Pure. The limits restate memory/learnings-file.mjs, which
// loads the database; a test holds the two equal.
export const IMPORT_LIMITS = Object.freeze({ bytes: 2 * 1024 * 1024, notes: 500, chars: 2000 });
export const CATEGORIES = Object.freeze(["correction", "pattern", "gotcha", "tool", "preference", "fact"]);

const COLUMNS = "When|Symptom|Cause|Fix|Not when";
const cells = (line) => line.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
const sentence = (text) => text.replace(/\.+$/, "");

/** One note per row of the lessons table, else per bullet, else the whole text. Words are kept as written. */
export function notesOf(body) {
  const lessons = body.split(/^## /m).find((s) => s.startsWith("Lessons")) ?? body;
  const lines = lessons.split("\n").map((l) => l.trim());
  const rows = lines.filter((l) => l.startsWith("|")).map(cells);
  const head = rows.findIndex((r) => r.join("|") === COLUMNS);
  if (head >= 0) {
    return rows.slice(head + 2).map((row) => {
      const [when, symptom, cause, fix, notWhen] = row.map(sentence);
      return `${when}: ${symptom}. Cause: ${cause}. Fix: ${fix}. Not when: ${notWhen}.`;
    });
  }
  const bullets = lines.filter((l) => /^[-*] /.test(l)).map((l) => l.slice(2).trim());
  return bullets.length ? bullets : [body.replace(/\s+/g, " ").trim()];
}

/** The file's text. One note over a limit would have the whole file refused, so it is kept inside them. */
export function outboxText(body) {
  const notes = notesOf(body).slice(0, IMPORT_LIMITS.notes).map((text) => ({ text: text.slice(0, IMPORT_LIMITS.chars), category: "gotcha", scope: "project" }));
  // No date, so the same item always gives the same bytes.
  const file = () => `${JSON.stringify({ format: "agent-daemon-learnings", version: 1, notes }, null, 2)}\n`;
  let text = file();
  while (notes.length && Buffer.byteLength(text) > IMPORT_LIMITS.bytes) {
    notes.pop();
    text = file();
  }
  return text;
}
