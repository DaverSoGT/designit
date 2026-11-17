# Adaptive foundation: validate a conversation-authored bundle

This additive contract supports a future local import and renderer. It does not generate proposals, render screens, integrate Studio or establish accessibility or usability compliance. Legacy v1 APIs and examples remain unchanged.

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

## Contract and rendering obligations

The context carries `id`, `projectName`, `description`, `clientRequests`, `projectNeeds`, `audience`, `tasks`, `entities`, `views`, `constraints`, `successGoals`, and `providedContent`. Content records carry `text` and `provenance` (`provided` or `illustrative`); the renderer must visibly label illustrative content and must not represent it as evidence. Empty context is permitted in a draft so questions can be presented; bundle validation rejects unresolved critical fields with a question at each `brief.context` field path.

| Spec field                              | Future renderer obligation                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sections`, `order`, `primaryFocus`     | Render every section in the specified order, with the primary focus receiving the leading hierarchy. Section kinds are `narrative`, `collection`, `detail`, `form`, and `metrics`; render their bounded text, items, fields and labels semantically. Forms describe controls, not backend behavior.                                                                                                                        |
| Section `span`, `alignment`, `emphasis` | Apply the specified grid span, alignment and hierarchy, preserving readable wrapping and semantic order.                                                                                                                                                                                                                                                                                                                   |
| `composition`                           | Apply `layout` (stack/split/grid), columns, ratio (equal/leading/trailing), strategy (aligned/offset), density, typography and color tokens. Stack requires one column, equal ratio and aligned strategy; split requires two columns and aligned strategy, with ratio controlling relative column widths; grid requires equal columns and permits aligned or offset strategy. Offset must not obscure content or controls. |
| `responsive`                            | At the supplied breakpoint, use `narrowOrder` as meaningful DOM, reading and keyboard order and reflow without dropping content.                                                                                                                                                                                                                                                                                           |
| `action`                                | Render its label as a local action targeting the referenced section; never interpret it as a URL or executable instruction.                                                                                                                                                                                                                                                                                                |
| `decisions`                             | Expose section-targeted rationale and recognized manual rule identifiers for review; do not treat rationale as evidence of compliance.                                                                                                                                                                                                                                                                                     |

All text is data: escape it through the renderer, never execute it or treat it as HTML, CSS, JavaScript, a URL or an asset. Strict objects reject unknown keys. IDs are bounded local identifiers. Metrics are accepted only when each value exactly matches a `providedContent` entry by `contentIndex`, including illustrative records; labeling and semantic verification still require review. An exploratory spec must supply `tradeoff`; it has the same manual and accessibility obligations as focused work. Rule identifiers are `task-priority`, `truthful-content`, `hierarchy`, `adaptive-order`, and `accessible-interaction`.

The validator checks unique section and proposal IDs, complete desktop and narrow orders, section references, form field IDs, spans, brief IDs, six focused and three exploratory tracks, and explicit metric sources. It cannot determine whether text is truthful, the design is usable, contrast is sufficient, the rationale is sound, or the chosen composition actually renders correctly. Future implementation must validate those concerns and map every accepted presentation field, not merely store metadata. It must handle keyboard access, focus, narrow screens and reduced motion without claiming certification from schema validity.
