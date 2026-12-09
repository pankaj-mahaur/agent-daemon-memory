// Real Go and Rust through the verify command line (split out of verify-langs.test.mjs).
import { after } from "node:test";
import { cleanup } from "../testkit/verify-fixtures.mjs";
import { realCliTest } from "../testkit/verify-real-toolchains.mjs";

after(cleanup);
realCliTest();
