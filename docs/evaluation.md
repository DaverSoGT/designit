# v0.1 verification

The complete functional suite now passes. Independent security/environment verification is still pending, so final acceptance is not yet claimed.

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
| Independent security/environment verification | Required, pending. |
| Real configured model | Not exercised: no credentials or paid requests used. |
| Native review | Prior committed slices assessed medium/under-budget, `reviewDue=false`; final source assessment is pending. No review consent or approval claimed. |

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
