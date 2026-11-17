# Verification record

## Perceptual directions — current integration

Parent functional verification passed after activating the new offline presets and correcting tablet readability: **46 unit tests across 13 files, 13 E2E tests, typecheck, formatting and production build**, all exit 0 (job 21). Final independent integration verification **PASS within the authorized scope** for source `51a04d31084cedefe3155f5f9b7ab8a5e6c313c4`, compared with redesign baseline `5994452`. The earlier foundation PASS is separate history; the completed integration has its own independent evidence below.

- Offline generation now returns all six controlled presentations. An observed failing default-generation test preceded the switch; the focused preset suite then passed 4/4.
- Legacy fixtures remain explicit in core/rendering/standalone tests and two browser journeys. The original three-person fixture and missing-presentation renderer remain supported. Custom-provider validation, unavailable/error/retry paths and malformed-output rejection remain covered without paid calls.
- Browser checks cover proposal comparison/selection, actual downloads of four artifacts, independent new/legacy preview state, accepted/rejected additions, escaped input, status moves and focus restoration, inspector/mobile return focus, and data-derived team/status/year charts.
- Six new family journeys exercise 1440×900, 768×1024 and 390×844, with full axe scans and page/container overflow checks. These are automated accessibility checks, not certification or comprehensive assistive-technology review.
- Parent inspected all six production compositions through desktop/tablet/mobile contact sheets, not only reference HTML. Their hierarchy and interaction models differ: dense console, editorial roster, team profiles, employment-state lanes, chart-led roster and contextual inspector. Initial-state screenshots do not prove every interaction state's visual quality.
- Tablet inspection exposed wrapped email tails and split status-action words. Public DOM text-range checks reproduced both failures (job 20, exit 1); bounded correction 1/2 made console metadata single-line with ellipsis/full email available via title and selected detail, and stacked board actions when needed. Job 21 passed the complete suite; contact sheets were regenerated and re-inspected afterward.

Evidence: `reports/screenshots/presentations/` (18 production viewport captures), `reports/perceptual-directions/production-contact-{desktop,tablet,mobile}.png`, and Playwright outputs under `reports/`. Reports are ignored generated artifacts. Six reference artboards separately passed 18/18 combinations with WCAG 2.1 A tags included.

### Final independent continuation — scoped PASS

The human explicitly authorized the safer positive-allowlist plan with **“Adelante”**. Same-verifier continuation `mwk9oaup-i-6fer` completed PASS for S1–S4, with no actionable product-code findings. It copied only explicitly allowed non-sensitive source/config paths and dependencies; no checkout-root traversal, original server reuse, install or product correction.

| Independent command | Exit | Observed result |
| --- | ---: | --- |
| `npm test -- --run` | 0 | 46 passed across 13 files; 0 failed/skipped. |
| `npm run typecheck` | 0 | PASS. |
| `npm run format:check` | 0 | PASS. |
| `npm run build` | 0 | 138 modules; JS 375.04 kB / gzip 111.45 kB. |
| `npm run test:e2e -- --config=<private override>` | 0 | 13 passed, 0 skipped/unexpected/flaky; 22.726 seconds wall time. |

Each command ran once with empty stderr, no timeout or retry. The verifier individually inspected all 18 own production PNGs; header dimensions matched 1440×900, 768×1024 and 390×844. Existing journeys exercised new/legacy layouts, independent state, contextual interactions, keyboard/focus, overflow, mocked boundaries, full default axe scans and four actual downloads. No required command remains pending.

Isolation: 2,152 dependency files were real-copied, SHA-equal and inode-distinct; 12 safe internal relative links and zero external dependency links. Private HOME/npm/XDG/Node compile caches/temp/output and loopback port 51833 were used. Original source/config (75 entries), dependency/named-cache scope (2,183), separately added Vitest cache (118), and copied source (75) each had zero additions/removals/changes during their stated intervals. Git status, HEAD and binary-diff SHA were identical before/after.

**Setup correction 1/2 and proof limit:** the conservative initial scope omitted the known generated Vitest cache. Its separate baseline was captured after initial copying but before any checks, then compared unchanged. No proof is claimed for that cache's earlier setup interval. Proof covers allowlisted non-sensitive file/link hashes, sizes and nanosecond mtimes, not excluded paths, directory/access times, original reports, Git/CodeGraph internals, browser cache or every OS path. Initial-viewport visual review does not cover every lower-page/post-interaction appearance; axe is not certification. Live-provider quality and comprehensive screen-reader/zoom/touch/manual-keyboard review remain outside the verified scope. The reference artboard suite was not rerun in this final continuation; its earlier 18/18 result remains separate evidence.

Evidence: `reports/perceptual-directions/final-verification/isolated-final-2/` contains verification, checks, integrity, isolation, exact commands, scope, manifests, stdout/stderr, Playwright reports and own screenshots. The earlier blocked attempt below remains unchanged history, not retroactively passed.

### First final attempt — retained BLOCKED history

