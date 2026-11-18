# Adaptive foundation: validate a conversation-authored bundle

The conversation workspace imports and reviews a complete local adaptive bundle. It does not call a conversation model or establish accessibility or usability compliance. Legacy v1 APIs and six-direction examples remain separate.

## Conversation workspace quick path

1. Open `/?workspace=adaptive`, edit the empty context JSON and select **Review context**. Resolve each missing question; invalid or incomplete drafts cannot produce a ready request.
2. Download the `adaptive-conversation-request` version `1.0` pack and give it to your conversation agent. It embeds curated `adaptive-manual-1` guidance, supported primitives and the bundle JSON Schema; the agent should also read `docs/ui-ux-manual.md` when available. The request is input, not generated output. No separate API key is needed.
3. Ask the agent to author a full version `2.0` bundle using the supplied client facts and to ask about missing critical facts. Import it by paste or file. The workspace validates the whole artifact, all palette pairs and unique structural profiles before replacing the accepted preview. A rejection preserves the previous bundle and selection.
4. Compare six focused and three exploratory cards and inspect their rationales and manual decisions. The selected preview is local only. Export the full bundle for round-trip import, or export `adaptive-proposal-handoff` version `1.0` containing the selected proposal and brief; the handoff is not a full bundle. Use it for agent-assisted implementation only with human permission; nothing modifies another repository automatically.

Inputs are limited to 1 MiB UTF-8 before parsing; file sizes and streamed fetches are bounded. Example links use strict local slugs only, reject redirects, and resolve to `/design/generated/<slug>/bundle.json`. Context draft and accepted preview remain separate. The two [fictional examples](../design/generated/README.md) are agent-authored data, not a live API benchmark or UX proof. JSON Schema omits some cross-reference and semantic refinements: runtime validation remains mandatory. Geometry uniqueness does not establish creativity or quality.

## Production examples and preview isolation

The Vite build emits only the two authored files from `design/generated/shared-workshop/bundle.json` and `design/generated/reading-archive/bundle.json` to their canonical JSON paths. The originals remain the single sources of truth. Workspace chrome styles are structurally scoped outside the selected model preview; the preview retains its validated tokens and renderer styles.

The focused production regression uses its own loopback preview on port 5189 and tests both JSON responses and workspace cards plus the model-control CSS boundary. In a fresh checkout where the named output directories do not exist, run:

```sh
./node_modules/.bin/vite build --configLoader runner --outDir evaluations/adaptive-engine-fixes/production-preview-css/green-final
ADAPTIVE_FIX_BUILD=green ./node_modules/.bin/playwright test --config=evaluations/adaptive-engine-fixes/production-preview-css/playwright.config.ts --workers=1 --reporter=line --output=evaluations/adaptive-engine-fixes/production-preview-css/rerun-results
```

Do not reuse an existing build or report directory: choose a fresh snapshot, since builds and test runners can replace their output. The configured port must be free. These checks do not certify accessibility or resolve the previously observed eleven-consecutive-download limitation.

## Programmatic quick path

1. A conversation agent supplies `AdaptiveContext` as structured data, not a chat transcript or inferred repository scan. Use empty strings or arrays for unknown context and an empty `providedContent` array when none is available.
2. Call `buildAdaptiveBrief(context)`. It parses strict bounded input and returns `{ brief, issues }`; each issue has a `field` and an actionable `question`. Resolve issues with the user and rebuild before authoring proposals. The brief remains editable and preserves requests and needs separately. Invalid input throws a Zod error.
3. Author nine `AdaptiveSpec` objects against `brief.context.id`, then call `validateAdaptiveBundle({ schemaVersion: "2.0", brief, proposals })` on the entire untrusted JSON before any state update or use. The result is Zod's discriminated `success` result: use `data` only on success, otherwise inspect `error.issues`. The schema can also be used directly. Local JSON artifacts need no server key.

```ts
import { buildAdaptiveBrief, validateAdaptiveBundle } from "./core/adaptive";

const { brief, issues } = buildAdaptiveBrief(contextFromConversation);
// Ask the user about issues; author proposals only when context is sufficient.
const result = validateAdaptiveBundle({
  schemaVersion: "2.0",
  brief,
  proposals,
});
if (result.success) consumeValidatedBundle(result.data);
```

## Local renderer API

