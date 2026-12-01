# Agent visual walkthrough

This local workflow lets a person describe a need in conversation and review proposals without handling JSON. The conversation agent uses the existing local tooling; no second model runs in the browser.

1. The agent gathers the project context from the conversation and pipes it to `./node_modules/.bin/tsx scripts/agent-visual-session.ts request`. Read `issues` and ask the person the missing questions; repeat until `request` is present. Use the returned request and schema to author a complete nine-proposal bundle.
2. Pipe the bundle to `./node_modules/.bin/tsx scripts/agent-visual-session.ts serve` and keep that process running. It validates the bundle and returns a preview link, agent endpoint and agent token. Share **only** the preview link with the person; keep the agent token private. See [the session protocol](agent-visual-session.md) for exact input and API details.
3. The person explores the visual previews in Use and Review views. A proposal with a free version shows it in the Use view, in an isolated frame that cannot read the tool page or its token; if it cannot be shown, a message and the structured preview appear instead. Previewing is not choosing: they explicitly choose a proposal and see the current choice acknowledged. They can ask for a change in the conversation.
4. The agent reads `GET /status` with its bearer token to discover the selected id and version. Prepare a complete validated candidate bundle, then `POST /replace` with the selected id, current version and candidate. Only the selected proposal is replaced; the original brief and other proposals remain unchanged. On a conflict, read status again and deliberately reconsider the edit rather than blindly retrying.
5. The person returns to the same link and uses **Refresh proposals** (returning focus to the window also refreshes). The chosen proposal remains identified and its updated preview is available. If the session has expired, start a new session and share its new link. Stopping the process destroys the session.

The link fragment is a browser capability. Once the page loads it moves the token into that tab's session storage and removes it from the address bar, so a reload keeps working, but copying the address bar no longer shares the session: share the original link. Treat the link as private; do not place either token in logs, screenshots, or shared transcripts.

## Authoring free-mode proposals

Free proposals are optional. When the person wants more original, mutually distinct designs than the structured nine, the agent follows these steps before step 2 above. Step 2 of this list is the checkable one: the bundle fails validation if the concepts repeat.

1. **Diverge first.** Before writing any HTML, define nine art-direction concepts together and write each into the proposal as `free.concept`: `name`, `metaphor`, `palette`, `typePairing`, `composition`, `imagery`, `interaction`. Do not anchor on one metaphor and do not default to paper, parchment or document-like surfaces and text-only blocks; give every design at least one non-text visual idea (drawn graphics, project material, a model image or type used as graphic). Reread the nine side by side and rewrite any pair that feels like one idea in two colours.
2. **Validate the concepts.** Names and metaphors must differ, and any two concepts must differ in at least 3 of palette, typePairing, composition, imagery and interaction; if any free proposal has a concept, all free proposals need one. `serve` and `/replace` apply this to the whole bundle and report the offending `proposals.<n>.free.concept` paths. This only compares wording; judge the rendered result visually before showing the link.
3. **Write the content and images** from the structured spec, using the sources below.
4. **Serve with assets**: `serve --assets <dir>` (see [the session protocol](agent-visual-session.md#authoring-assets)).

### Image sources

- **Code-generated** (`generated-code`): SVG and diagrams the agent draws from the proposal data (counts, categories, schedules). Local and controllable; the preferred source.
- **Project material** (`provided`): images or fonts the person supplied, copied through the asset directory. Never invent them: without any, use typography and code-drawn graphics.
- **Model-generated** (`generated-model`): raster images the agent produces with its own harness, outside this tool, and saves as local assets. The tool never calls an external service. **The first time in a session the agent would use one, it must tell the person that the prompts go to an external service and wait for an explicit yes** (what will be described, which service if known). Without a yes, use only the other two sources. Each such asset must set `illustrative: true` in the manifest (validated), and the document must show a visible "Illustrative" label next to the image, for example a `figcaption`; the tool does not add one.

Every asset needs `alt` text or `decorative: true`; see `docs/adaptive-engine.md` for the manifest.
