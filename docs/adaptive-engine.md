# Adaptive foundation: validate a conversation-authored bundle

The conversation workspace imports and reviews a complete local adaptive bundle. It does not call a conversation model or establish accessibility or usability compliance. Legacy v1 APIs and six-direction examples remain separate.

## Conversation workspace quick path

1. Open `/?workspace=adaptive`, edit the empty context JSON and select **Review context**. Resolve each missing question; invalid or incomplete drafts cannot produce a ready request.
2. Download the `adaptive-conversation-request` version `1.0` pack and give it to your conversation agent. It embeds curated `adaptive-manual-1` guidance, supported primitives and the bundle JSON Schema; the agent should also read `docs/ui-ux-manual.md` when available. The request is input, not generated output. No separate API key is needed.
3. Ask the agent to author a full version `2.0` bundle using the supplied client facts and to ask about missing critical facts. Import it by paste or file. The workspace validates the whole artifact, all palette pairs and unique structural profiles before replacing the accepted preview. A rejection preserves the previous bundle and selection.
4. Compare six focused and three exploratory cards. The selected preview defaults to **Use view**, showing the project, audience and authored sections without design explanations. Switch to **Review view** for the direction rationale, tradeoff and section-local manual decisions; switching preserves local form inputs. Both views are simulations, not live products, and retain the authored desktop or narrow section order. Export the full bundle for round-trip import, or export `adaptive-proposal-handoff` version `1.0` containing the selected proposal and brief; the handoff is not a full bundle. Use it for agent-assisted implementation only with human permission; nothing modifies another repository automatically.

Inputs are limited to 4 MiB UTF-8 before parsing (`MAX_BUNDLE_BYTES` in `src/studio/adaptive-import.ts`: nine documents at the 128 KiB cap are 1.125 MiB, about 2.25 MiB when JSON escapes every character as a two-byte sequence, and the manifests, structured specs and brief stay under 1 MiB; so the cap fits nine cap-sized documents of ordinary HTML with margin, not every serialization, since a Unicode escape takes six bytes for one character, and a bundle that large is refused with `Input exceeds the 4 MiB size limit.`); file sizes and streamed fetches are bounded. Example links use strict local slugs only, reject redirects, and resolve to `/design/generated/<slug>/bundle.json`. Context draft and accepted preview remain separate. The two [fictional examples](../design/generated/README.md) are agent-authored data, not a live API benchmark or UX proof. JSON Schema omits some cross-reference and semantic refinements: runtime validation remains mandatory. Geometry uniqueness does not establish creativity or quality.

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

Import `AdaptivePreview` from `src/studio/AdaptivePreview.tsx` and render `<AdaptivePreview brief={brief} spec={spec} />`. Its optional `view` prop accepts `"use"` or `"review"` and defaults to `"review"` for existing callers. Supply only the brief and one of its proposals from the successful result of `validateAdaptiveBundle`; the component does not validate the bundle itself. `adaptiveAppearanceIssues(tokens)` in `src/studio/adaptive-rendering.ts` returns `{ pair, ratio }[]` for text/background and accent/background ratios below 4.5 without changing tokens; the preview refuses these pairs. This check is not accessibility certification.

| Field                                                   | Observable effect                                                                                                 |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `order`, `responsive`                                   | Desktop and narrow DOM order selected using the specified viewport breakpoint.                                    |
| `layout`, `columns`, `ratio`, `strategy`                | Grid tracks, relative split widths, and alternating offset; layout combinations are constrained by the validator. |
| `density`, `typography`, `tokens`                       | Spacing, font family, and checked colors.                                                                         |
| Section `span`, `alignment`, `emphasis`, `primaryFocus` | Grid span, text alignment, border weight, and enlarged focus heading.                                             |
| `decisions`                                             | Section-local expandable rationale and rule identifier in review view.                                            |
| `action`                                                | Local focus on the referenced section.                                                                            |

