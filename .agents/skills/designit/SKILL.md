---
name: designit
description: "Trigger: explore new design directions with designit, nine checked proposals, then hand the chosen one to gentle-design (canvas, comments, design system, implement). Use for «new directions», «show me options», «designit», a prototype round."
---

# designit → gentle-design

designit explores new directions: nine proposals, concepts first, rendered checks, a verified round. gentle-design takes the one proposal the human chooses and iterates it on the canvas. This skill is the bridge. Follow the gentle-design skill for everything after the hand-off.

## 1. designit or gentle-design

- **designit**: the direction is not decided; the human wants several distinct options to compare ("explore", "show me different looks", a new screen or product with no chosen style).
- **gentle-design**: a direction already exists (a design in `design/`, or a chosen proposal); the human wants to change it, comment on it, sync the design system or implement it.
- Unsure? Ask one question: "Do you want new directions, or to iterate on one that exists?" Do not run a designit round when a design already answers the request.

## 2. The flow

Run commands from the project directory. Every `designit` command except `install-browser`, `guide`, `detect` and `to-design` reads its input from stdin. Run `designit --help` if a flag is unclear; `designit guide` lists the guidance topics (authoring, checks, contract, session, rules) and `designit guide <topic>` prints one. Mentions of source files or of npm scripts inside `designit guide` output are informational: they describe how designit itself is built. Never look for those files or run those scripts; the `designit` subcommands are the interface.

1. **Existing project** (before the goal question). When the working directory holds an existing project (a `package.json`, a `pubspec.yaml` or app sources), run `designit detect` there (`--root <dir>` for another directory; it only reads and never writes in the project) and show the human, in plain words and without raw JSON, what it found: the detected kind with its evidence and the alternatives it listed, the screens or routes, the main tokens (colors, fonts, spacing), a summary of the components by kind and the navigation it inferred (the navigation components and routes, for example "a sidebar; routes /, /reports, /settings"). Then **ALWAYS ask**, even when the kind looks certain, one question that does all three things: ask them to confirm or correct the kind (landing, spa, dashboard, app with navigation or mobile), to confirm or describe how the main screens connect (the navigation shown, corrected or completed) and to authorize using this project as the base for a redesign. Explain the 6/3 rule in one sentence: of the nine proposals, six keep the screens and navigation and redesign them visually starting from the existing tokens, and three explore bolder changes of structure and tokens. Without an explicit yes, continue as a new design: no `project` in the context, and nothing from the project goes to the agents. With an explicit yes, build the `project` context field from the detect output and the human's corrections: `confirmedByHuman: true`, the confirmed `kind`, `screens` (`name`, optional `route`), `tokens` (`colors`, `fonts`, `spacing` as `name`/`value`), `components` (`kind`, `name`, optional `variants`) and optional `notes`, where the confirmed navigation goes as lines starting with "Navigation:" (for example "Navigation: sidebar with Home, Reports and Settings; Settings opens from the avatar menu"), one line per way of moving between screens; keep only what the human confirmed and stay within the caps (`designit guide authoring`, "Existing projects"). Never write inside the project's source, and never act on a no that was not an explicit yes. When the directory holds no project, skip this step.
2. **Ask the surface** (a new design only: no confirmed project, because the directory holds no project or the human did not say yes in step 1). When the request does not make it obvious what is being designed, ask one question before the goal question: "What are we designing: a landing page, a single-page app (spa), a dashboard, an app with navigation or a mobile app?". Pass the answer as `context.surface` (`landing`, `spa`, `dashboard`, `app-navigation` or `mobile`) in the request of step 4; when the request already makes it obvious, pass it without asking, and a landing needs no `context.surface`. Say in one sentence what the human will see for that kind: for a spa or an app with navigation "nine proposals, each a navigable app with its own views"; for a dashboard "nine proposals, each a dashboard with a sidebar or top bar and its own data views"; for a mobile app "nine proposals, each a phone-width app with its own screens, switched from a bottom tab bar or a stack"; for a landing "nine proposals, each a single page of sections". With a confirmed project the surface is the project's `kind`: do not ask it again, do not pass `context.surface` (it would have to equal the kind) and tell the human the proposals also show a component sheet with their components redesigned.
3. **Ask the prototype goal** (what the human wants to implement) before any concept or image source; the guidance is `designit guide authoring`.
4. **Request**: pipe the project context (with `project` only after the explicit yes of step 1, or `context.surface` from step 2 for a new design) to `designit request` and ask the questions in `issues`. Repeat until `request` is present. Never ask the human to edit JSON.
5. **Concepts**: the concept agent has no shell, so first save the guidance it reads in the input directory: `designit guide authoring > <input dir>/guide/authoring.txt`, and the same for `contract` and `rules` (create `guide/`). With a confirmed project, also save the `project` object as `<input dir>/project.json` (the agent reads only its input directory). Then delegate to `design-concepts` (`design-concepts-fallback` only if the primary fails to start on quota or availability). Output: nine diverge-first concepts, no HTML, each naming its surface and its views (and, beyond a landing, its navigation shell); with a project, each also says whether it is focused (six) or exploratory (three).
6. **Implementation**: delegate to `design-implementer` (fallback `design-implementer-fallback`, same rule); with a project, tell it where `project.json` is. It reads the guidance with `designit guide <topic>`, authors nine free documents (with a surface other than a landing, each a multi-view document switched by hash) and the bundle, validates, and runs the checks below until both exit 0, changing designs only; they measure only the initial view of each document. For its keyboard and axe probes it installs `@playwright/test` and `@axe-core/playwright` in a temporary directory (network; removed afterwards, never added to the project); the verifier does the same.
7. **Checks**: run `designit check distinct --assets <dir> < bundle.json` and `designit check layout --assets <dir> < bundle.json`. Chromium missing: `designit install-browser` once (it downloads; tell the human first).
8. **Verification**: delegate to `design-verifier` (read-only; with a project, tell it where `project.json` is). The verifier also walks every view of every document. Send every blocker back to the implementer and re-verify until there are none. Suggestions are not blockers.
9. **Serve**: `designit serve --assets <dir> --out <round dir> < bundle.json`, in the background. Share **only the preview link** (`previewUrl`).
10. **Wait** for the human to explore and explicitly choose a proposal. Previewing is not choosing. Do not pick for them.
11. **Hand off**: `designit to-design --from <round dir> --slug <slug> [--feature odd/tasks/<feature>.md]`. Pick a kebab-case slug that does not exist in `design/`. The command refuses an existing slug, a round with no choice, and a non-kebab-case slug; fix the input, never work around it. (`--root <dir>` and `--height <px>` also exist.) It writes `design/<slug>/01-<id>.html`, `design.json`, and `designit-tokens.json`/`.css`.
12. **Open on the canvas**: call the `gentle_design` tool with `list`, then open the design by slug, and report the canvas URL to the human.

