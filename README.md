# AI Design Engine v0.1

A local-first Studio for exploring six employee-workspace design directions, comparing their structural decisions, choosing one, and exporting reusable design data. The deterministic demo runs without credentials or a backend. The engine has no React dependency.

## The `designit` command

`designit` packages the conversation-agent tools as one command that works from any project directory: it prepares the request, previews a bundle of proposals, validates it and checks its rendered quality. The studio is compiled once, and the command serves that build.

### Install

Use **Node.js 24 LTS**. The recommended install is the prebuilt package from the GitHub Release (distribution is not from npm; `"private": true` keeps the package from being published by accident):

```sh
gh release download -R DaverSoGT/designit -p 'designit-*.tgz'
npm i -g ./designit-*.tgz
designit --version
designit install-browser
```

Installing needs only `gh` (or download the `.tgz` from the repository's Releases page). Nothing is compiled during install: the tarball already contains the built studio and command.

Without a tag, `gh release download` takes the latest release; pass one (`gh release download v0.1.0 -R ...`) for a specific version. Run it in an empty folder so only one `designit-*.tgz` matches the install.

For development, install from a local clone instead: build first, then install the folder.

```sh
npm install && npm run build && npm run build:cli && npm i -g .
```

Direct git installs (`npm i -g github:DaverSoGT/designit`) are not supported for now: npm 11 does not reliably run the build for git dependencies.

The checks render pages in Chromium, which is not part of the package. `designit install-browser` (above) installs it once, when you first need the checks.

It downloads Chromium with the bundled Playwright. No other command installs anything, and a check that cannot find the browser stops and names this command.

`designit check a11y` embeds [axe-core](https://github.com/dequelabs/axe-core) 4.14.1 (Deque Systems, MPL-2.0) in `dist-cli/designit.js`, unmodified. Its license text and the notices of the components inside it are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), which ships in the package next to `LICENSE`.

### Releasing

Maintainers only. `.github/workflows/release.yml` builds the release when a version tag is pushed:

```sh
npm version patch   # or minor / major: bumps package.json and creates the vX.Y.Z tag
git push --follow-tags
```

The workflow checks that the tag is `v` + the `package.json` version, installs, runs `npm run typecheck` and `npx vitest run`, packs the tarball, checks it holds the built command, the built studio (`dist/index.html`), the agents and the skill under the `package/` root, and creates the GitHub Release with `designit-<version>.tgz` attached. If any step fails, nothing is published. Build and tests run in a read-only job; only the separate publish job, which runs no repository code, has write access.

Only plain `vX.Y.Z` tags trigger a release (no `-rc.1` or other suffixes). `git push --follow-tags` pushes annotated tags only, which is what `npm version` creates; a plain `git tag vX.Y.Z` is lightweight and would not be pushed.

Tags `v*` are protected by a repository ruleset: they cannot be moved or deleted, so never reuse one. The workflow creates the release as a draft, checks that the tag still points at the commit it built, and only then publishes it; if the tag moved, it deletes the draft and fails.

If a run fails, fix the cause on main and release the next patch version (`npm version patch`, then `git push --follow-tags`). A leftover draft release is deleted with `gh release delete vX.Y.Z --yes`.

The two package checks also run locally: `node scripts/release-check.mjs tag vX.Y.Z` and `node scripts/release-check.mjs tarball designit-X.Y.Z.tgz`.

### Commands

Every command except `install-browser`, `assemble`, `to-design`, `guide`, `agents`, `detect`, `components` and `timings` reads its input from stdin and writes one result to stdout. Errors go to stderr as `{"error": "..."}`. Exit codes: 0 success, 1 invalid input or a failed check, 2 usage error or the command could not run.

| Command                                                           | What it does                                                                                                                                         |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `designit request < context.json`                                 | Prints the questions still to ask (`issues`) or, once the context is complete, the request for the conversation agent.                               |
| `designit serve [--assets <dir>] [--out <dir>] < bundle.json`     | Serves the preview on loopback and prints `{previewUrl, agentEndpoint, agentToken}`. Keep it running; stop it with Ctrl-C or SIGTERM. `--out` saves the round (below). |
| `designit check distinct [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json] < bundle.json` | Renders the free documents and fails (exit 1) when two proposals look too alike, one is generic or a document timed out. Compares each document's initial view only. `--proposal` reports one proposal against the others' initial views. |
| `designit check layout [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json] < bundle.json` | Renders the free documents at the two Use-view widths (a `mobile` surface at 390 x 844 too), in every view a document declares, and fails (exit 1) on hard findings: tiny text, text crossing its container, overlapping text, or a document that timed out. Findings name the view and route. `--proposal` measures one document. |
| `designit check a11y [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json] < bundle.json` | Renders the free documents like `check layout`, in every declared view at the same widths, runs axe-core and a keyboard probe on each, and fails (exit 1) on serious or critical axe violations, a keyboard trap, or a document that timed out; moderate and minor violations are warnings. Findings name the view, route, rule, impact, a short selector and the help URL. axe is embedded in the command. `--proposal` checks one document. |
| `designit assemble --round <dir> [--out <file>]` | Builds a round's bundle from its files and validates it: `<dir>/work/structured.json` plus, for each proposal in its order, `<dir>/proposals/<id>/free.json` and `document.html`; writes it indented with 2 spaces and a final newline (so an agent can read it line by line), with nothing that varies, to `--out` (default `<dir>/work/bundle.json`, never `<dir>/bundle.json`) and checks the 4 MiB limit on the exact bytes written and prints the `designit validate` summary (below). Exit 1 names every missing or invalid file. Reads nothing from stdin. |
| `designit to-design --from <round> --slug <slug> [--root <dir>] [--feature <path>] [--height <px>]` | Hands the chosen proposal of a saved round to gentle-design as `design/<slug>/` (below). Reads nothing from stdin. |
| `designit detect [--root <dir>]` | Reads an existing project (default: the current directory) and prints a JSON profile: surface kind, framework, screens, design tokens and components, each with evidence (below). Read-only; reads nothing from stdin. |
| `designit components [--root <dir>]` | Writes `design/components.json`, the registry of a project's components and of the raw markup that is not a component yet (below). Writes only that file; reads nothing from stdin. |
| `designit timings [--file <path>] [--json]` | Summarizes a timings file (below): total wall time and count by command, the five slowest runs and the failures. Reads nothing from stdin. |
| `designit validate < bundle.json`                                 | Validates the bundle and prints a one-line summary; exit 1 with the issue when it is invalid.                                                        |
| `designit guide [topic]`                                          | Prints the bundled authoring guidance as Markdown: the topics without an argument, a topic's text with one (below).                  |
| `designit agents install [--global \| --project <dir>] [--force]` | Installs the five design agents and the designit skill into a project or your global Pi configuration (below). Reads nothing from stdin. |
| `designit agents list`                                            | Shows which of those six files are installed, modified or missing, globally and in the current directory.                            |
| `designit install-browser`                                        | Downloads Chromium for the checks.                                                                                                                   |
| `designit --help`, `designit --version`                           | Usage and version.                                                                                                                                   |

```sh
designit request < context.json
designit validate < bundle.json
# Valid bundle: 9 proposals, 9 free documents, 9 concepts.
designit check distinct --assets ./assets --json < bundle.json
designit check layout --assets ./assets < bundle.json
designit check layout --proposal <id> --timeout-ms 90000 < bundle.json   # one document, 90 s budget
designit check a11y --proposal <id> --json < bundle.json   # axe + keyboard probe on one document
designit serve --assets ./assets --out ./rounds/first < bundle.json &
```

`--assets <dir>` is resolved against the working directory; free documents reference its files as `asset:<id>`.

**Checks per view and per proposal.** A free document that declares `views` is measured by `designit check layout` in each of them, at both widths (a proposal whose `free.surface` is `mobile` also at 390 x 844, reported as `phone`): the check loads the document once, switches views by setting the hash `#/<route>`, waits until the layout stops changing (about 200 ms of quiet, at most 3 s) and measures; every finding carries the view `id` and `route`, `--json` lists each view's result (`documents[].views[].documentView`, `documents[].viewResults`) and the page-height limit applies to each view on its own. Documents without views are measured as before. `designit check distinct` keeps comparing initial views only. `--proposal <id>` limits either check to one proposal, so a per-proposal agent can check only its own document: layout measures only that document; distinct still renders the others (they must be in the bundle) but reports only that proposal and its pairs. An unknown id is exit 2 naming the bundle's ids; one without a free document is exit 2 naming the ids that have one. A view that is still changing when the wait that follows a hash switch ends is measured as it stood and gets a non-blocking `unsettled` warning; it applies only to the views reached by a switch, never to the initial view (which is measured after a fixed wait). Each document has a time budget: by default 60 s plus 12 s for each view after the first (`--timeout-ms`, 1000 to 300000, replaces it); the run is bounded to the budgets plus 30 s, at most 30 minutes. A document that exceeds its budget is a `timeout` hard finding (exit 1) and the browser is always closed; under distinct's `--proposal`, a sibling that times out only drops its pair (`skippedPairs`) and the selected proposal's own timeout still fails. `--json` reports `elapsedMs` per document.

**Accessibility check (`designit check a11y`).** It loads every free document the way `check layout` does (same composer, sandbox, CSP, widths, hash switching, settle wait, per-document budget scaled by views (25 s per view after the first here, 12 s in layout), run bound, `--proposal`, `--timeout-ms`) and in every declared view runs [axe-core](https://github.com/dequelabs/axe-core) and a keyboard probe, both in an isolated world of the frame so the document's own scripts cannot forge their verdicts (the blocked requests listed under `attempts` come from the browser's own trusted CSP violation events, read in that world: the document cannot add, forge or break them). axe is **embedded in the command at build time**: there is no run-time dependency and no per-run `npm install`; the check needs no network and uses the same Chromium as the other checks (`designit install-browser`; nothing is downloaded during a check, and a missing browser is exit 2 at once, outside every time bound). Blocking findings (exit 1): axe violations of impact `serious` or `critical`, a keyboard trap, and a document that timed out. Advisories, never changing the exit code: `moderate` and `minor` violations, `modal-focus` and the `unsettled` warning. The keyboard probe presses Tab forward and Shift+Tab backward (real key presses, at most 100 each) and reports the number of tab stops per view; it flags focus that stays on one element for three presses in a row, and focus that cycles through a region while other focusable elements stay out of reach. Focus held in a modal dialog (`<dialog>` shown modally, or `role="dialog"`/`alertdialog` with `aria-modal="true"`) is never a hard finding (a dialog is expected to contain focus): it is one non-blocking `modal-focus` warning per view and width, naming the dialog, only when every element the pass reached is inside that same dialog (a pass that also reaches page elements, or controls in two different dialogs, gives no warning), that reminds you to make sure Escape or a visible close control dismisses it; the check does not press Escape or judge whether it works. A time, date or similar field with several native tab stops is not a trap. Each finding carries `viewId`, `route`, the axe rule id (or `keyboard-trap`), `impact`, up to three short selectors (never HTML), how many elements matched and the axe help URL; `--json` has `documents[].views[]` (`documentView`, `tabStops`, `tabStopsBackward`, `errors`, `warnings`) and `documents[].viewResults[]` per view. Limits: axe sees only each view's state after the hash switch (no interaction, nothing opened by a click), it cannot judge everything (automated rules cover a part of WCAG), and a page that only traps focus after a click is not found.

Reading the output: the checks write the whole report when the run ends and the command leaves once it is written, however slowly the pipe is read. A consumer must therefore read stdout to the end (or close the pipe); one that stops reading without closing it keeps the command waiting.

### Timings (`DESIGNIT_TIMINGS`)

To see where the time of a round went, set `DESIGNIT_TIMINGS=<file>` once for the round (for example `<round dir>/timings.jsonl`). Every `request`, `serve`, `validate`, `assemble`, `detect`, `components`, `check distinct|layout|a11y`, `to-design` and `guide` run then appends one JSON line to that file (and its folders are created): `{"at": <ISO start time>, "command": "check a11y", "args": [...], "ms": <wall time>, "exit": <code>}`, plus `proposal` (when `--proposal` is used) and `documents` and `views` (counted from the bundle on stdin, only for commands that read one). `args` keeps flag names and the values of `--proposal`, `--timeout-ms`, `--height` and `--slug`, never a path or any input. For `serve`, `ms` is the time until the session is up. It is an environment variable, not a flag, so the agent sets it once and every command of the round picks it up. Unset or empty, nothing is written and nothing changes; each line is one `O_APPEND` write, so parallel processes (one agent per proposal) never mix lines; if the file cannot be written the command prints one `{"warning": "..."}` line on stderr and keeps its own exit code.

```sh
export DESIGNIT_TIMINGS=./rounds/first/timings.jsonl
designit check a11y --proposal <id> < bundle.json
designit timings --file ./rounds/first/timings.jsonl          # plain text
designit timings --json                                       # the same, from $DESIGNIT_TIMINGS
```

`designit timings` prints the number of runs, the total wall time and the count by command (longest total first), the five slowest runs and the failed runs; `--json` gives the same as one object (`runs`, `totalMs`, `spanMs`, `commands`, `slowest`, `failures`, `skippedLines`). Parallel runs overlap, so `totalMs` can exceed `spanMs` (first start to last end). Lines that are not a record are skipped and counted; a missing or unreadable file is exit 2.

### Existing projects in the request

For a project that already exists, `designit detect` reports what it found and the agent asks you to confirm the surface kind and to authorize the redesign. Only then does the context passed to `designit request` carry an optional `project` (`kind`, `confirmedByHuman: true`, `screens`, `tokens`, `components`, `notes`; the request rejects `confirmedByHuman` missing or false). With it the request adds `guidance.existingProject`: of the nine proposals, six focused ones keep the confirmed screens and navigation, redesign them visually and start from the existing tokens, and three exploratory ones may change structure and tokens. Beyond landings: the context may also carry `surface` (`landing`, `spa`, `dashboard`, `app-navigation` or `mobile`; with a `project` it defaults to the project's kind and must equal it), and then the request adds `guidance.surface` with the shape of that surface. A free proposal of the surfaces made of several views declares `free.surface` and `free.views` (`{ id, name, route }`, at least two; views switch by hash `#/<route>` inside the one document and the first is the initial one), and a project with components also gets a `components` view (the component sheet). The focused proposals use that surface and the exploratory ones may use another; the component sheet is never the first view. The document cap is 64 KiB for a landing and 128 KiB for the other surfaces, and inputs may be up to 4 MiB so nine full documents fit. The request is unchanged only when neither `project` nor `surface` is present; an explicit `surface` on a new design changes the guidance and the bundle schema too. The field is described in [the adaptive guide](docs/adaptive-engine.md#existing-projects-optional-project-context) and printed by `designit guide authoring`.

### Saving the round (`--out`)

By default `serve` writes nothing to disk. With `--out <dir>` (resolved against the working directory, created when missing) the round is saved inside your project:

```
<dir>/bundle.json                     the bundle being served now
<dir>/session.json                    {startedAt, version, selectedId}
<dir>/history/bundle-<n>.json         the bundle that was live up to session version n (one per replacement)
<dir>/chosen/<proposal-id>/proposal.json   the proposal the person chose
<dir>/chosen/<proposal-id>/tokens.json     its design tokens, DTCG-style JSON (color, typography, spacing)
<dir>/chosen/<proposal-id>/tokens.css      the same tokens as CSS custom properties
<dir>/chosen/<proposal-id>/document.html   its free document, composed exactly as the preview frame gets it (only for free proposals)
```

`bundle.json` is rewritten after every replacement, and `chosen/<proposal-id>/` after every choice. Files are written atomically (a temporary file in the same directory, then a rename) and never contain the preview token or the agent token. A directory that is a file, or that lies inside or around the studio install, is refused before anything is served. If a later write fails (disk full, permissions) the session keeps running, answers exactly as before and prints one `{"warning": "..."}` line on stderr per failure. The structured proposal is saved as the validated adaptive spec (`proposal.json`). Its tokens are the three colours (`--color-background`, `--color-text`, `--color-accent`), the font family (`--font-family`: `system-ui, sans-serif`, `Georgia, serif` or `ui-monospace, monospace`) and the spacing of its density (`--spacing-gap`: 12, 24 or 40 px), with the values the preview renders; `tokens.json` and `tokens.css` always carry the same values. The legacy six-direction exports (`design-spec.json`, `manifest.json`) are not produced.

### Detect an existing project (`detect`)

`designit detect [--root <dir>]` looks at a project that already exists and prints one JSON line (the `ProjectProfile` of `src/core/project-profile.ts`) so a redesign can start from what is built:

```
{ schemaVersion, root,
  surface:    { kind: landing | spa | dashboard | app-navigation | mobile | unknown,
                confidence: high | medium | low, alternatives: [{kind, evidence}], evidence: [{path, reason}] },
  framework:  { name, libraries: [{name, role, path}], evidence },
  screens:    [{ name, route?, path }],
  tokens:     { colors, fonts, spacing: [{name, value, path}] },
  components: [{ kind, name, source: project | library, library?, path, variants?, evidence }],
  limits:     { filesRead, bytesRead, maxFiles, maxFileBytes, truncated, notes } }
```

- **Surface kind** comes from the manifests and names: `package.json` dependencies (routers, chart/grid/admin libraries, React Native, Expo, Capacitor, Ionic, `pubspec.yaml` for Flutter), route files (Next `app/` and `pages/`, Nuxt, SvelteKit, Astro, Expo Router) and router configs, sidebar/tab/nav components, and landing sections (hero, pricing, cta, features...). When two kinds both have support, the strongest is `kind` and the others are `alternatives`; nothing recognizable gives `unknown` with `low` confidence.
- **Tokens** are CSS custom properties (including Tailwind v4 `@theme`), Sass and Less variables, `font-family` declarations and Google Fonts links, `tailwind.config.*` (`colors`, `fontFamily`, `spacing`), `theme.*` files and design-token sources: style files whose name, after an optional leading `_`, is `tokens` or ends in `-tokens` or `.tokens` (`tokens.css`, `_tokens.scss`, `color-tokens.scss`, `theme.tokens.css`), `design-tokens.(json|js|ts|mjs|cjs)` and `*.tokens.json` anywhere, and `tokens.(json|js|ts|mjs|cjs)` directly inside a `tokens/`, `styles/`, `theme/`, `themes/` or `design-system/` folder.
- **Components** use the stable kinds `button`, `text-input`, `select`, `toggle` (checkbox, radio, switch), `dialog`, `icon`, `scroll-panel`, `navigation`, `table-list`, `card`, `alert-toast` and `badge-tag`. They come from file names inside component folders (`components/`, `ui/`, `widgets/`...), from the variants they declare (`cva` or `variant: "a" | "b"`), and from what the project imports from a UI library (MUI, Chakra, Ant Design, Headless UI, Radix, Mantine, Vuetify, Ionic...).
- **Safety.** It never writes in the project and never opens environment or credential material: dotfiles (`.env*`, `.npmrc`, `.netrc`), `*.pem`, `*.key`, `*.p12`, `id_rsa*` and any file whose name contains `secret`, `credential`, `passw`, `api-key`, `private-key` or `service-account`. A name containing `token` is blocked too, except the design-token sources above (so `api-token.json`, `token.txt`, `token.css`, `lexer-token-example.css`, a root `tokens.json` or a `tokens.json` in `styles/docs/examples/` are never opened). It skips `node_modules`, `.git` and build output (`dist`, `build`, `.next`, `.nuxt`, `coverage`, `out`, `vendor`) and generated output so it cannot drive the verdict: a `design/` folder holding gentle-design / `to-design` output (a `system.md` or `<slug>/design.json`), a root `reports/`, `playwright-report/`, `test-results/` and `storybook-static/`; each is named in `limits.notes` as `generated:<path>`. Test fixtures, mocks and snapshots (`__fixtures__`, `__mocks__`, `__snapshots__`, `fixtures`, `test-fixtures`) are skipped when they sit under a `test`, `tests`, `__tests__`, `spec`, `e2e` or `cypress` folder (a product folder named `fixtures` elsewhere is still read) and are named as `skipped:<path>`. It never enters a symlinked directory, ignores a symlinked file that resolves outside the root, and reads only text source, config and style files. At most 400 files, 256 KiB of each and 8 MiB in total are read; `limits.truncated` is true, and `limits.notes` says where, only when a cap cut something.
- Exit codes: 0 with the profile on stdout; 2 with `{"error": "..."}` on stderr for a usage error or a root that is missing, not a directory or unreadable.

### Component registry (`components`)

`designit components [--root <dir>]` (default: the current directory) records what a project has to reuse, typically after the chosen design is implemented. It writes `<root>/design/components.json` (the `ComponentRegistrySchema` of `src/core/component-registry.ts`) and prints one JSON line with the counts by kind and the file written.

```
{ schema: "designit.components", schemaVersion: "1.0",
  components:   [{ kind, name, source: project | library, library?, path, variants? }],
  patterns:     [{ kind, signature, count, occurrences: [{path, line}], component: false }],
  implemented?: { slug, artboard },
  digest, truncated, notes }
```

- **Components** are the ones `detect` finds (above), except that two project files with the same kind and name are both listed. A library component is listed once, with the first file that imports it.
- **Patterns** are markup of the same kinds written directly in Svelte, Vue, Astro, HTML and React files, not through a component: `<button>`, `<input>` and `<textarea>`, `<select>`, checkbox, radio and switch, `<dialog>` and `role="dialog"`, inline `<svg>` icons (not ones wider or taller than 64), `<nav>` and tab lists, tables, and lists that repeat over data outside a menu. Elements also count by their `role` (`button`, `combobox`, `listbox`, `menu`, `grid`, `alert`...). In `.html` files tag and attribute names ignore case, and `role` values do everywhere. Class names count only when the last word says it beyond doubt: `card`; `alert`, `toast`, `snackbar`, `callout`; `badge`, `chip`, `pill`, `tag`; `scroller`, `scroll-area`, `scroll-panel` (and `-container`, `-box`, `-pane`). Groups are by kind and `signature` (tag, the type or role that gave the kind, sorted static classes; signatures are shown up to 300 characters but grouped in full); `count` is every occurrence and up to 10 are listed. Comments, scripts, strings, attribute values, JSX text, the content of `<textarea>` and `<title>`, `{{ }}`, Svelte expressions and TypeScript generics such as `Array<button>` never count, nor does markup in a listed component's own file, in tests or in stories (`*.test.html`, `*.spec.html` and `*.stories.html` included).
- **Implemented design:** `{slug, artboard}` when exactly one artboard is recorded as `implemented` in `design/<slug>/handoffs.json`; otherwise it is left out and the printed line says why. It is also left out, as unknown, unless every design folder was checked: a handoffs file that is not a regular file of that shape (or is over 256 KiB) is ignored and named in `notes`; one that cannot be read, a `design/` that cannot be listed, or more than 200 design folders also set `truncated`; and a folder with a private-looking name, a symlinked folder, or one whose name is not a design slug (letters, digits, `.`, `_`, `-`) is not looked into. Hidden folders are not designs and do not count.
- **Partial registry:** it reads with `detect`'s scan and limits. `truncated` is true when a cap cut something or a markup file could not be read or listed, and `notes` says which (the total of unread files and the first 10). Past 500 pattern groups, the 5 most used of each kind are kept first (so no kind disappears), the rest of the places go to the groups with the most occurrences (kinds take turns among equal counts) and `patterns-omitted:N` says how many were left out. `notes` holds at most 100: the ones that explain `truncated` are kept first and `notes-omitted:N` counts the rest. A file with a backslash in its name is not listed (`unlisted-path:`), because registry paths are relative, with `/` and no `..`. Files with private-looking names are never opened, so a component in `PasswordInput.svelte` or `TokenChip.tsx` is not listed. Folders with such names (for example `routes/forgot-password/` or `design/forgot-password/`) are not entered, so their contents stay unknown. A `name-skipped` note (also in the printed line) gives the counts and up to 5 paths, folders ending in `/`, of the folders and of the Svelte, Vue, Astro, JSX, TSX and HTML files left out this way, to list by hand in `design/system.md`, because `components.json` is regenerated; it does not set `truncated`. It never names dot files or dot folders, tests, or folders called `secrets`, `secret` or `credentials`.
- **Writing:** the command writes only `design/components.json`, and never reads or edits `design/system.md`.
  - The same code gives the same bytes: no timestamps or absolute paths.
  - A file is never renamed over another. The previous output is moved aside and checked there, then the new one takes its name with a hard link, so the filesystem needs hard links; the command says so otherwise.
  - The new file keeps the permissions of the previous one; group bits are dropped if its group cannot be kept.
  - If anything fails, the previous file is put back. If something else took its name meanwhile, both are kept and the error names the moved one (`design/.components-*.previous`). It also stays there if it changed while it was replaced, or if the process is killed between the two steps.
  - A killed run can also leave a `design/.components-*.tmp` (or `.tmp.link`). The next run names leftovers in `notes` and never deletes them.
  - A `design/` that the run created is removed if the run fails and it is still empty.
- **Limits of writing:**
  - An ACL of the replaced file is not carried over (Node cannot read ACLs): check access again if you use ACLs.
  - An edit saved by another program in the instant between the last check and the removal of the previous file can be lost.
- **Exit 1:**
  - Nothing is written when `design/` is a symlink or not a folder, or when `components.json` is a symlink or not a regular file.
  - Nothing is written when an existing `components.json` cannot be read, or is not an untouched output of this command (full schema, and a `digest` of the parsed content). A file whose content was edited, a duplicated key included, is refused; one that was only reformatted (by a formatter or a CRLF conversion) is regenerated.
  - Nothing is written when the project root is no longer the folder the scan started in, or `design/` is no longer the folder first checked or appeared after that check.
  - If `design/` or the file is renamed or replaced during the write itself, the error says where it went.
- **Exit 2:** a usage error or an unreadable root.

### Hand off to gentle-design

After the person chooses a proposal in a session started with `--out`, `to-design` turns that choice into a [gentle-design](docs/agent-visual-session.md#handing-the-chosen-proposal-to-gentle-design) design, so the canvas, comments, design system and implementation continue from the chosen direction:

```sh
designit to-design --from ./rounds/first --slug shared-workshop \
  --feature odd/tasks/my-feature.md
# {"slug":"shared-workshop","dir":"/…/design/shared-workshop","artboard":"/…/design/shared-workshop/01-availability-first.html","designJson":"/…/design.json","tokens":{"json":"/…/designit-tokens.json","css":"/…/designit-tokens.css"}}
```

It reads `<round>/session.json` (`selectedId`) and `<round>/chosen/<id>/` and writes, under `<root>/design/<slug>/` (`--root` defaults to the current directory):

```
01-<id>.html            the chosen document.html, the one artboard (one CSP directive differs, below)
design.json             {title, brief, feature?, artboards: [{file, title, tradeoff, width, height}]}
designit-tokens.json    the proposal's tokens, copied unchanged
designit-tokens.css     the same tokens as CSS custom properties
```

`title` is the bundle's project name (the proposal's name when it has none), `brief` its description (its success goals, then the proposal's rationale, when it has none), and the artboard's `title` and `tradeoff` are the proposal's (its rationale stands in for a focused proposal without a tradeoff). `--feature` adds the `feature` key, the link to an ODD feature document.

The artboard size comes from the surface (the chosen proposal's `free.surface`, else the brief's surface or project kind, else landing): 390 x 844 for `mobile`, 1440 x 900 for `landing`, `spa`, `dashboard` and `app-navigation`. `--height` overrides the height (whole pixels up to 10000). There is always one artboard, however many views the document has: you navigate inside it on the canvas, and to comment on a view you go to it first. For a mobile app, pick the Phone size in the canvas's focus mode.

**Comments on the canvas.** `01-<id>.html` is identical to the chosen document except for one directive of its Content-Security-Policy: `script-src 'unsafe-inline'` becomes `script-src 'unsafe-inline' http://127.0.0.1:* http://localhost:*`. The canvas comments through an external script it serves from loopback, which the strict policy blocks. Every other directive and byte is kept, and `chosen/<id>/document.html` and everything designit serves keep the strict policy. A document that does not start with exactly the policy designit writes is copied unchanged and stdout adds `comments`, saying canvas comments may not work.

- **Only the chosen proposal.** One design, one artboard, so the canvas stays on iterating that direction. The `designit-tokens.*` files are inputs for a *proposed* starter design system that the person has to accept; they are not the project's tokens.
- **Never overwrites.** It refuses (exit 1, nothing written) a slug that is not kebab-case (`my-design`: lowercase letters and digits, single hyphens, at most 64 characters), a slug whose `design/<slug>/` already exists, a round where no proposal was chosen, and a round that lacks `session.json`, `bundle.json` or the chosen `proposal.json`, `document.html`, `tokens.json` or `tokens.css` (a structured-only proposal has no `document.html`). The round is checked completely before anything is created.
- **Atomic.** `design/<slug>/` is created exclusively, so of two concurrent runs only one succeeds; each file is written to a temporary file and renamed into place, `design.json` last. A failed write removes what that run created.
- **Output and exit codes.** One JSON line on stdout with absolute paths: `{slug, dir, artboard, designJson, tokens: {json, css}}`, plus `comments` only when the artboard was copied unchanged. Exit 0 success; 1 an unusable round, slug or destination (including an existing slug); 2 a usage error (a missing, repeated or unknown option, a `--height` that is not a whole number of pixels).

### Guidance

The authoring guidance ships inside the command, so an agent in any project can read it without this repository. `designit guide` lists the topics with a line each; `designit guide <topic>` prints one as Markdown on stdout (exit 0), and an unknown topic exits 2 and lists the valid ones.

| Topic       | What it covers                                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------------------------- |
| `authoring` | Free-mode steps: the goal question, diverge-first concepts, image sources, writing and serving assets.                    |
| `checks`    | `designit check distinct`, `check layout` and `check a11y`, their rules, per-view measurement, `--proposal`, time bounds and limits, and how the Use view frames a document. |
| `contract`  | The bundle, proposal and free artifact contract: `free.concept`, the document and asset manifest, caps, rendering duties. |
| `session`   | `serve`, `--out`, the agent protocol, `to-design`, tokens and links.                                                      |
| `rules`     | The adaptive guidance rules, principles and supported primitives (`src/core/adaptive-guidance.json`).                     |

The text is not a copy: `npm run build:cli` embeds sections of `docs/agent-visual-walkthrough.md`, `docs/agent-visual-session.md`, `docs/adaptive-engine.md` and the guidance JSON into `dist-cli/designit.js`, so those files stay the single source. Links between documents become `designit guide <topic>`.

### Install the agents in a project

The package ships five Pi agents (`design-concepts`, `design-concepts-fallback`, `design-implementer`, `design-implementer-fallback`, `design-verifier`) and the `designit` skill that drives a round. `designit agents install` copies them to where Pi looks for them, so a conversation agent in any project can run the whole flow:

| Choice  | Agents go to                        | Skill goes to                                  |
| ------- | ----------------------------------- | ---------------------------------------------- |
| project | `<dir>/.pi/agents/<file>`           | `<dir>/.agents/skills/designit/SKILL.md`       |
| global  | `~/.pi/agent/agents/<file>`         | `~/.agents/skills/designit/SKILL.md`           |

On a terminal, run it with no option and it asks (type `1` or `2` and press Enter; an invalid answer is asked once more, then the command stops with exit 2):

```
$ cd ~/work/my-app
$ designit agents install
Where should designit install its agents and skill?
  1) project (current directory)
       /Users/me/work/my-app/.pi/agents
       /Users/me/work/my-app/.agents/skills/designit
  2) global (your Pi configuration, for every project)
       /Users/me/.pi/agent/agents
       /Users/me/.agents/skills/designit
Choose 1 or 2: 1
wrote /Users/me/work/my-app/.pi/agents/design-concepts-fallback.md
…
{"scope":"project","written":["/Users/me/work/my-app/.pi/agents/design-concepts-fallback.md","…"],"unchanged":[],"overwritten":[]}
```

Without a terminal (a script, an agent) there is no prompt: pass `--project <dir>` (the directory must exist; relative paths resolve against the working directory) or `--global`, never both; without either the command exits 2 with a usage message.

```sh
designit agents install --project .      # this project
designit agents install --global         # every project of this user
designit agents list                     # installed / modified / missing, global and current project
```

- **Only those six files.** It creates the directories it needs and writes nothing else in them; your own agents and skills there are never touched. The source files come from the installed package (next to `dist-cli/`), never from the working directory.
- **Overwrite rules.** A file that is missing is written. A file that already has the package's bytes is left alone and reported as `unchanged`. A file that differs (you edited it, or it is from another version) stops the whole run before anything is written: exit 1 and the files are listed. `--force` overwrites them (`overwritten` in the summary). A path that is not a regular file (a directory, a symlink) is never replaced, not even with `--force`.
- **Output.** One JSON line on stdout, `{"scope", "written", "unchanged", "overwritten"}`, with absolute paths; a readable line per file goes to stderr. Writes are atomic (a temporary file, then a rename).
- **`designit agents list`** prints one JSON line per file, global first and then the current directory as a project: `{"scope", "file", "path", "status"}` with `status` `installed` (same bytes as the package), `modified` (different, or not a regular file) or `missing`. It writes nothing.
- **Update.** After upgrading designit, run `designit agents list`, then `designit agents install --force` where files show `modified` only if you have no local edits to keep.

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