Import `AdaptivePreview` from `src/studio/AdaptivePreview.tsx` and render `<AdaptivePreview brief={brief} spec={spec} />`. Supply only the brief and one of its proposals from the successful result of `validateAdaptiveBundle`; the component does not validate the bundle itself. `adaptiveAppearanceIssues(tokens)` in `src/studio/adaptive-rendering.ts` returns `{ pair, ratio }[]` for text/background and accent/background ratios below 4.5 without changing tokens; the preview refuses these pairs. This check is not accessibility certification.

| Field                                                   | Observable effect                                                                                                 |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `order`, `responsive`                                   | Desktop and narrow DOM order selected using the specified viewport breakpoint.                                    |
| `layout`, `columns`, `ratio`, `strategy`                | Grid tracks, relative split widths, and alternating offset; layout combinations are constrained by the validator. |
| `density`, `typography`, `tokens`                       | Spacing, font family, and checked colors.                                                                         |
| Section `span`, `alignment`, `emphasis`, `primaryFocus` | Grid span, text alignment, border weight, and enlarged focus heading.                                             |
| `decisions`                                             | Section-local expandable rationale and rule identifier.                                                           |
| `action`                                                | Local focus on the referenced section.                                                                            |

The local harness at `/tests/fixtures/adaptive-preview.html` uses deterministic validated test fixtures, not model-generated proposals. Focused Chromium tests exercise representative geometry, 700px breakpoint order, resize focus, two instances, controls, 200% root text sizing, overflow, and axe critical/serious results; they are not cross-browser, assistive-technology, usability, or WCAG conformance evidence. Section content other than sourced metrics has no per-record provenance in the schema; its origin cannot be inferred. Inputs are local only. There is no search, filtering, persistence, or backend. Responsive selection uses viewport width and initially renders desktop order until the client effect runs; the host must validate the bundle and appearance before importing state. The workspace uses these same renderer and validation boundaries.

## Contract and rendering obligations

The context carries `id`, `projectName`, `description`, `clientRequests`, `projectNeeds`, `audience`, `tasks`, `entities`, `views`, `constraints`, `successGoals`, and `providedContent`. Content records carry `text` and `provenance` (`provided` or `illustrative`); the renderer must visibly label illustrative content and must not represent it as evidence. Empty context is permitted in a draft so questions can be presented; bundle validation rejects unresolved critical fields with a question at each `brief.context` field path.

| Spec field                              | Contract and rendering obligation                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sections`, `order`, `primaryFocus`     | Render every section in the specified order, with the primary focus receiving the leading hierarchy. Section kinds are `narrative`, `collection`, `detail`, `form`, and `metrics`; render their bounded text, items, fields and labels semantically. Forms describe controls, not backend behavior.                                                                                                                        |
| Section `span`, `alignment`, `emphasis` | Apply the specified grid span, alignment and hierarchy, preserving readable wrapping and semantic order.                                                                                                                                                                                                                                                                                                                   |
| `composition`                           | Apply `layout` (stack/split/grid), columns, ratio (equal/leading/trailing), strategy (aligned/offset), density, typography and color tokens. Stack requires one column, equal ratio and aligned strategy; split requires two columns and aligned strategy, with ratio controlling relative column widths; grid requires equal columns and permits aligned or offset strategy. Offset must not obscure content or controls. |
| `responsive`                            | At the supplied breakpoint, use `narrowOrder` as meaningful DOM, reading and keyboard order and reflow without dropping content.                                                                                                                                                                                                                                                                                           |
| `action`                                | Render its label as a local action targeting the referenced section; never interpret it as a URL or executable instruction.                                                                                                                                                                                                                                                                                                |
| `decisions`                             | Expose section-targeted rationale and recognized manual rule identifiers for review; do not treat rationale as evidence of compliance.                                                                                                                                                                                                                                                                                     |

All text is data: escape it through the renderer, never execute it or treat it as HTML, CSS, JavaScript, a URL or an asset. Strict objects reject unknown keys. IDs are bounded local identifiers. Metrics are accepted only when each value exactly matches a `providedContent` entry by `contentIndex`, including illustrative records; labeling and semantic verification still require review. An exploratory spec must supply `tradeoff`; it has the same manual and accessibility obligations as focused work. Rule identifiers are `task-priority`, `truthful-content`, `hierarchy`, `adaptive-order`, and `accessible-interaction`.

The validator checks unique section and proposal IDs, complete desktop and narrow orders, section references, form field IDs, spans, brief IDs, six focused and three exploratory tracks, and explicit metric sources. It cannot determine whether text is truthful, the design is usable, contrast is sufficient, the rationale is sound, or the chosen composition actually renders correctly. The renderer maps the bounded fields above, but independent verification and real-content review remain necessary. Schema validity and automated checks do not establish accessibility certification.
