# AI Design Engine v0.1

A local-first Studio for exploring six employee-workspace design directions, comparing their structural decisions, choosing one, and exporting reusable design data. The deterministic demo runs without credentials or a backend. The engine has no React dependency.

## Conversation-first adaptive workspace

Open [the adaptive workspace](http://127.0.0.1:5173/?workspace=adaptive) after starting Studio. Enter your own project context, review its missing questions, and download a request for your conversation agent. Bring back its complete nine-direction JSON bundle to review and export. The workspace does not call the conversation model or require an API key. Try the fictional [shared workshop](http://127.0.0.1:5173/?workspace=adaptive&bundle=shared-workshop) and [reading archive](http://127.0.0.1:5173/?workspace=adaptive&bundle=reading-archive) artifacts. See the [adaptive guide](docs/adaptive-engine.md) for format, limits and review boundaries.

## Start here: legacy six-direction Studio

Use **Node.js 24 LTS** and npm (the available equivalent to the suggested pnpm setup).

```sh
npm install
npm run dev
```

Open **http://127.0.0.1:5173**. Choose **Load example**, then **Generate six proposals**. Use Desktop, Tablet or Mobile to change the preview canvas. Each direction has independent search, filters and a temporary employee form. Expand and select a proposal, then download its DesignSpec JSON, tokens JSON, CSS variables and selection manifest.

The six current directions are **Night Shift** (operational console), **The People Edit** (editorial report), **People Atlas** (people directory), **Status Flow** (employment-state board), **Workforce Signal** (data-derived analytics), and **Record Room** (master–detail inspector). They share twelve fictional records and validated actions, not one repeated layout. See the [direction and interaction guide](docs/studio.md).

Use **Open preview** for an unclipped full-viewport view. The Studio intentionally frames a full-size canvas: a desktop preview can scroll inside its frame on a narrow Studio window. The page itself should not acquire accidental horizontal overflow. Added employee records and selections are session-only; reloading clears them.

## Check and build

```sh
npm run typecheck
npm run test -- --run
npm run build
npm run format:check

# First browser setup (downloads Chromium):
npx playwright install chromium
npm run test:e2e
```

`npm run preview` serves the production build on loopback. Playwright starts its own development server on port 5173. To preserve an already-running Studio from this checkout, opt in explicitly with `PLAYWRIGHT_REUSE_SERVER=1 npm run test:e2e`; otherwise stop your existing `npm run dev` first. Tests use fictional records and mocked provider responses, never paid requests. Browser artifacts are ignored by Git under `reports/`.

## Optional real AI

Run the backend in another terminal, supplying server-only variables securely:

```sh
OPENAI_API_KEY=... OPENAI_MODEL=... npm run dev:server
```

Choose **Real provider** in Studio. Use a model available to your account that supports OpenAI Chat Completions JSON object mode. No model or API key is assumed. The backend binds `127.0.0.1:4318`; Vite proxies `/api` locally. Do not put secrets in `VITE_` variables, source code, exports or commits. Configuration is documented here rather than supplied as an `.env` file, as explicitly agreed for this environment. Real requests may incur provider charges.

See [provider setup and limits](docs/provider.md).

## What is real, simulated and pending

| Category           | v0.1 behavior                                                                                                                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Implemented        | Runtime-validated contracts, six controlled structural renderer families, interactive previews, weighted comparisons, token contrast checks, selection and four downloads.                               |
| Deterministic demo | Six curated specifications, rotated by seed. These are data, not generated code and not evidence of novel AI creativity. The preview fixture remains employee administration even if you edit the brief. |
| Optional AI        | One server-side OpenAI adapter with validated JSON, bounded calls, response size and timeouts. No real credentials or paid model execution were used in development.                                     |
| Heuristics         | Declared fingerprint similarity and token contrast are explainable checks, not creativity measurements or WCAG certification. Human assessment is still necessary.                                       |
| Verification       | See [verification report](docs/evaluation.md) for observed results, initial failures and outstanding limitations.                                                                                        |
| Not included       | Persistence, migrations, MCP/CLI transport, arbitrary framework code generation, visual editor, login, collaboration, cloud or deployment.                                                               |

## Code map

- `src/core/`: versioned Zod contracts, fixture, generation/diversity pipeline, evaluation and exports; framework-independent.
- `src/studio/`: React comparison UI and controlled preview renderers; scoped CSS and no model-provided executable code.
- `server/`: optional loopback HTTP API, bounded OpenAI adapter and versioned JSON prompt.
- `tests/core/`, `tests/studio/`, `tests/server/`: deterministic unit/rendering/HTTP tests.
- `tests/e2e/`: Playwright user journeys and rendered checks.
- `examples/employee-admin/`: fixture guidance.
- `odd/tasks/ai-design-engine.md`: original v0.1 requirement and progress record.
- `odd/tasks/perceptual-directions.md`: six-direction redesign, compatibility and verification record.
- `design/perceptual-directions/`: self-contained reference artboards and their canvas manifest.

## Engine API

```ts
import { employeeBrief, generateDemo, exportDesignArtifacts } from "./src/core";

const result = await generateDemo(employeeBrief, "repeatable-seed");
if (!result.diversity.ok) throw new Error(result.diversity.errors.join("; "));
const artifacts = exportDesignArtifacts(result.specs[0], {
  revision: 1,
  selectedAt: new Date().toISOString(),
});
// artifacts.specJson, tokensJson, css, manifestJson
```

`DesignProvider.generate(request): Promise<unknown>` is the provider boundary; use `generateDesigns(brief, {seed, provider})` for another implementation. All candidates are validated. The pipeline returns UX assumptions, rejected candidates, pairwise comparisons, stage timings and evaluations. It requires six accepted designs and at least four structural families, and retries once with explicit constraints. Exports use DTCG-style `$type`/`$value` conventions without claiming full standard conformance.

Read [architecture](docs/architecture.md), [stack ADR](docs/adr-001-stack.md), [Studio guide](docs/studio.md) and the advisory [UI/UX manual](docs/ui-ux-manual.md) for tradeoffs, extension points and design guidance.
