# Build symptoms

Read when: you have the first error text of a failing build, install or type check.

| Symptom | Likely cause | Fix |
|---|---|---|
| "compiled against a different Node.js version", or a `NODE_MODULE_VERSION` mismatch | native module built for another runtime version | rebuild that module (`npm rebuild <name>`), or return to the pinned runtime |
| a prebuilt binary fails to load or crashes in a small Linux container | it was built for glibc and the image uses musl | use a glibc image, or a package with a musl build |
| a platform-specific package is missing | `node_modules` copied between operating systems | reinstall on the machine that runs it |
| clean install refuses: lockfile and manifest disagree | the manifest changed without the lockfile | update the lockfile with the pinned package manager and commit both |
| lockfile rewritten on every install | people use different package manager versions | pin it in the manifest (`packageManager`) |
| file not found on Linux, fine on Windows or macOS | import path differs only in letter case | match the file's real name |
| access denied or file busy while installing on Windows | a running dev server or editor holds the file | stop the process you started, then retry |
| odd framework config error in one terminal only | a variable injected by an editor or extension | compare environments, unset it for that shell |
| generated types look garbled or out of date | stale generated output | move it aside and regenerate |
| script fails on the first line on Linux | Windows line endings in the script | convert it to LF |
| install fails on peer dependency conflicts that used to pass | the resolver settings or major versions changed | read which two ranges conflict; align them before forcing anything |
