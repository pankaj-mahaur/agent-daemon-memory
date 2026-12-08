// A stand-in `ad` on PATH: an older `ad hook …` entry counts as running only when `ad` resolves.
import fs from "node:fs";
import path from "node:path";

/** Writes executable `ad` and `agent-daemon` (.cmd on Windows) into dir/fake-ad-bin → env with that folder first on PATH. */
export function fakeAdEnv(dir, env = {}) {
  const bin = path.join(dir, "fake-ad-bin");
  fs.mkdirSync(bin, { recursive: true });
  for (const name of ["ad", "agent-daemon"]) {
    if (process.platform === "win32") fs.writeFileSync(path.join(bin, `${name}.cmd`), "@exit /b 0\r\n");
    else fs.writeFileSync(path.join(bin, name), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  }
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  return { ...env, [key]: `${bin}${path.delimiter}${process.env[key] ?? ""}` };
}
