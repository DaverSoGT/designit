# Local agent visual session (T1)

This is an opt-in, ephemeral local tool for the conversation agent, not a provider or part of the normal dev/build server. It does not call a model. From the project root the agent can run:

```sh
./node_modules/.bin/tsx scripts/agent-visual-session.ts request < context.json
./node_modules/.bin/tsx scripts/agent-visual-session.ts serve < bundle.json
```

These redirects illustrate stdin; the agent can pipe JSON directly and need not ask the person to edit JSON. `request` takes the existing adaptive context and prints `{issues, request}`: required context keys must be present, with unanswered text fields as empty strings and unanswered list fields as empty arrays; those empty values produce questions in `issues` and `request: null`. Omitting a required key is invalid input, not a request for a question. Otherwise `request` contains the brief, guidance, expected proposal counts and schema. The agent produces a complete bundle using that request. `serve` validates it before binding and prints one JSON line: `{previewUrl, agentEndpoint, agentToken}`. Give only `previewUrl` to the person; retain the agent token privately. Keep the process running; SIGINT/SIGTERM closes it and destroys the session. It binds 127.0.0.1 on an OS-selected port. Each session uses its own OS-temporary Vite cache, removed on normal shutdown or startup failure; it does not replace the project's ordinary Vite cache. Abrupt termination may leave the temporary directory behind. Input is limited to 1 MiB UTF-8; invalid input produces JSON `{error}` on stderr and a nonzero exit, with no startup line.

## Browser integration contract for T2

The preview is `http://127.0.0.1:<port>/?agentVisual=1#<browserToken>`. T1 does **not** add browser UI; T2 should recognize that exact query, read the fragment locally, avoid transmitting it in URLs or logging it, and use `Authorization: Bearer <browserToken>` for these same-origin requests. The fragment is a capability: do not send it to third parties. Browser writes require `Origin` equal to the preview origin and `Content-Type: application/json`.

- `GET /__agent_visual/snapshot` returns `{bundle, selectedId, version}`. Initially `selectedId` is null and version is 0.
- `POST /__agent_visual/choose` with `{id, version}` chooses an existing proposal and returns `{selectedId, version}`. Every successful choice, including choosing the same id again, increments version. There is no automatic selection.

## Agent protocol

Use `Authorization: Bearer <agentToken>` against `agentEndpoint`. Never put this token in the browser URL, page, or browser requests.

- `GET /status` returns only `{selectedId, version}`, never the bundle or conversation.
- `POST /replace` with JSON `{id, version, bundle}` validates the complete candidate with `importAdaptiveBundle`, then substitutes only its proposal with the selected id into the existing bundle. It validates the resulting complete bundle too. Other proposals and the original brief remain unchanged, even if different in the candidate. Success returns `{selectedId, version}` with version incremented. The id must still be selected and version must match. Re-selection, including A → B → A or A → A, invalidates outstanding edits.

Both POSTs accept bounded JSON (1 MiB plus 4096 bytes envelope). Browser and agent capabilities are separate. Responses are JSON, no-store, and have no CORS grant. Unknown endpoints return 404, wrong capability 401, wrong method 405, bad host/origin 403, wrong content type 415, malformed/oversized input or invalid bundle/id 400, and stale version or selection 409. Errors have shape `{error: string}`; failures do not mutate state. Read current status/snapshot and retry deliberately after conflicts. Host and peer must be loopback. The capability is a local bearer secret, not protection against a compromised local user or browser extension.

## Free-mode proposals

A proposal in the bundle may carry an optional `free` object (a model-authored HTML/CSS/JS document plus a manifest of local assets; see `docs/adaptive-engine.md`). The structured fields stay required (`tradeoff` only for exploratory proposals, as before) and remain the source of truth for copy and Review. Structured proposals stay escaped data. Any renderer of a free document must render it only inside an isolated sandbox (iframe with `allow-scripts` and without `allow-same-origin`, no network, no access to the tool or its tokens), never in the tool's origin. The bundle carries only the asset manifest (id, media type, provenance, declared bytes), not the bytes, which stay under the 1 MiB bundle cap. Serving and rendering free documents are separate work from this contract; until a consumer implements them, a free proposal is validated and stored but shown through its structured spec.
