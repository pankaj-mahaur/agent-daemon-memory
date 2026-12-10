// Asserting that no approve code reaches a text. A code is `xxxxx-xxxxx` (hex), and a plan id (`p-<9 base36>-<5 hex>`) contains that shape
// whenever the last five characters of its time part happen to be hex (about 1 id in 60): so ids are taken out first, and then the plain,
// unanchored pattern runs, so a code glued to a prefix or suffix (`approve-abcde-12345`, `code_abcde-12345`, `\nabcde-12345`, one right
// after an id) is still found.
import assert from "node:assert/strict";

const PLAN_ID_IN_TEXT = /(?<![0-9a-z])p-[0-9a-z]{9}-[0-9a-f]{5}/gi;
const CODE_IN_TEXT = /[0-9a-f]{5}-[0-9a-f]{5}/gi;

/** The approve codes in `text`, plan ids left out. */
export const approveCodesIn = (text) => String(text).replace(PLAN_ID_IN_TEXT, "").match(CODE_IN_TEXT) ?? [];

export const assertNoApproveCode = (text, message) => assert.deepEqual(approveCodesIn(text), [], message);
