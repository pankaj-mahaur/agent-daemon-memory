// agent-daemon-memory's memory report for host plugins (built by scripts/build-host-packages.mjs).
import { reportMain } from "./src/memory/report.mjs";
process.exitCode = await reportMain(process.argv.slice(2));