The first T5 attempt (`mwk97y83-h-y7kt`) completed **BLOCKED** for source `51a04d3`: S1 PASS only in documentary/static scope; S2/S3/S4 BLOCKED. No actionable product-code finding was identified in inspected production seams, but **0/5 commands ran**. Setup was denied with `Gentle AI safety policy blocked access to sensitive path: .env. Ask the user for an explicit safer plan.` No retries, copied dependencies, server/browser execution or before/after source/cache proof followed. Matching short status/HEAD is not integrity proof. Reports and the exact rejected command are retained under `reports/perceptual-directions/final-verification/isolated-final-1/`. The rejected plan's original-tree manifest preceded its sensitive-file copy exclusion; no actual sensitive-file read is claimed. A safer continuation required explicit human authorization and positive path allowlisting, not another broad checkout traversal; the approved continuation is documented above. Report references to post-denial human acknowledgment mean the parent orchestrator's constraints message; no new human grant was received. Original report claims are preserved as delivered. A nonexistent provider-test filename returned ENOENT during static review; relevant coverage was read in `tests/server/service.test.ts`, not executed. That first attempt does not supply final integration acceptance.

Foundation-only independent verification PASS: `reports/perceptual-directions/foundation-verification/isolated-20261116-verifier1/`. All five checks exited 0 (29 unit tests, 6 E2E, typecheck, format, build); 2,303 original entries, including 2,244 dependency entries, remained unchanged. The verifier proved 2,232 dependency files were real copies with distinct inodes and equal hashes, plus 12 safe internal relative symlinks. Private HOME/cache/temp/output and loopback port 51832 prevented the previous shared-cache failure. This is T2 evidence only; T5 must verify the final integration separately.

Limitations remain: curated presets are not proof of AI creativity, edited briefs still use fictional employee administration, live paid-provider quality was not tested, and no persistence/auth/cloud/deployment was added. Historical baseline results and failures follow unchanged; their PASS applies to the named older candidate, not automatically to current code.

## Historical v0.1 baseline

The v0.1 functional checks and independent security/runtime verification **PASS** for committed source `db2ed49`. A freshly authorized verification used private copied dependencies, caches and temporary paths and confirmed no writes to the original checkout. The earlier isolation breach remains documented history; it was not erased or retroactively approved. No current product or isolation blocker remains within the tested scope.

## Observed results

| Check | Observed result |
| --- | --- |
| Core contracts/demo/diversity/exports | 6 Vitest tests pass. |
| Optional provider and public loopback HTTP boundary | 9 Vitest tests pass with mocked fetch/providers; no paid calls. |
| Controlled previews and standalone URL validation | 6 Vitest tests pass, including all six structural families, heading levels, table roles, escaped text and invalid/oversized standalone input. |
| Complete unit suite | 4 files, 21 tests, exit 0. |
| TypeScript and formatting | `npm run typecheck` and `npm run format:check`, exit 0. |
| Browser acceptance | 5 tests passed in 7.4 seconds; exit 0. |
| Final production build | Exit 0 after browser acceptance; JS 344.79 kB / gzip 104.18 kB. |
| Independent security/environment verification | PASS on fresh private-copy snapshot of `db2ed49`: unit 21, typecheck, format, build and E2E 5 (7.5 seconds), all exit 0 with empty stderr and unchanged source/cache metadata. |
| Real configured model | Not exercised: no credentials or paid requests used. |
| Native review | All committed source slices, including final `db2ed49` against `5279c64`, assessed medium/under-budget, `reviewDue=false`. Agent security/environment escalation requires independent verification; no native review consent or approval claimed. |

## What browser acceptance covers

- Offline brief loading, six demo proposals, 15 pairwise comparisons, expand/select and actual downloads of all four artifacts.
- Consistent spec/manifest references and exported CSS containing the selected accent.
- Search, empty search/reset, status filtering, keyboard navigation, rejected/accepted employee forms, unchanged count on rejection, updated count on success and independent preview state.
- Comparison frames and all six standalone renderer families at 1440×900, 768×1024 and 390×844 without accidental page/preview overflow.
- Mobile menu/select/tab interaction and selected-state feedback. Drawer assertions explicitly account for the menu closing after selection.
- Axe scans for all six mobile standalone previews and the blank Studio. These checks are not WCAG certification.
- Missing credentials, provider errors, retry with preserved brief, validated mocked output and rejection of malformed mocked output.
- No page exceptions or relevant console errors in the observed offline/export and standalone-preview journeys.

## Screenshots

`reports/screenshots/final/` contains 18 screenshots: six families at each of the three exact viewport sizes. Tests open the public **Open preview** action and check PNG dimensions. Earlier `reports/screenshots/{desktop,tablet,mobile}-*.png` captures were clipped by comparison frames and are not full-canvas visual evidence. All reports are ignored by Git and can be regenerated with Playwright.

## Independent verification — isolation resolved

### First attempt (PARTIAL, retained as history)