Use view keeps the project name, audience and simulation notice compact, then renders the authored sections in their specified order. The `primaryFocus` section retains its authored heading and content in place, with a larger heading than the project name; it is not moved to the front. Review view retains the full direction introduction. In both views, forms explain before the fields that they are editable practice and nothing is sent or saved; the explanation also describes the form for assistive technology. Required-field validation and local submit feedback still work. Section actions move focus locally; labels that do not already say “Go to” include the destination so they are distinguishable from submission.

The local harness at `/tests/fixtures/adaptive-preview.html` uses deterministic validated test fixtures, not model-generated proposals. Focused Chromium tests exercise representative geometry, 700px breakpoint order, resize focus, two instances, controls, 200% root text sizing, overflow, and axe critical/serious results; they are not cross-browser, assistive-technology, usability, or WCAG conformance evidence. Section content other than sourced metrics has no per-record provenance in the schema; its origin cannot be inferred. Inputs are local only. There is no search, filtering, persistence, or backend. Responsive selection measures each preview's border-box width, using narrow order at or below its breakpoint; it initially renders desktop order until client measurement. Resizing the preview preserves local form state and focus. The host must validate the bundle and appearance before importing state. The workspace uses these same renderer and validation boundaries.

## Existing projects (optional `project` context)

`AdaptiveContext` accepts an optional `project`: an existing project the person confirmed as the base of the round. It is the only field that is not part of the nine questions, so leaving it out never produces an issue, and a context without it parses, builds a request and validates a bundle exactly as before. The brief keeps it in `brief.context.project`, so a bundle round-trips it.

| Field | Contract |
| --- | --- |
| `kind` | Required: `landing`, `spa`, `dashboard`, `app-navigation` or `mobile`. `unknown` is not a kind a person can confirm. |
| `confirmedByHuman` | Required, the literal `true`. A project cannot be set without the human confirmation and authorization step; `false` or a missing field is rejected. |
| `screens` | At most 50 of `{ name, route?, path? }`. |
| `tokens` | `colors`, `fonts`, `spacing`, at most 40 each, of `{ name, value, path? }`. |
| `components` | At most 100 of `{ kind, name, variants? }`, with the component kinds of `designit detect`. |
| `notes` | Optional, at most 30 strings of 500 characters. |

`ProjectContextSchema` (`src/core/project-profile.ts`) reuses only the kind enums and the `path` string of `ProjectProfileSchema`; the object shapes are its own and strict. Callers must project each entry of a `designit detect` profile onto the listed fields before passing it: a detected component carries `source` (and `library`, `evidence`), which the strict component shape rejects, and evidence and limits are not carried. The registry kept in the project after implementation is a separate file, `design/components.json`, written by `designit components` (`src/core/component-registry.ts`); it is not part of the context. Unknown keys are rejected like everywhere else in the context. Use `notes` for confirmed facts that have no field; lines starting with "Navigation:" record how the confirmed screens connect, which the agents and the verifier read.

`AdaptiveContext` also accepts an optional `surface` (`landing`, `spa`, `dashboard`, `app-navigation` or `mobile`) for a new design. When a project is present `surface` may be omitted (it defaults to `project.kind`; `adaptiveSurface(context)` resolves it) and, if given, must equal `project.kind` (`The surface must equal the project kind ("spa") when a project is present`). A context with neither parses, builds a request and validates exactly as before.

`designit request` and `createConversationRequest` pass `project` through. When it is present the request also carries `guidance.existingProject` and the bundle JSON Schema describes the field; when it is absent neither appears (the request is unchanged only when no `surface` is declared either; see below). The rule for the nine proposals: the six focused ones keep the confirmed screens and navigation and redesign them visually, starting from the existing tokens (respect or evolve them); the three exploratory ones may change the structure and the tokens. The counts stay six and three, and runtime validation does not check these properties: they are guidance for the conversation agent, not a proof.

