# Layout quality fixtures

Free documents for `tests/e2e/layout-quality.spec.ts`; the spec attaches them to the proposals of `design/generated/shared-workshop/bundle.json`. Every defective file is `clean.html` plus one defect, so each fails the rule it names.

- `clean.html`: centred 880 px column, 16 px body text, two cards; passes at 1118 px and 322 px.
- `tiny-label.html`: adds a 6 px line (rule `font-size`).
- `asymmetric.html`: column pushed left, 24 px left margin against about 40% of the frame on the right (rule `margin`).
- `empty-half.html`: text in the left half only, the right half empty for the height of the page (rule `empty-area`, desktop frame).
- `overlap.html`: hour labels with a negative margin that draw over each other (rule `crossing`).
- `crossing.html`: a no-wrap 56 px price inside a 120 px box (rule `crossing`).
