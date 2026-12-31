// A learned sentence has to make sense without the conversation it came from (src/mistakes/stands-alone.mjs).

import { test } from "node:test";
import assert from "node:assert/strict";
import { lastingPart, standsAlone } from "../src/mistakes/stands-alone.mjs";

test("a rule or a fact that names its own subject stands alone", () => {
  for (const s of [
    "use pnpm, not npm", "use port 5433", "never commit to main", "we ship only on Tuesdays", "Keep replies under five lines", "our staging server is on port 8443",
    "always run the tests before you push", "I prefer early returns over nested ifs", "In this repo we write migrations by hand", "Never hardcode the port, read it from the PORT variable",
    "from now on answer in English", "hamesha tests chalao push karne se pehle", "har PR ke saath ek test likho", "agent ko chhota kaam hi diya karo", "main branch par seedha commit mat karo",
  ]) assert.ok(standsAlone(s), s);
  assert.ok(standsAlone("reply short", { why: "communication" }) && !standsAlone("reply short"), "how to answer may be two words");
});

test("a sentence that leans on the conversation does not", () => {
  for (const s of [
    "keep that in mind for next time", "do it in all three", "only the second one", "the /reports/ only", "update it the way we did before", "stop that for now", "yes, and also change the header",
    "it must never print them", "the server is down now, please check", "ab ye sab band karo", "isko kal karenge", "those things I mentioned also go into the page", "I'm here whenever you want to go on",
    "[Image #3] the title is not centred", "https://example.com/design this is the next page", "script.sh: line 40: node: command not found", "don't know what is wrong", "", null, "ok",
    `always ${"word ".repeat(40)}`,
  ]) assert.ok(!standsAlone(s), String(s));
});

test("the half that stands alone is taken", () => {
  assert.equal(lastingPart("refactor this, I prefer early returns over nested ifs"), "I prefer early returns over nested ifs");
  assert.equal(lastingPart("use pnpm, not npm"), "use pnpm, not npm");
  assert.equal(lastingPart("move that over there, and then the other one"), null);
});

test("long input costs no time", () => {
  for (const s of ["a ".repeat(30_000), "always ".repeat(10_000), "x".repeat(60_000), "it, use ".repeat(8_000), "mat ".repeat(15_000), "- ".repeat(30_000)]) {
    const t = performance.now();
    lastingPart(s, { why: "prohibition" });
    assert.ok(performance.now() - t < 200, `${s.slice(0, 8)}… ${Math.round(performance.now() - t)} ms`);
  }
});