With a surface or a project, the request also adds `guidance.surface` (the shape of that surface and of the others an exploratory proposal may declare, the view contract and the view count and document cap of each surface, which follow each proposal's own declared surface, the rule that the focused proposals use the surface while the exploratory ones may use another, and the component sheet only when the project has components) and keeps `surface` and `views` in the bundle JSON Schema; see "Surface and views" under Free-mode proposals. `designit guide rules` prints the same guidance. Without either, those fields are left out of the request's JSON Schema and guidance and the request is unchanged.

## Item detail references

A collection item may optionally specify `detailTarget`, the ID of an existing `detail` section in the same proposal. Only use it when the supplied content explicitly establishes the item-to-detail relationship; never infer a relationship or manufacture details. Omit it for ordinary text. The preview offers a local keyboard-operable control and a return to the exact originating item; no external navigation is performed. For example, with an existing detail section whose ID is `lathe-detail`:

```json
{
  "title": "Example lathe",
  "summary": "Illustrative entry",
  "detailTarget": "lathe-detail"
}
```

The conversation request schema includes this optional field. Runtime validation additionally requires its target to be a detail section in the same proposal. Existing bundles without it remain valid.

## Collection presentations

A v2 collection may omit `presentation` (the original list), or explicitly use `{ "type": "reading-list" }` for a reading collection. The reading list groups each title as a heading with its summary in authored order. No prose or author is generated.

For genuinely comparable records, supply shared attributes explicitly, for example this synthetic test-only fragment:

```json
{
  "items": [
    { "title": "A", "summary": "First" },
    { "title": "B", "summary": "Second" }
  ],
  "presentation": {
    "type": "comparison",
    "columns": ["Material"],
    "rows": [
      { "title": "A", "values": ["Wood"] },
      { "title": "B", "values": ["Metal"] }
    ]
  }
}
```

There must be 2–20 distinct-titled items, 1–5 nonblank unique columns, and exactly one row per item in the same order, each with one nonblank value per column. Runtime validation enforces alignment in addition to JSON Schema shape. Column headings and row headings are native table headers; a keyboard-focusable horizontal scroll region keeps the table available in narrow panels. The real workshop example has no supplied shared attributes and remains a list. Attributes, availability and authors must never be inferred; there is no free HTML or template creation. Validation cannot verify that supplied values are truthful or meaningfully comparable.

## Free-mode proposals (optional)

A proposal may carry an optional strict `free` object next to its structured spec. It does not bump `schemaVersion`; bundles without `free` validate exactly as before, and `html`, `url` and any other unknown key on the proposal are still rejected.

```json
"free": {
  "concept": { "name": "Machine blueprint", "metaphor": "Engineering drawing", "palette": "Cyanotype blue with white linework", "typePairing": "Condensed grotesque with a mono caption face", "composition": "Full-bleed diagram with an offset caption column", "imagery": "Code-drawn SVG plus one illustrative model image", "interaction": "Hover reveals part labels" },
  "document": "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Lathe</title><style>body{background:url(asset:grain)}</style></head><body><img src=\"asset:hero\" alt=\"Hand-drawn lathe\"></body></html>",
  "assets": [
    { "id": "grain", "mediaType": "image/svg+xml", "provenance": "generated-code", "decorative": true, "bytes": 1200 },
    { "id": "hero", "mediaType": "image/png", "provenance": "generated-model", "illustrative": true, "alt": "Hand-drawn lathe", "bytes": 250000 }
  ]
}
```

- **Source of truth.** `rationale`, `decisions`, `sections`, `order` and `composition` stay required, and `tradeoff` stays required for exploratory proposals as before (no change to that rule). They are still used by Review and the duplicate-composition check. The structured content is the source of truth for copy; the free document is its visual expression and must not contradict it.
- **Concept (optional).** `concept` records the art direction written before the content: `name`, `metaphor`, `palette`, `typePairing`, `composition`, `imagery`, `interaction` (short phrases, at most 200 characters each). It exists so nine free proposals diverge instead of anchoring on one metaphor. Across a bundle, names and metaphors must differ (case and spacing ignored) and any two concepts must differ in at least 3 of palette, typePairing, composition, imagery and interaction; once one free proposal declares a concept, every free proposal must. Bundles with no concepts validate as before. The check compares wording only: it cannot tell whether the rendered designs differ (see the authoring workflow in `docs/agent-visual-walkthrough.md`, which starts by asking the person the prototype's main goal and chooses image sources from it).
- **Document.** A full HTML document with its own CSS and JavaScript, starting with `<!doctype html>` (case-insensitive), at most 64 KiB of UTF-8 for a landing or a free proposal that declares no `surface`, and at most 128 KiB for the other surfaces (`spa`, `dashboard`, `app-navigation`, `mobile`; see the surface bullet below; the message names the limit that applies, for example `Document exceeds the 128 KiB UTF-8 limit for spa`; `freeDocumentMaxBytes(surface)` returns it). Before the doctype only one optional U+FEFF (BOM) and then TAB, LF, FF, CR or SPACE are allowed, because those are exactly what the HTML parser skips there; any other prefix (non-breaking space, U+2028, vertical tab, a BOM after a space) is rejected at import.
- **Surface and views (multi-view documents).** `free.surface` (`landing`, `spa`, `dashboard`, `app-navigation` or `mobile`) says what the document designs, and `free.views` lists its views as `{ id, name, route }`: `id` is a slug, `name` is text, `route` starts with `/` (letters, digits, `.`, `_`, `~`, `-` in segments, no trailing slash), ids and routes are unique and there are at most 12 views. `spa`, `app-navigation`, `dashboard` and `mobile` need at least two views; a `landing` has none or one. The document switches views by hash inside the one document: a view is shown at `#/<route>` (route `/reports` is `#/reports`, route `/` is `#/`), the first view is the initial one (the address has no hash) and every view must be reachable from the document's own navigation (links, tabs, a sidebar or a bottom bar). Validation does a cheap static check only: every declared route must appear in the document as `#/<route>` (not as the prefix of a longer route; the root `/` is `#/` followed by a quote, space, `)`, `>` or the end, so `#/reports` alone does not link it), reported at `views.<n>.route`; it does not run the document, so whether the navigation really works is checked later, in the browser. When the brief has a surface or a project, every free proposal must declare `free.surface`; the focused proposals must use that surface (`project.kind` for an existing project, otherwise `context.surface`), and exploratory ones may use another. The first view is the initial one and is never the component sheet (`components`). Without a surface or a project, `surface` and `views` are optional and nothing changes for existing bundles.
- **Component sheet.** When the brief's project carries `components`, every free proposal must have a view with id `components` (the component sheet): the project's components redesigned in that proposal's style, each with its states. A landing may then hold its one page plus the sheet (the sheet does not count toward the landing's single view).
- **Asset placeholder.** The document references an asset as `asset:<id>` (`src="asset:hero"`, `url(asset:grain)`). A reference is `asset:` plus the longest run of `[A-Za-z0-9_-]` starting with a letter or digit; use `adaptiveFreeAssetReferences` to tokenize. Every referenced id must be declared and every declared id referenced.
- **Manifest.** At most 12 assets, each with a slug `id`, `mediaType` (`image/svg+xml`, `image/png`, `image/jpeg`, `image/webp`, `font/woff2`), `provenance` (`generated-code` | `generated-model` | `provided`) and declared `bytes` (1 byte to 2 MiB, at most 8 MiB in total). Bytes are not in the bundle (the import cap is 4 MiB); a side channel supplies them by id (the agent visual session reads `<assets dir>/<proposalId>/<assetId>`, at most the declared `bytes`; see `docs/agent-visual-session.md`). `generated-code` assets are SVG; `generated-model` assets are raster images and must set `illustrative: true`; only they may. The flag lives in the manifest; the tool adds no badge to the document, so the document must label the image visibly itself (see the authoring workflow). Images need non-empty `alt`, or `decorative: true` with no `alt`; fonts take neither.
- **Current state.** A free proposal is validated and stored. The local agent visual session can compose it (`GET /__agent_visual/document?id=<proposalId>`, assets read from a side directory given with `--assets`, inlined as `data:` URIs, strict CSP added, 16 MiB cap); see `docs/agent-visual-session.md`. The agent visual session's Use view renders it in a sandboxed iframe (`allow-scripts` only, never `allow-same-origin`) on a page that carries the `frame-src about:` restriction; see "Browser rendering (Use view)" in `docs/agent-visual-session.md`. The Review view, structured-only proposals and the manual adaptive workspace stay on the structured preview; the manual workspace has no session server and only shows a note that the proposal has a free version visible in the agent session.
- **Isolation (mandatory for any renderer).** A free document must never be rendered in the tool's origin. A renderer must use a sandboxed iframe with `allow-scripts` and without `allow-same-origin`, aim to block outbound HTTP requests (it needs both the document CSP the session injects and a `frame-src` restriction such as `frame-src about:` in the embedding page, because the document CSP cannot stop a script from navigating its own iframe; see `docs/agent-visual-session.md`), and give the document no access to the tool or its tokens. That includes the page URL: a `srcdoc` frame inherits the embedding page's URL as its base URL (`document.baseURI`), so the agent visual workspace moves the browser token out of the page URL (into memory and the tab's session storage) before any free frame is created. The evidence is deliberately narrow: no HTTP request was observed on the exercised paths (image, fetch, self-navigation, `window.open`, `top.location`), DNS, UDP and WebRTC were not measured, and it was gathered in Chromium only. It is not a blanket no-network guarantee. Validation checks shape and cross-references only: it does not scan the document's JavaScript, URLs or CSS, so the sandbox and CSP, not the validator, are the security boundary.
- **Notes for the asset server and renderer.** `adaptiveFreeAssetReferences` is lexical: it matches the literal `asset:` followed by the id token described above anywhere in the text (markup, CSS, scripts, comments), not only in `src` or `url()` positions. A valid manifest therefore does not prove that every URL in the document is local; external requests must be blocked by the sandbox and CSP. The composed response (document with assets inlined) must be bounded by the server, because the declared asset sizes (up to 8 MiB) plus the document can far exceed the 4 MiB bundle cap; the agent visual session caps it at 16 MiB (`docs/agent-visual-session.md`).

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

All structured text is data: escape it through the renderer, never execute it or treat it as HTML, CSS, JavaScript, a URL or an asset. The only exception is the optional `free` artifact described above, which is a model-authored document that only the agent visual session's Use view renders, inside the sandboxed iframe described above (see "Browser rendering (Use view)" in `docs/agent-visual-session.md`), and that must never be rendered in the tool's origin. Strict objects reject unknown keys. IDs are bounded local identifiers. Metrics are accepted only when each value exactly matches a `providedContent` entry by `contentIndex`, including illustrative records; labeling and semantic verification still require review. An exploratory spec must supply `tradeoff`; it has the same manual and accessibility obligations as focused work. Rule identifiers are `task-priority`, `truthful-content`, `hierarchy`, `adaptive-order`, and `accessible-interaction`.

The validator checks unique section and proposal IDs, complete desktop and narrow orders, section references, form field IDs, spans, brief IDs, six focused and three exploratory tracks, and explicit metric sources. It cannot determine whether text is truthful, the design is usable, contrast is sufficient, the rationale is sound, or the chosen composition actually renders correctly. The renderer maps the bounded fields above, but independent verification and real-content review remain necessary. Schema validity and automated checks do not establish accessibility certification.
