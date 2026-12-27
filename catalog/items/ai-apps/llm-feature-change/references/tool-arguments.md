# Tool arguments from a model

Read when: model output drives a function call or a write.

- Arguments are untrusted input. Validate at the boundary against a schema with types, enums, bounds and no extra fields.
- Vendor strict modes make arguments follow a supported subset of JSON Schema. They check shape, not meaning, and not every keyword is supported, so validate in your code too.
- With the Claude API, the strict guarantee applies when the stop reason is tool use. A refusal or a token limit can end a response early, so check the stop reason before parsing.
- OpenAI strict mode requires `additionalProperties` set to false and every property listed as required; express an optional field as nullable.
- Authorise against the signed-in user. An id in the arguments proves nothing about access.
- On failure, return an error the model can correct: which field, what was expected. Cap the correction rounds.
- Never execute first and validate after.
