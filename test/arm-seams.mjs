// Test-only: arms the gate stand-ins (src/memory/gate-env.mjs) in this test process.
// Imported by the test files that inject isTTY / ancestry / dialog. Not shipped.
import { armTestSeams } from "../src/memory/gate-env.mjs";

if (process.env.NODE_TEST_CONTEXT) armTestSeams();
