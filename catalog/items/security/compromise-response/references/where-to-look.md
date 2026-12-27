# Where to look

Read when: hunting for what an intruder left behind. Look and list first; change nothing yet.

| Place | What is suspicious |
|---|---|
| Scheduled jobs (cron, timers, Task Scheduler) | entries you did not make, commands that download and run |
| Services and startup items | new names, binaries in temp or user folders |
| Users and groups | new accounts, new administrators |
| SSH authorized_keys, for every user | keys you cannot name |
| Shell profiles and login scripts | added lines that fetch or launch something |
| Web root and upload folders | script files where only data belongs, recent changes |
| Application database | new admin users, injected script in content |
| Listening ports and outbound connections | unknown processes, unknown destinations |
| Browser extensions and saved sessions | extensions you did not add |
| CI settings and repository | new secrets, webhooks, workflow edits, unfamiliar commits |
| Firewall, DNS and security tool settings | new rules, changed records, exclusions added |
| Logs | gaps, cleared history, logins at odd times or from new places |

Compare against something known good where you can: the repository, a fresh image, or a backup from before the first sign. A compromised system can lie about itself, so the same check from outside (provider console, mounted disk snapshot) is stronger.
