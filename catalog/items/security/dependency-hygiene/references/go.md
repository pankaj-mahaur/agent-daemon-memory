# Go

Read when: the project has a `go.mod` file.

- `go.mod` and `go.sum` are both committed. Go selects the minimum version that satisfies all requirements, so upgrades happen only when you ask.
- Modules have no install scripts.
- Audit from the module root:

```text
go install golang.org/x/vuln/cmd/govulncheck@latest
govulncheck ./...
```

- Upgrade one module with `go get module@version`, then run tests and the scan again.