Candidate `db2ed49ebc749d88e3abf698cd8af66c56341850`, baseline `ddb98fd`, was archived into `/tmp/ai-design-verify.Ur9mC6`. Required commands ran separately with 30-second tool timeouts: unit tests (21), typecheck, formatting, production build and E2E (5, 7.5 seconds) all exited 0, with no stderr. The verifier reviewed security/runtime boundaries and all six desktop compositions; it inspected all 18 PNG dimensions. No material product blocker was identified. Lock readback checked 56 installed versions with zero mismatches or missing nonoptional packages. The browser bundle did not contain credential variables, the OpenAI endpoint or authorization/test-secret markers.

However, linked `node_modules` permitted writes in the original checkout's `node_modules/.vite/`: the Vitest results cache and Vite dependency metadata/JavaScript/source maps. These are ignored generated caches, not source/committed changes. They were left untouched. No cleanup, setup change, rerun, new probe or native review followed discovery.

**Historical missing proof:** the five required checks completing with every generated output confined to scratch. The human explicitly authorized a new narrowly scoped verification using private dependencies/cache/temp paths, no source correction, package installation or source-cache cleanup.

Evidence: `/tmp/ai-design-verify.Ur9mC6/verification/{unit,typecheck,format,build,e2e}.{stdout,stderr}`. Scratch evidence may be removed by runtime cleanup; this report preserves the observed results.

### Fresh authorized attempt (PASS)

Candidate `db2ed49` was archived into `/tmp/ai-design-isolated.htjbvb`. Dependencies were copied with `rsync` excluding generated caches, not symlinked or hardlinked. Before execution, 2,209 copied files and 12 internal relative symlinks were inspected: zero external/unsafe symlinks and zero shared source-file inodes. HOME, npm/XDG caches, temporary paths and Node compile cache were private. The installed browser was referenced read-only; no download, installation, source/config change or retry occurred.

All required commands ran separately within explicit 30-second tool timeouts: unit 21 (1.350 s), typecheck (1.239 s), formatting (0.553 s), build (1.437 s), and E2E 5 (7.999 s wall / 7.5 s suite). All exited 0; all stderr files were empty. Build sizes matched the earlier result. Port 5173 was unoccupied before and after; the browser suite used its own scratch server.

All outputs stayed private. Before/after path, nanosecond mtime, size and SHA-256 comparisons of the 19 previously affected source-cache files found zero additions/removals/changes. Source Git status and the complete tracked binary diff hash also remained identical. No earlier caches were cleaned. This new evidence resolves the missing isolation proof without erasing the initial PARTIAL result.

Evidence: `/tmp/ai-design-isolated.htjbvb/verification/`, including per-command stdout/stderr/result JSON, dependency-copy data, source-before/after snapshots and `isolation-result.json`. Temporary evidence is runtime-owned; this report preserves the observed result. No native review, publishing or product correction occurred in either verification attempt.

## Failure history — preserved, not counted as passes

1. The first worker browser command hit its 30-second shell timeout without final totals.
2. An explicitly authorized parent continuation completed with 3 passed/1 failed: an implicit exact-label selector did not locate the status control. Visual inspection also found clipped element captures.
3. The first bounded correction used role selectors and added schema/size-validated standalone previews. New unit tests observed RED, then GREEN. Browser acceptance then failed because standalone pages lacked an `h1`.
4. The second bounded correction added an accessible standalone title. The next run exposed Task-led desk's `h1`→`h3` heading-order defect. The authorized two-correction cycle ended; no automatic continuation occurred.
5. The human explicitly authorized one heading correction. Employees/Add employee became peer `h2` headings while retaining their prior 1.2em visual size. The all-family regression observed RED `[2,3,3]` vs `[2,2,2]`, then GREEN. Axe passed that layout, but a separate E2E assertion expected the Employees button to remain visible after the drawer closed.
6. The human explicitly authorized correcting only that assertion and completing pending checks. The test now checks selected state with hidden inclusion for drawers, collapsed Menu state, hidden navigation and visible `Viewing Employees`. No application navigation changed. All five E2E tests and the chained final build passed.

Previous failed or skipped commands are not retroactively reported as successful. The passing final run supplies new evidence for this candidate.

## Limitations and human judgment

- Six curated demo specifications are structured data, not generated code or proof of novel creativity. Edited briefs still use the employee preview fixture in demo.
- Fingerprints are declared metadata; similarity and token contrast are heuristics, not rendered-structure or WCAG certification. Human design review remains necessary.
- Rendering uses six controlled family layouts, not a general-purpose layout engine. Mobile navigation is a menu, select or compact inline tabs; `bottom` does not mean a fixed screen-bottom bar. Visual order can differ from DOM order and deserves manual keyboard review.
- Records and selections are session-only. No persistence, migrations, MCP, cloud or production deployment is implemented.
- Real-provider compatibility and quality remain unverified without a configured account. Client disconnect does not cancel an already-running provider pipeline; per-call timeouts bound it.
- Origin/Host checks protect the browser-facing loopback boundary, not against hostile local processes.
