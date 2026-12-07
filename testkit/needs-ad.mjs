// Some tests drive ad itself (ad init, ad's CLI, the engine ad pins). Agent-Daemon runs
// them; in this repository, where ad's CLI isn't present, they skip.
import fs from "node:fs";

export const NEEDS_AD = fs.existsSync(new URL("../src/cli.mjs", import.meta.url)) ? false : "needs Agent-Daemon's ad CLI: runs in Agent-Daemon";
