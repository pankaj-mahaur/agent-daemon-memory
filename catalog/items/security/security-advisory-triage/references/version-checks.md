# Version checks

Read when: you need commands for packages or container images.

Run these where the thing actually runs, not only on your machine. A missing tool means "unknown", not "not affected".

## Packages

| Ecosystem | Which copies are installed | Known advisories |
|---|---|---|
| npm | `npm ls <name> --all` | `npm audit` |
| Python | `python -m pip show <name>` in each environment | `pip-audit` (separate tool) |
| Debian, Ubuntu | `dpkg -s <package>` | the distribution's security tracker |
| Red Hat family | `rpm -q <package>` | the distribution's security tracker |

For system packages, compare the full installed version string, including the distribution's suffix, with the fixed version in its tracker.

## Containers

- Images behind running containers: `docker ps`, then `docker inspect` on the container with a format option that prints only the `.Image` field (the image id). The unfiltered output also shows the container's environment values, secrets included.
- Image digests: `docker image ls --digests`.
- Scan an image: `trivy image <image>` or `grype <image>`.
- Read the version inside the running container with the program's own version flag.

## Traps

- Scanners miss software copied in by hand or built from source. Search the filesystem for the binary too.
- A clean scan covers only what the scanner's database knows today. A fresh advisory may not be in it yet.
- A pulled image changes nothing until the containers are recreated.
