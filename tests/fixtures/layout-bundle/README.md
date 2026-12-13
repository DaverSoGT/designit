# Layout quality fixtures

Free documents for `tests/e2e/layout-quality.spec.ts`; the spec attaches them to the proposals of `design/generated/shared-workshop/bundle.json`. Every defective file is `clean.html` plus one defect, so each fails the rule it names.

- `clean.html`: centred 880 px column, 16 px body text, two cards; passes at 1118 px and 322 px.
- `tiny-label.html`: adds a 6 px line (rule `font-size`).
- `asymmetric.html`: column pushed left, 24 px left margin against about 40% of the frame on the right (rule `margin`).
- `empty-half.html`: text in the left half only, the right half empty for the height of the page (rule `empty-area`, desktop frame).
- `overlap.html`: hour labels with a negative margin that draw over each other (rule `crossing`).
- `crossing.html`: a no-wrap 56 px price inside a 120 px box (rule `crossing`).

## Views

Free documents with declared `views` for the per-view checks (`tests/cli/check-views-run.test.ts`, `tests/e2e/layout-quality.spec.ts`). Every document routes by hash (`#/`, `#/reports`, `#/settings`) and shows one `<section>` at a time. The tests declare the views next to the document: `views-clean` (home, reports, settings), the others (home, settings).

- `views-clean.html`: three clean views; passes at 1118 px and 322 px in each.
- `views-second-fails.html`: the home view is clean; the settings view adds a 6 px line 100 ms after the hash changes (rule `font-size`), so only a check that switches to the view and waits for it finds it.
- `views-hang.html`: the home view is clean; switching to settings blocks the page in an endless loop (the check must report a `timeout`, not hang).
- `views-never-settles.html`: clean views plus a bar that resizes every 40 ms for ever (the check waits a bounded time for the layout to settle, then measures).
