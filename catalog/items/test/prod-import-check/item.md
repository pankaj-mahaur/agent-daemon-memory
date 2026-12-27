---
name: prod-import-check
description: "Use when a JavaScript app works on your machine but the deployed server cannot find a module. One read-only script lists source imports that are not runtime dependencies."
---
# Missing module in production check

A development install has every package, so an import of a dev-only one passes locally and in tests, then fails where dev dependencies are left out. This read-only check lists such imports.

## Script

Save outside the source folder as `check-imports.cjs`.

```js
const fs = require('node:fs')
const path = require('node:path')
const { builtinModules } = require('node:module')
const [src = 'src', manifest = 'package.json'] = process.argv.slice(2)
const pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'))
const ok = new Set([pkg.name, ...builtinModules, ...Object.keys({ ...pkg.dependencies,
  ...pkg.peerDependencies, ...pkg.optionalDependencies })])
const spec = /(?:\bfrom\s*|\b(?:import|require(?:\.resolve)?)\s*\(?\s*(?:\/\*[\s\S]*?\*\/\s*)*)['"]([^'"\n]+)['"]/g
const typeOnly = /^\s*(?:import|export)\s+type\s+(?:\{[^}]*\}|\*(?:\s+as\s+[\w$]+)?|(?!from\b)[\w$]+)\s+from\s*['"][^'"]+['"]/gm
const bad = []
let files = 0
for (const name of fs.readdirSync(src, { recursive: true })) {
  if (!/\.([cm]?[jt]sx?|vue|svelte|astro)$/.test(name) || /node_modules|__tests__|\.(test|spec)\.|\.d\.ts$/.test(name)) continue
  files++
  const code = fs.readFileSync(path.join(src, name), 'utf8').replace(typeOnly, '')
  for (const [, s] of code.matchAll(spec)) {
    if (/^([./#]|node:)/.test(s)) continue
    const dep = s.split('/').slice(0, s.startsWith('@') ? 2 : 1).join('/')
    if (!ok.has(dep)) bad.push(name + ': ' + s)
  }
}
if (!files) console.log('no source files found in ' + src + ': nothing was checked')
else console.log((bad.join('\n') || 'all bare imports are runtime dependencies') + '\nfiles scanned: ' + files)
process.exitCode = !files ? 2 : bad.length ? 1 : 0
```

## Run

Arguments are the source folder and the manifest. In a workspace, run it once per package with that package's own manifest.

```text
node check-imports.cjs src package.json
```

Exit code 1 means at least one line to look at; 2 means no file was scanned, so check the folder. Compare the scanned count with what you expect.

## Reading a hit

| Hit | Meaning and fix |
|---|---|
| listed under devDependencies | move it to dependencies with your package manager |
| not listed at all | it arrives through another package; add it |
| a path alias or virtual module such as `@/lib` or `astro:content` | not a package; ignore that prefix in the script |
| a build-time only file | it does not ship; move it out of the source folder |
| text inside a comment or string | false positive of the pattern |

## What it cannot see

- A name built at run time, such as `require(name)`. Search for those calls by hand.
- Packages named only in config files, script commands or plugin lists.
- An inline `type` marker inside the braces is still counted.
- If a bundler packs everything into the output, a dev dependency is correct for bundled code. Check what the bundler leaves external.

The final proof is a clean install without dev dependencies, on a disposable copy, followed by starting the app.