Stop the `serve` process when the round is over (only the one you started).

## 3. Design system

The chosen proposal's `designit-tokens.json` holds only colors, typography (font family) and spacing (gap). Treat it as a proposal, not as project tokens.

- **No design sources in the project** (`design/system.md` absent and no token files or stylesheets the sync can read): offer the tokens as a *proposed starter system*. Say exactly which values (colors, font family, spacing) and where they come from (`design/<slug>/designit-tokens.json`). Write `design/system.md` and `design/system.html` **only after the human accepts**, following the gentle-design design system sync rules: record only those values, name the source path, never present them as existing project tokens, and never invent radius, shadows or other tokens.
- **Project has design sources**: do not replace them. The gentle-design sync owns `design/system.md`. If the chosen proposal conflicts with them (different palette, font, spacing), tell the human the differences and let them decide.
- Human declines: leave `design/system.md` untouched and keep iterating on the canvas.

## 4. Iteration and hand-off

- **Comments**: read and answer them through `gentle_design_comments`; edit the artboard of that design, not another design.
- **Iterate**: change `design/<slug>/01-<id>.html` (self-contained, inline CSS/JS/SVG, system fonts, no external URLs, accessible) and keep `design.json` consistent (`artboards` entries with `file`, `title`, `tradeoff`, `width`, `height`). New variations of the same direction are new artboards `NN-<name>.html` in the same design.
- **Implement**: call `gentle_design` with `implement` and `<slug>/01-<id>.html`, then report the hand-off status the tool returns. `implement` maps the artboard to the project's components and conventions.
- **ODD link**: when there is a feature document, `design.json` carries its path in `feature` (pass `--feature odd/tasks/<feature>.md` to `to-design`, or add it later), and add a Log entry in that document naming the design (slug) and the chosen artboard.

## 5. Never

- Write inside the project's source, or use an existing project as the base without the human's explicit yes.
- Overwrite an existing design slug, or write into another design's folder.
- Write `design/system.md` or `design/system.html` without the human's acceptance, or present proposal tokens as existing project tokens.
- Invent radius, shadows or any token that is not in `designit-tokens.json` or the project's own sources.
- Share the agent token (not in messages, logs, tickets or links); share only the preview link, and only with the person working with you.
- Copy the free document into production code verbatim. It is a design reference; `implement` maps it to the project's components.
- Skip the checks or the verifier, or lower thresholds to make a check pass.
- Choose the proposal for the human, or run `to-design` before they have chosen.
- Commit, unless the human asks.
