# AI Design Engine — core milestone

The framework-independent engine validates a brief, runs six deterministic employee-design alternatives through a diversity heuristic, evaluates token contrast, and exports a selected specification. Studio and the optional local service are **not implemented yet**; this is not an end-to-end UI release.

## Quickstart

Requires Node 24 LTS and npm. From the project root:

```sh
npm install
npm run test -- --run tests/core
npm run typecheck
```

Once the independently developed Studio is integrated, `npm run dev` starts Vite on `127.0.0.1`, and `npm run build` typechecks and builds it. `npm run test:e2e` requires the future Playwright tests and browser installation. `npm run dev:server` targets the future `server/index.ts` and is not yet usable. Do not put credentials in browser code; no credential is needed for demo generation.

## Core API

```ts
import { employeeBrief, generateDemo, exportDesignArtifacts } from './src/core';

const result = await generateDemo(employeeBrief, 'repeatable-seed');
if (!result.diversity.ok) throw new Error(result.diversity.errors.join('; '));
const selected = result.specs[0]!;
const files = exportDesignArtifacts(selected, {
  revision: 1,
  selectedAt: new Date().toISOString(),
});
// files.specJson, files.tokensJson, files.css, files.manifestJson
```

A provider implements `DesignProvider.generate(request): Promise<unknown>`. Use `generateDesigns(brief, { seed, provider })`; all returned candidates are validated. The request includes the brief, UX analysis, seed, count and retry constraints. Providers must bound their own I/O, timeouts and secrets; the core retries at most once. The result exposes accepted specs, rejected candidates, pairwise comparisons, errors, evaluations and stage timings. Always check `diversity.ok` before presenting a set as complete.

See [architecture](docs/architecture.md) for the complete data contract and limitations and [ADR](docs/adr-001-stack.md) for stack decisions. The example fixture is exported from `src/core/fixtures.ts`; `examples/employee-admin/` points to it.

## Status

- **Real:** bounded Zod contracts, deterministic prebuilt demo, heuristic duplicate rejection/retry, token contrast, pure exports and focused unit tests.
- **Simulated:** demo alternatives are curated data, not AI-generated; diversity scores are heuristics.
- **Pending:** React previews, rendered accessibility and responsive checks, selection UI, local provider/service, persistence, Playwright journeys and screenshots. `npm run dev`, `build`, `dev:server`, and `test:e2e` are integration targets, not claims that those components already exist.
