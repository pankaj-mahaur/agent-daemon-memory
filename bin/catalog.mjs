#!/usr/bin/env node
// The catalog's commands (nothing installs): node bin/catalog.mjs help
// (The plugin carries it as server/catalog.mjs; a person types `agent-daemon-memory catalog`.)
import { catalogMain } from "../src/packs/catalog/cli.mjs";

process.exitCode = await catalogMain(process.argv.slice(2));
