# GitLab Runner

Read when: the failing job runs on a GitLab Runner with the shell executor.

Checked in the GitLab Runner documentation on 2026-12-24.

- The shell executor starts Bash as a login shell, so profile files run during the job. A job that fails while preparing the environment often has a `.bash_logout` in the runner user's home that clears the console.
- Test as the runner's user with a login shell, not as yourself.
- Settings live in `config.toml`; its `environment` list under a runner adds or replaces job variables.
- The debug trace prints every variable, secrets included. Leave it off on shared logs.
