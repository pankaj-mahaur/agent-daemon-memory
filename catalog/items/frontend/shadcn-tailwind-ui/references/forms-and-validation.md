# Forms with a schema

Read when: you add a data form with shadcn components.

## Wiring

1. Check which form components the installed registry offers; they have changed between releases.
2. Define one schema and infer the value type from it.
3. Connect it to the form library with a resolver.
4. Give every field a default value, a visible label and an error message tied to the field.
5. Set the input type and `autocomplete`.
6. Show progress while submitting and block a second send.
7. Show server errors and keep what was typed.
8. Validate again on the server with the same or a stricter schema.
