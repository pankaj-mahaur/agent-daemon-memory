# Model and network calls

Read when: calling a model or another network service.

- Always set a timeout. Do not trust the library default without reading it.
- Keep partial results and mark them as partial.
- Validate what came back before using it, including a response with a success status.
- Have a fallback or a clear message ready for when the service is down.
- Do not pass the provider's raw error to the user. Log it and map it.
