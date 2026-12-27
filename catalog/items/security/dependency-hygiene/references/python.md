# Python

Read when: the project uses requirements files or another Python lock file.

- Pin with `==` in a lock or requirements file, with hashes.
- Install with hash checking, which needs every requirement and dependency pinned and hashed. Adding binary-only install avoids running build code from source packages:

```text
pip install --require-hashes --only-binary :all: -r requirements.txt
```

- Audit with `pip-audit -r requirements.txt` (a separate tool). Exit code 1 means known vulnerabilities were found.
- Auditing a requirements file can install from it, so do not audit a file you would not install.
