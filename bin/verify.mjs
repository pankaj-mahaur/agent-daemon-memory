#!/usr/bin/env node
// The verify engine: node bin/verify.mjs run|plan|report [--budget agent|full] [--cwd <dir>] [--json]
// (The plugin runs it as server/verify.mjs; the npm package as `agent-daemon-memory verify`.)
import { verifyMain } from "../src/verify/cli.mjs";

process.exitCode = await verifyMain(process.argv.slice(2));
