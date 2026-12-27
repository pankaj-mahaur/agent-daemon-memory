# Node gates

Read when: the project is Node and you print the commit and CI setup.

Tool setup checked against the husky and lint-staged docs, 2026-12. Examples use npm; swap in the {package manager} you detected.

## Commit gate

```text
npm install --save-dev husky lint-staged
npm install --save-dev --save-exact prettier
npx husky init
```

pnpm uses `pnpm exec husky init`, bun uses `bunx husky init`. For yarn, follow the husky page's yarn notes. `husky init` creates `.husky/pre-commit` and adds a `prepare` script, which installs the hooks in fresh clones.

Replace the content of `.husky/pre-commit`, keeping only scripts that exist:

```text
npx lint-staged
npm run types
npm run test:related
```

The last two lines stand for your type-check script and a quick or related-files test script. Use the project's own names for them, and drop a line when there is no such script: the full suite belongs in CI.

In `package.json`, unless a lint-staged config already exists:

```text
"lint-staged": { "*": "prettier --ignore-unknown --write" }
```

With a linter (ESLint shown), use this instead. The two globs must not match the same file, because lint-staged runs globs at the same time; the list runs in order:

```text
"lint-staged": {
  "*.{js,jsx,ts,tsx}": ["eslint --fix", "prettier --write"],
  "!(*.{js,jsx,ts,tsx})": "prettier --ignore-unknown --write"
}
```

lint-staged adds the changes to the commit. Create `.prettierrc` only if the project has no formatter config.

## CI

Install from the lockfile (`npm ci`), then run `prettier --check .`, the linter, the type check and the full tests. Stop at the first failure.

## Trial

Stage a file with a type error on a throwaway branch and commit: the commit must be refused. Remove the file afterwards.
