# Adaptive foundation: validate a conversation-authored bundle

This additive contract and renderer support a future local import. The renderer has focused fixture-based browser checks, but is not integrated with Studio. This work does not generate proposals or establish accessibility or usability compliance. Legacy v1 APIs and examples remain unchanged.

## Quick path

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

Import `AdaptivePreview` from `src/studio/AdaptivePreview.tsx` and render `<AdaptivePreview brief={brief} spec={spec} />`. Supply only the brief and one of its proposals from the successful result of `validateAdaptiveBundle`; the component does not validate the bundle itself. `adaptiveAppearanceIssues(tokens)` in `src/studio/adaptive-rendering.ts` returns `{ pair, ratio }[]` for text/background and accent/background ratios below 4.5 without changing tokens; the preview refuses these pairs. This check is not accessibility certification. Studio integration remains future work.

| Field                                                   | Observable effect                                                                                                 |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `order`, `responsive`                                   | Desktop and narrow DOM order selected using the specified viewport breakpoint.                                    |
| `layout`, `columns`, `ratio`, `strategy`                | Grid tracks, relative split widths, and alternating offset; layout combinations are constrained by the validator. |
| `density`, `typography`, `tokens`                       | Spacing, font family, and checked colors.                                                                         |
| Section `span`, `alignment`, `emphasis`, `primaryFocus` | Grid span, text alignment, border weight, and enlarged focus heading.                                             |
| `decisions`                                             | Section-local expandable rationale and rule identifier.                                                           |
| `action`                                                | Local focus on the referenced section.                                                                            |

The local harness at `/tests/fixtures/adaptive-preview.html` uses deterministic validated test fixtures, not model-generated proposals. Focused Chromium tests exercise representative geometry, 700px breakpoint order, resize focus, two instances, controls, 200% root text sizing, overflow, and axe critical/serious results; they are not cross-browser, assistive-technology, usability, or WCAG conformance evidence. Section content other than sourced metrics has no per-record provenance in the schema; its origin cannot be inferred. Inputs are local only. There is no search, filtering, persistence, or backend. Responsive selection uses viewport width and initially renders desktop order until the client effect runs; the host must validate the bundle and appearance before importing state. Studio and nine-proposal import remain T4 work.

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
