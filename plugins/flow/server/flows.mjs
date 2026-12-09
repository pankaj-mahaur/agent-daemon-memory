#!/usr/bin/env node
// agent-daemon-memory flows: the plugin's server entry (built by scripts/build-host-packages.mjs).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./src/flows/server.mjs";
process.exitCode = await main(process.argv.slice(2), { serverDir: path.dirname(fileURLToPath(import.meta.url)) });
