# Stack signals

Read when: the short table does not name the stack, or you need the frameworks and tools a project is built with before picking its commands.

Name a stack on one strong signal (a manifest, dependency or config file) or two different weak ones (extensions, folder names, words in docs). For a plain file type, such as HTML, CSS, shell or Markdown, several such files are enough.

| Area | Strong signals | Weak signals |
|---|---|---|
| web | a web framework, React, Next.js, Astro, Tailwind or GSAP as a dependency or config file | `.html`, `.css`, `index.html` |
| TypeScript, JavaScript | `tsconfig.json`, `jsconfig.json`, a typescript dependency | `.ts`, `.js`, `.mjs`, `.nvmrc` |
| mobile | a React Native or Expo dependency, `eas.json`, `Podfile`, `AndroidManifest.xml` | `ios/`, `android/`, `.swift`, `.kt` |
| other languages | `composer.json` (PHP), `.csproj` (.NET), `Gemfile` (Ruby) | `.php`, `.py`, `.go`, `.sh`, `.ps1` |
| backend libraries | Django REST, Zod, Prisma, MCP or i18n dependencies | `prisma/`, `locales/`, OpenAPI wording |
| databases | a Postgres, SQLite, MariaDB or Redis driver or client | database files, mentions in docs |
| delivery | `Dockerfile`, a compose file, a pm2 config, a CI config folder, a lock file | `bin/`, `.bat`, `.cmd`, SSH or `gh` commands in docs |
| test tools | a Playwright or pytest config or dependency, `conftest.py` | test folders |
| media | an ffmpeg library, a Remotion config or dependency | ffmpeg wording |

State each stack with the file that shows it.
