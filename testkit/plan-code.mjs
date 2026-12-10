// Asserting that no approve code reaches a text. A code is `xxxxx-xxxxx` (lower-case hex), and a plan id (`p-<9 base36>-<5 hex>`) contains
// that shape whenever the last five characters of its time part happen to be hex (about 1 id in 60): so ids are taken out first, and a code
// must stand alone (not part of a longer word or dash run).
import assert from "node:assert/strict";

const PLAN_ID_IN_TEXT = /p-[0-9a-z]{9}-[0-9a-f]{5}/g;
const CODE_IN_TEXT = /(?<![0-9a-z-])[0-9a-f]{5}-[0-9a-f]{5}(?![0-9a-z-])/g;

/** The approve codes in `text`, plan ids left out. */
export const approveCodesIn = (text) => String(text).replace(PLAN_ID_IN_TEXT, "").match(CODE_IN_TEXT) ?? [];

export const assertNoApproveCode = (text, message) => assert.deepEqual(approveCodesIn(text), [], message);
