// Real Gradle toolchain on its tiny fixture project (split out of verify-langs.test.mjs so each
// real build runs in its own file and process). Skips cleanly when the toolchain is missing.
import { after } from "node:test";
import { cleanup } from "../testkit/verify-fixtures.mjs";
import { realToolchainTest } from "../testkit/verify-real-toolchains.mjs";

after(cleanup);
realToolchainTest("Gradle");
