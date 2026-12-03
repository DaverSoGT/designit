# Optional OpenAI provider

The deterministic demo is entirely client-side and needs neither this service nor credentials. To enable real generation, supply both variables in the server process environment (replace the placeholders securely; never commit or share a key):

```sh
OPENAI_API_KEY=... OPENAI_MODEL=... npm run dev:server
```

`OPENAI_API_KEY` is an OpenAI API key; `OPENAI_MODEL` is the exact model identifier for a model available to your account that supports Chat Completions JSON object mode. The model has no built-in default; letters, digits, `.`, `_` and `-` are allowed (up to 128 characters). There is no base URL setting: requests go only to `https://api.openai.com/v1/chat/completions`. No environment file is loaded automatically. Do not use a `VITE_` variable for secrets. Paid requests may incur charges; use the demo to avoid network access.

The service binds `127.0.0.1:4318`. `GET /api/status` returns exactly `{configured, provider, model}`; configured requires both valid model and key. `POST /api/generate` accepts JSON `{brief, seed}` matching the core ProjectBrief schema and a seed of at most 128 characters. A successful response is the core GenerationResult, including stage durations and `diversity.attempts` (model-call count). Failure responses are `{error: string}`. Provider failures are sanitized; neither upstream bodies nor prompts are logged or returned.

Only localhost/127.0.0.1 Host headers and the Studio origins `http://127.0.0.1:5173` and `http://localhost:5173` are accepted; origin-less clients must still meet Host and JSON content-type requirements. This is a local development service, not authentication against hostile local processes. Two concurrent requests are allowed. Request bodies are limited to 128 KiB and ten seconds, provider responses to 256 KiB and 30 seconds per call. The core makes at most two provider calls, including diversity retries; the adapter does not retry. Aborted clients do not cancel an already-running pipeline; the provider timeout bounds its lifetime.

Prompt `server/prompts/v1/generation.json` is versioned and includes compact criteria curated from the [UI/UX manual](ui-ux-manual.md), not a runtime read of the full manual. The model selects relevant guidance for the brief and plans differences within the existing templates; see [generation guidance](generation-guidance.md) for provenance and limitations. External references are not browsed during generation. The request also contains JSON Schema generated from the version 1.0 DesignSpec envelope; runtime Zod validation additionally enforces refinements such as unique regions and matching fingerprints. Model output is untrusted structured data, never executable HTML, CSS or JS. The core validates and evaluates it again; model judgments and automated checks are not usability or accessibility proof. No server persistence or telemetry is used. Tests use mock fetch and do not need credentials.
