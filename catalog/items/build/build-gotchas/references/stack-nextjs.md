# Next.js notes

Read when: the app is built with Next.js.

- A workspace package that ships TypeScript source may need to be named in `transpilePackages` in the Next config.
- Import suffix handling differs between bundlers and releases. Check which bundler your build uses before copying a fix.
- Creating clients on first use also keeps page data collection during the build from needing secrets.
- If `next build` fails in an editor terminal but not in a clean shell, check for `__NEXT_PRIVATE_STANDALONE_CONFIG`. A terminal can inherit it from the editor; unset it and build again.
- Run one production build at a time when memory is tight, and confirm which build a running server is serving before trusting a check against it.
