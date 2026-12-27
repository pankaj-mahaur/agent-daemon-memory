# Layouts by language

Read when: you need folder layout and boundary enforcement for a language.

Per feature, not per layer for the whole program:

```text
orders/
  domain/       entities and rules
  application/  use cases and ports
  adapters/     http, database, vendors
main            composition root
```

| Language | A port is | Enforce the boundary with |
|---|---|---|
| TypeScript | an `interface` or function type | a lint rule restricting imports in `domain` and `application` |
| Java, Kotlin | an `interface` | separate build modules, or an architecture test such as ArchUnit |
| Go | a small interface declared by the package that uses it | a lint rule or test over the package's import list that fails when `domain` or `application` imports an adapter, driver or framework; `internal/` only hides code from outside |
| Python | a `typing.Protocol`; adapters are passed to the constructor and wired in one entry module | an import-lint rule or a test |
| C# | an `interface`; adapters are registered at program startup | domain and application projects with no reference to infrastructure |

In TypeScript, interfaces vanish at run time, so pass adapters into constructors or factory functions; a container that looks up by interface needs explicit tokens.
