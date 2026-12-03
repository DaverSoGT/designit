# Free-mode browser fixtures

Free documents for `tests/e2e/agent-visual-free.spec.ts`. The spec combines them with `design/generated/shared-workshop/bundle.json` and the assets in `tests/fixtures/free-assets/`.

- `free-main.html`: styled, interactive document using `asset:hero` (PNG) and `asset:grain` (SVG). Its script also tries, from inside the sandbox, to reach the parent page, the tool's storage, the network, popups and navigation, and records what happened in `window.__probe`.
- `free-revised.html`: replacement text for the refetch test.
- `free-broken.html`: references an asset whose file is never written (the session answers 422).
- `free-plain.html`: no assets.
