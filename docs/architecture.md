# Core architecture and integration contract

The core is pure TypeScript and has no dependency on a UI or server. Consumers render controlled components from structured data; model output is never executed. `src/core/index.ts` is the public barrel.

## Flow and ownership

1. `validateBrief(unknown)` parses a versioned `ProjectBrief`; invalid input throws a Zod error.
2. `analyzeUX(brief)` produces a bounded, deterministic `UXAnalysis`, not a claim of user research.
3. `generateDesigns(brief, { seed, provider })` asks a `DesignProvider` for up to six usable specs. `generateDemo(brief, seed)` uses the curated offline provider. The provider returns `unknown`; the core validates each candidate and brief reference.
4. `validateAndDiversify` rejects duplicate IDs and pairs scoring at least 0.80, retries once with accepted fingerprints and explicit structure/navigation/hierarchy constraints, and reports failure unless six accepted specs have at least four structural families. A full first set with fewer than four families is replaced on retry. Calls are capped at two and each returned array at 30 entries. Provider failures are redacted. Adapters must enforce their own response byte limits, timeouts and cancellation; the core cannot interrupt an uncooperative promise.
5. `evaluateDesign` checks two token contrast pairs and reports weighted comparisons. Stage durations and artifacts are returned by the pipeline. A missing render issue is not proof of a successful render.
6. Select a spec in the caller and call `exportDesignArtifacts(spec, { revision, selectedAt, metadata? })`. It validates selection and returns strings; it does not write files or determine a path. A timestamp is supplied by the caller so export is reproducible.

## DesignSpec fields for Studio and provider

All schemas and inferred types are exported from `contracts.ts`, including `ProjectBriefSchema`, `UXAnalysisSchema`, `DesignDirectionSchema`, `DesignSpecSchema`, `EvaluationReportSchema` and `SelectionManifestSchema`. Strict objects reject unknown keys. Consult the schema for exact bounds and enumerated values.

| Field                                                     | Purpose                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion`, `id`, `briefId`, `direction`             | Versioned identity, brief reference, named UX hypothesis and differentiators.                                                                                                                                                                                                                                       |
| `presentation` (optional)                                 | Controlled renderer identity: `operations-console`, `editorial-report`, `people-directory`, `status-board`, `workforce-analytics`, or `master-detail`. When present, `layoutFingerprint.structure` must equal it. New structure names require their presentation. Missing presentation preserves legacy v1.0 specs. |
| `layoutFingerprint`                                       | Declared `structure`, `navigation`, `hierarchy`, `density`, `visualLanguage`, `colorFamily`; metadata for comparisons, not a generated screenshot.                                                                                                                                                                  |
| `tokens`                                                  | Seven validated six-digit hex semantic colors: background, surface, text, mutedText, accent, accentText, border.                                                                                                                                                                                                    |
| `typography`, `density`, `spacing`, `radius`, `elevation` | Controlled styling decisions; typography family is an enum, not executable CSS.                                                                                                                                                                                                                                     |
| `navigation`                                              | Type, labels and mobile treatment. Type must match fingerprint.                                                                                                                                                                                                                                                     |
| `hierarchy`, `regions`                                    | Each of navigation, metrics, search, employees and form appears once; region placement and width are controlled enums.                                                                                                                                                                                              |
| `responsive`                                              | Mobile region order, table treatment and breakpoint.                                                                                                                                                                                                                                                                |
| `components`, `states`                                    | Required controlled employee components and basic states.                                                                                                                                                                                                                                                           |

Without `presentation`, the legacy renderer continues to honor region/hierarchy/navigation/responsive fields and uses the original fictional `employeeData`. With `presentation`, a consumer explicitly selects an allowlisted template: it owns the composition and responsive container-query strategy while applying validated semantic colors and body typography. Legacy region/component fields remain v1.0 transport metadata, not a requirement to show a literal table and permanent form in every new template. Search, filtering, status, record inspection and adding people remain available through contextual controls. No HTML, arbitrary JS, external assets or model-provided CSS is executed. Scope styles per family and evaluate keyboard use, contrast and overflow in the actual browser.

### Presentation foundation

The additive presentation contract retains `schemaVersion: "1.0"`, strict parsing, and existing export formats. Unknown presentations and presentation/structure mismatches are rejected. The provider still uses JSON-object responses with the generated schema in its prompt; this does not switch to OpenAI strict JSON Schema or change service guards.

`src/studio/people.ts` owns the new presentations' twelve fictional people, filters, selected-person context, joined-year cohorts, validated form draft and status updates in one hook instance per preview. `families/PeopleControls.tsx` provides shared accessible controls; families own composition, not duplicate employee state. The existing core `employeeData` and legacy renderer retain their original three-person behavior. New records require bounded name, valid email, team, role, location, status and ISO joined date; invalid drafts leave records and derived counts unchanged. Counts describe records, never fabricated growth or performance metrics.

## Diversity and evaluation limits

Pair similarity is the sum of matching fingerprint weights: structure .35, navigation .25, hierarchy .20, density .08, visual language .07, color .05. At .80 or above a candidate is rejected; color alone cannot rescue an otherwise identical candidate. The comparison exposes matches, weights and threshold for human review and possible false positives. Fingerprints are provider declarations, not verification that a renderer actually implements them. A distinct family is counted by the structure field. The normal offline provider rotates six curated `presentationSpecs` by seed; the existing public `demoSpecs` function retains legacy fixtures for old consumers. This selects prebuilt hypotheses, not novel ideas. No visual quality or accessibility certification is implied.

## Export and future boundaries

`specJson`, `tokensJson`, `css`, `manifest`, and `manifestJson` are returned. Tokens use DTCG-style `$type` and `$value`, not a claim of full standards conformance. CSS variables have fixed names and validated values. The manifest records spec/brief IDs, schema version, revision, selected timestamp, metadata and artifact names; it is version-based, not a content hash. Studio implements controlled rendering and selection; the optional service implements the versioned OpenAI prompt and bounded credential/network boundary. The service binds loopback and never exposes credentials to Studio. Persistence is intentionally not implemented. `Open preview` renders a validated, size-limited DesignSpec URL in a standalone page for actual viewport inspection; no model HTML, script or stylesheet is executed. Browser results and limitations are recorded in `docs/evaluation.md`.

## Backlog

- [x] Core contracts, demo, heuristic and export.
- [x] Studio and controlled responsive preview.
- [x] Optional provider and loopback service with bounded I/O.
- [x] End-to-end selection/export, rendered accessibility and screenshot checks: see `docs/evaluation.md` for passing functional checks and pending independent verification.
