// packs-2 P0.1a: the route sets must not change when the dispatcher goes step-driven. test/golden/routes-sets.json was written
// on the commit before the refactor. A pack adding a row changes it on purpose, in its own commit (AD_UPDATE_GOLDEN=1).

import { test } from "node:test";
import assert from "node:assert/strict";
import { AD_STEPS, ALWAYS_STEPS, EVENTS, OWN_ONLY_STEPS, ROUTES, WRAPUP_STEPS, routesFor } from "../src/hooks/routes.mjs";
import { adEventOf } from "../src/memory-install/adopt.mjs";
import { assertGolden } from "../testkit/golden.mjs";

const sorted = (xs) => [...xs].sort();
const everyStep = () => [...new Set([...ROUTES.flatMap((r) => [...r.steps, ...Object.keys(r.stepMatchers ?? {})]), ...AD_STEPS, ...WRAPUP_STEPS])].sort();

test("routes-set-equality: ROUTES, EVENTS, OWN_ONLY_STEPS and adEventOf are what they were", () => {
  const adEvent = {};
  for (const step of everyStep()) for (const hostEvent of [...new Set(ROUTES.map((r) => r.hostEvent)), "NoSuchEvent"]) adEvent[`${step} @ ${hostEvent}`] = adEventOf(step, hostEvent);
  const routed = {};
  for (const host of ["claude", "codex"]) routed[host] = routesFor(everyStep(), host);
  assertGolden(
    "routes-sets.json",
    JSON.stringify({ EVENTS: sorted(EVENTS), OWN_ONLY_STEPS: sorted(OWN_ONLY_STEPS), WRAPUP_STEPS: sorted(WRAPUP_STEPS), AD_STEPS: sorted(AD_STEPS), ALWAYS_STEPS, ROUTES, adEvent, routed }, null, 1),
  );
});

test("routes-set-equality: the sets are frozen and OWN_ONLY_STEPS keeps every step only this package's own entries run", () => {
  assert.ok(Object.isFrozen(ROUTES) && Object.isFrozen(EVENTS) && Object.isFrozen(OWN_ONLY_STEPS));
  assert.deepEqual(sorted(OWN_ONLY_STEPS), sorted(["handoff-draft", "wrapup-mark", "wrapup-snapshot", "verify-guard", "verify-recorder", "skill-log"]));
});
