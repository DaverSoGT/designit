# Design Engine Studio

Run `npm run dev` and open http://127.0.0.1:5173. In Demo mode, choose **Load example**, optionally edit the JSON brief and seed, then choose **Generate six proposals**. Demo runs entirely in the browser without a service or credentials. Six curated design directions rotate deterministically by seed; this is not a claim of novel AI creativity.

## Adaptive conversation workspace

Choose **Conversation workspace** or open `/?workspace=adaptive`. Draft project context, resolve the questions, download the request pack, ask your conversation agent for a nine-direction bundle, and import the result for review. No host model call or API key occurs in Studio. The accepted brief is separate from the editable draft; a rejected import preserves the previous selection. Full bundle export round-trips; the selected proposal and brief export is a distinct handoff. See the [adaptive guide](adaptive-engine.md) for the 1 MiB limit, schema, manual guidance and examples. Preview forms do not submit or save data.

The production build includes the two authored example bundles at the same validated paths used during development. Workspace controls are scoped separately from the selected preview's token-driven controls. For the focused built-preview and CSS regression commands, see [production examples and preview isolation](adaptive-engine.md#production-examples-and-preview-isolation).

## Explore six different ways of working

| Direction        | Primary interaction and tradeoff                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Night Shift      | Dense dark operational roster with selection and a compact rail; prioritizes repeated scanning over spacious reading.           |
| The People Edit  | Paper, serif hierarchy, meaningful large figures and a numbered roster; interpretation comes before record density.             |
| People Atlas     | Team-grouped profiles with initials portraits, roles and contact details; person recognition replaces table-first comparison.   |
| Status Flow      | Active, On leave and Onboarding lanes with explicit keyboard-activatable moves; long lanes require scrolling.                   |
| Workforce Signal | Team, status and joined-year charts filter the roster; counts describe fictional records, not growth or performance.            |
| Record Room      | Selectable list and contextual person/status editor; mobile deliberately switches between list and detail with **All records**. |

Every new preview starts with twelve fictional people, four teams and five locations. Initial employment states are eight Active, two On leave and two Onboarding. Search includes name, email, role, team, location, status and joined date. Filters and charts operate on the same per-preview state. All figures update from records; no decorative growth metrics are supplied.

Use **Add employee** or the contextual add disclosure to enter a name, valid email, team, role, location, joined date and employment state. Rejected drafts leave records and derived counts unchanged. Added people and status changes remain in that preview until reload; comparisons never share employee/filter/form state.

## Compare, inspect and export

Each proposal can be expanded, interacted with, and selected. **Open preview** opens its validated specification in a standalone tab for full-viewport inspection without the comparison frame. This URL contains design data, not employee records; malformed or oversized data is rejected.

Choose Desktop (1440), Tablet (768), or Mobile (390) to set the preview canvas width. Scroll the framed canvas horizontally when it exceeds the available Studio space. Family layouts respond to their container width, including narrow comparison frames; changing the Studio window alone does not change a deliberately full-size canvas.

**Select** a proposal to download its DesignSpec JSON, DTCG-style tokens JSON, CSS variables and selection manifest individually. The selected specification includes its controlled presentation identity and semantic colors. These are data exports, not an HTML/CSS application generator. Fingerprint similarity and token contrast remain heuristics, not proof of creativity or WCAG conformance.

## Controlled rendering and legacy compatibility

The preview is controlled React, never HTML, script, stylesheets or arbitrary URLs supplied by a model. An optional validated `presentation` selects one of six allowlisted compositions; semantic token colors and body typography come from the parsed spec. Each template owns its composition and container-query strategy. Styles are scoped to family roots.

Old v1.0 specs without `presentation` retain the original renderer, three-person fixture, region/hierarchy interpretation, table behavior and menu/select/compact-tab navigation. The legacy `bottom` navigation value still does not mean a fixed bottom bar. `demoSpecs(brief, seed)` remains the legacy fixture API; the normal offline `generateDemo` flow now returns the six presentation presets. Older strict consumers need an updated schema to accept the new optional field; compatibility means this engine still accepts old specs, not that old engines can render new presentations.

## Optional real provider

Choose **Real provider** to check the optional local service at `/api/status`; generation posts `{brief, seed}` to `/api/generate`. Vite proxies `/api` to `127.0.0.1:4318`. The browser validates returned specs and bounded result fields before rendering. Credentials stay in the local service, never in Studio. If the service is unavailable or unconfigured, select Demo or retry after configuring it; the brief remains intact. See [provider setup](provider.md).

Preview controls demonstrate employee administration rather than arbitrary applications described by an edited brief. No persistence, login, cloud, MCP, deployment or paid-provider verification was added. See [verification evidence and remaining limitations](evaluation.md) for functional, isolation and visual-review results; automated accessibility scans are not certification.
