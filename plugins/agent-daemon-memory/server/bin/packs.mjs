#!/usr/bin/env node
// The packs' switches and status: node bin/packs.mjs status|off|config
// (The plugin runs it as server/packs.mjs; the npm package as `agent-daemon-memory packs`.)
import { packsMain } from "../src/packs/cli.mjs";

process.exitCode = await packsMain(process.argv.slice(2));
