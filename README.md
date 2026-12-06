# AI Design Engine v0.1

A local-first Studio for exploring six employee-workspace design directions, comparing their structural decisions, choosing one, and exporting reusable design data. The deterministic demo runs without credentials or a backend. The engine has no React dependency.

## The `designit` command

`designit` packages the conversation-agent tools as one command that works from any project directory: it prepares the request, previews a bundle of proposals, validates it and checks its rendered quality. The studio is compiled once, and the command serves that build.

### Install

Use **Node.js 24 LTS**. Install from GitHub (distribution is from the repository, not from npm; `"private": true` keeps the package from being published by accident):

```sh
npm i -g github:DaverSoGT/designit
designit --version
```

The GitHub repository is currently **private**, so installing needs access to it (a GitHub account with permission, signed in for git over HTTPS or SSH). It also builds the studio and the command on install (the `prepare` script), which takes a minute.

The checks render pages in Chromium, which is not part of the package. Install it once, when you first need the checks:

```sh
designit install-browser
```

It downloads Chromium with the bundled Playwright. No other command installs anything, and a check that cannot find the browser stops and names this command.

### Commands

Every command except `install-browser` reads its input from stdin and writes one result to stdout. Errors go to stderr as `{"error": "..."}`. Exit codes: 0 success, 1 invalid input or a failed check, 2 usage error or the command could not run.

| Command                                                           | What it does                                                                                                                                         |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `designit request < context.json`                                 | Prints the questions still to ask (`issues`) or, once the context is complete, the request for the conversation agent.                               |
| `designit serve [--assets <dir>] < bundle.json`                   | Serves the preview on loopback and prints `{previewUrl, agentEndpoint, agentToken}`. Keep it running; stop it with Ctrl-C or SIGTERM.                |
| `designit check distinct [--assets <dir>] [--json] < bundle.json` | Renders the free documents and fails (exit 1) when two proposals look too alike or one is generic.                                                   |
| `designit check layout [--assets <dir>] [--json] < bundle.json`   | Renders the free documents at the two Use-view widths and fails (exit 1) on hard findings: tiny text, text crossing its container, overlapping text. |
| `designit validate < bundle.json`                                 | Validates the bundle and prints a one-line summary; exit 1 with the issue when it is invalid.                                                        |
| `designit install-browser`                                        | Downloads Chromium for the checks.                                                                                                                   |
| `designit --help`, `designit --version`                           | Usage and version.                                                                                                                                   |

```sh
designit request < context.json
designit validate < bundle.json
# Valid bundle: 9 proposals, 9 free documents, 9 concepts.
designit check distinct --assets ./assets --json < bundle.json
designit check layout --assets ./assets < bundle.json
designit serve --assets ./assets < bundle.json &
```

`--assets <dir>` is resolved against the working directory; free documents reference its files as `asset:<id>`.

### The session link and token

`serve` prints two secrets of different reach. The **preview link** (`previewUrl`, with `#<token>` after the address) is private to the person you are working with: open it in your own browser and share it only with them; whoever has it can use the session. The **agent token** (`agentToken`) is for the conversation agent that talks to `agentEndpoint`: never share it, never paste it in a message, a ticket or a log, and never put it in a link. The session binds loopback only, refuses other hosts, and ends when the process stops; tokens are not reused between sessions.

### Run it inside this repository

```sh
npm install        # also builds the studio and the command (prepare)
npm run designit -- validate < bundle.json
npm run designit -- serve < bundle.json
```

`npm run build:cli` rebuilds `dist-cli/designit.js` after a change; `npm run build` rebuilds the studio the session serves. The older `npm run check:distinct` and `npm run check:layout` scripts keep working and give the same results.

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
| Not included       | Persistence, migrations, MCP transport, arbitrary framework code generation, visual editor, login, collaboration, cloud or deployment.                                                                   |

## Code map

- `src/core/`: versioned Zod contracts, fixture, generation/diversity pipeline, evaluation and exports; framework-independent.
- `src/studio/`: React comparison UI and controlled preview renderers; scoped CSS and no model-provided executable code.
- `server/`: optional loopback HTTP API, bounded OpenAI adapter and versioned JSON prompt; the agent visual session.
- `src/cli/`: the `designit` command (subcommands, Chromium helper); `scripts/build-cli.mjs` bundles it into `dist-cli/designit.js`.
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
