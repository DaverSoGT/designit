/**
 * Layout quality of rendered free-mode documents (pure, no browser).
 *
 * The runner (scripts/check-layout.ts) renders each composed document in a
 * 1118 px (desktop Use view) and a 322 px (mobile Use view) wide frame, and a
 * mobile surface in a 390 x 844 phone frame too, and hands this module plain
 * measurements in document coordinates: visible text boxes with their
 * computed font size, non-text blocks, the page height. Six
 * rules turn them into findings: minimum text size, text crossing its
 * container, text overlapping text (hard: they fail the check), and side
 * margins, page height and large empty areas (warnings only). Like the
 * distinctiveness check these are heuristics tuned to the defects a human
 * reported (uneven or missing margins, empty half-columns, very tall pages,
 * 4-6 px text, labels crossing their containers); they are not a measure of
 * taste and a pass does not mean the layout is good.
 *
 * A document that declares `views` (src/core/check-views.ts) is measured in
 * every one of them at every width, and each finding carries the view id and
 * route; the page-height limit applies to each view on its own. A document
 * that exceeded its time budget is one more hard finding, `timeout`; a view
 * still changing when the wait for it to settle ran out is a warning,
 * `unsettled` (it was measured as it stood).
 */
import type { DeclaredView } from "./check-views";
import { MOBILE_SURFACE_SIZE } from "./surface-size";

/** Text: visible text below this computed size (px) is a finding. */
export const FONT_MIN_PX = 11;
/** Crossing: text may extend this far (px) beyond its container or the frame (glyph overshoot, sub-pixel rounding). */
export const CROSSING_TOLERANCE_PX = 1.5;
/** Overlap: two text boxes overlap when their intersection is at least this share of the smaller box (and at least 2x2 px). */
export const OVERLAP_MIN_RATIO = 0.25;
/** Overlap and container checks: boxes are compared after trimming this share of their height from top and bottom (the content box is taller than the ink, so tight display leading is neither an overlap nor a crossing). Horizontal extents are not trimmed. */
export const INK_INSET_RATIO = 0.2;
/** Margins: each side margin must be at least max(MARGIN_MIN_PX, MARGIN_MIN_RATIO x frame width). */
export const MARGIN_MIN_PX = 12;
export const MARGIN_MIN_RATIO = 0.02;
/** Margins: |left - right| may be at most this share of the frame width. */
export const MARGIN_MAX_ASYMMETRY_RATIO = 0.15;
/**
 * Page height: maximum page length in frame viewports (page height / frame
 * height), per view. The landings have up to ten blocks, so about one frame per
 * block is the longest page that still reads as one page; the 322 px column is
 * roughly twice as tall as the 1118 px one for the same content. (A first
 * guess of 6 and 12 flagged almost every page of the local rounds, which says
 * nothing; see the calibration in docs/agent-visual-session.md.)
 */
export const PAGE_MAX_VIEWPORTS = { desktop: 10, mobile: 20 } as const;
/** Empty area: occupancy grid cell (px). */
export const EMPTY_CELL_PX = 8;
/** Empty area: an empty rectangle inside the content at least this share of the frame width wide and this share of the frame height tall is a finding. */
export const EMPTY_MIN_WIDTH_RATIO = 0.35;
export const EMPTY_MIN_HEIGHT_RATIO = 0.5;

/** Frames the runner renders in: the Use view's frame at desktop and 390 px page widths, and its phone frame. */
export const VIEWS = {
  desktop: { width: 1118, height: 720 },
  mobile: { width: 322, height: 680 },
  phone: MOBILE_SURFACE_SIZE,
} as const;
export type ViewName = keyof typeof VIEWS;
/** What was measured per frame; `phone` only for a mobile surface. */
export type Frames<T> = Record<"desktop" | "mobile", T> & { phone?: T };
/** The frames a proposal of this surface (`free.surface`) is rendered in. */
export const framesFor = (surface?: string): ViewName[] =>
  surface === "mobile" ? ["desktop", "mobile", "phone"] : ["desktop", "mobile"];
/** The frames that were measured, in VIEWS order. */
export const measuredFrames = <T>(frames: Frames<T>): [ViewName, T][] =>
  (Object.keys(VIEWS) as ViewName[]).flatMap((name) => {
    const measured = frames[name];
    return measured === undefined ? [] : [[name, measured]];
  });

/** Document coordinates, px. */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** One visible line box of text. Excludes aria-hidden decoration and visually-hidden text (the runner filters them). */
export interface TextBox {
  text: string;
  /** Computed font size, px. */
  size: number;
  rect: Rect;
  /** Nearest ancestor with a visible border, background or clipping, when the text must stay inside it. */
  container?: Rect;
  /** Text in a rotated or skewed element: its bounding box is not its ink, so it is left out of the overlap check. */
  rotated?: boolean;
  /** Text under position: fixed: it floats over the page by design, so it is left out of the overlap check. */
  floating?: boolean;
}
/** Visible non-text content: graphics, or painted boxes (card backgrounds, borders) that are not page-sized. */
export interface Block {
  kind: "visual" | "box";
  rect: Rect;
  /** False for decorative (aria-hidden) or full-bleed graphics: they fill space but do not count toward the side margins. Default true. */
  margin?: boolean;
}
export interface LayoutMeasurement {
  viewport: { width: number; height: number };
  pageHeight: number;
  texts: TextBox[];
  blocks: Block[];
  /** Set when the view was still changing when the wait for it to settle hit its cap: the ms waited. */
  unsettledMs?: number;
}

export type LayoutRule =
  | "font-size"
  | "crossing"
  | "overlap"
  | "margin"
  | "page-height"
  | "empty-area"
  | "unsettled"
  | "timeout";
/**
 * Outcome classification (the human's choice: hard on text, warning on space).
 * A hard rule is a finding in `errors` and fails the check (exit 1): text
 * below FONT_MIN_PX, text crossing its container or the frame edge, text
 * overlapping text. Spacing is judgement: margins, empty areas and page length
 * are reported in `warnings` and never change the exit code.
 */
export const HARD_RULES = ["font-size", "crossing", "overlap"] as const;
export const WARNING_RULES = [
  "margin",
  "empty-area",
  "page-height",
  "unsettled",
] as const;
const isHard = (rule: LayoutRule) =>
  (HARD_RULES as readonly LayoutRule[]).includes(rule);
export interface Finding {
  rule: LayoutRule;
  message: string;
  detail?: Record<string, number | string>;
  /** The declared view (id and route) the finding belongs to; absent for a document without views. */
  viewId?: string;
  route?: string;
}
export interface ViewReport {
  /** The frame width this entry was measured at (not the document's declared view). */
  view: ViewName;
  /** The declared view of the document this entry measures; absent for a document without views. */
  documentView?: DeclaredView;
  viewport: { width: number; height: number };
  pageHeight: number;
  pageViewports: number;
  minFont: { size: number; text: string } | null;
  margins: { left: number; right: number } | null;
  /** Hard findings: any one fails the check. */
  errors: Finding[];
  /** Warnings: reported for review, never change the outcome. */
  warnings: Finding[];
}

const round = (value: number, places = 1) => {
  const k = 10 ** places;
  return Math.round(value * k) / k;
};
const clip = (text: string, length = 40) =>
  text.length > length ? `${text.slice(0, length - 1)}…` : text;
const area = (r: Rect) =>
  Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);

function fontFindings(texts: TextBox[]): Finding[] {
  const small = texts
    .filter((t) => t.size < FONT_MIN_PX)
    .sort((a, b) => a.size - b.size);
  if (!small.length) return [];
  const examples = small
    .slice(0, 3)
    .map((t) => `“${clip(t.text)}” ${round(t.size)}px`)
    .join(", ");
  return [
    {
      rule: "font-size",
      message: `${small.length} text box(es) below ${FONT_MIN_PX}px, smallest: ${examples}`,
      detail: { count: small.length, smallest: round(small[0]!.size) },
    },
  ];
}

/** At most this many findings per rule are listed individually; the rest are counted in one line. */
export const MAX_FINDINGS_PER_RULE = 8;
function capped(rule: LayoutRule, items: Finding[]): Finding[] {
  if (items.length <= MAX_FINDINGS_PER_RULE) return items;
  return [
    ...items.slice(0, MAX_FINDINGS_PER_RULE),
    {
      rule,
      message: `${items.length - MAX_FINDINGS_PER_RULE} more ${rule} finding(s) not listed`,
      detail: { more: items.length - MAX_FINDINGS_PER_RULE },
    },
  ];
}

function crossingFindings(texts: TextBox[], width: number): Finding[] {
  const found: Finding[] = [];
  const tol = CROSSING_TOLERANCE_PX;
  for (const t of texts) {
    const { rect: r, container: c } = t;
    const name = `“${clip(t.text)}”`;
    if (r.right > width + tol || r.left < -tol)
      found.push({
        rule: "crossing",
        message: `${name} crosses the frame edge (${round(r.left)}..${round(r.right)} of ${width}px)`,
        detail: {
          text: clip(t.text),
          left: round(r.left),
          right: round(r.right),
        },
      });
    if (!c) continue;
    const trim = INK_INSET_RATIO * (r.bottom - r.top);
    const sides = [
      ["left", c.left - r.left],
      ["right", r.right - c.right],
      ["top", c.top - (r.top + trim)],
      ["bottom", r.bottom - trim - c.bottom],
    ] as const;
    const out = sides.filter(([, overshoot]) => overshoot > tol);
    if (out.length)
      found.push({
        rule: "crossing",
        message: `${name} crosses its container (${out.map(([side, by]) => `${side} ${round(by)}px`).join(", ")})`,
        detail: {
          text: clip(t.text),
          by: round(Math.max(...out.map(([, by]) => by))),
        },
      });
  }
  const ink = (t: TextBox): Rect => {
    const trim = INK_INSET_RATIO * (t.rect.bottom - t.rect.top);
    return { ...t.rect, top: t.rect.top + trim, bottom: t.rect.bottom - trim };
  };
  const flat = texts
    .filter((t) => !t.rotated && !t.floating)
    .map((t) => ({ text: t.text, rect: ink(t) }))
    .sort((a, b) => a.rect.top - b.rect.top);
  for (let i = 0; i < flat.length; i++)
    for (let j = i + 1; j < flat.length; j++) {
      const [a, b] = [flat[i]!, flat[j]!];
      if (b.rect.top >= a.rect.bottom) break;
      const w =
        Math.min(a.rect.right, b.rect.right) -
        Math.max(a.rect.left, b.rect.left);
      const h =
        Math.min(a.rect.bottom, b.rect.bottom) -
        Math.max(a.rect.top, b.rect.top);
      if (w < 2 || h < 2) continue;
      const share = (w * h) / Math.min(area(a.rect), area(b.rect));
      if (share >= OVERLAP_MIN_RATIO)
        found.push({
          rule: "overlap",
          message: `“${clip(a.text)}” overlaps “${clip(b.text)}” (${round(share * 100, 0)}% of the smaller box)`,
          detail: { a: clip(a.text), b: clip(b.text), share: round(share, 2) },
        });
    }
  return found;
}

/** Horizontal extent of the content: text and graphics (not painted boxes). */
function extentOf(
  m: LayoutMeasurement,
): { left: number; right: number } | null {
  const rects = [
    ...m.texts.map((t) => t.rect),
    ...m.blocks
      .filter((b) => b.kind === "visual" && b.margin !== false)
      .map((b) => b.rect),
  ];
  if (!rects.length) return null;
  return {
    left: Math.min(...rects.map((r) => r.left)),
    right: Math.max(...rects.map((r) => r.right)),
  };
}

function marginFindings(
  m: LayoutMeasurement,
  extent: { left: number; right: number } | null,
): { margins: { left: number; right: number } | null; findings: Finding[] } {
  if (!extent) return { margins: null, findings: [] };
  const { width } = m.viewport;
  const margins = {
    left: round(extent.left),
    right: round(width - extent.right),
  };
  const min = Math.max(MARGIN_MIN_PX, MARGIN_MIN_RATIO * width);
  const findings: Finding[] = [];
  const low = Math.min(margins.left, margins.right);
  if (low < min)
    findings.push({
      rule: "margin",
      message: `side margins ${margins.left}px left / ${margins.right}px right; the minimum is ${round(min)}px`,
      detail: { ...margins, min: round(min) },
    });
  const max = MARGIN_MAX_ASYMMETRY_RATIO * width;
  if (Math.abs(margins.left - margins.right) > max)
    findings.push({
      rule: "margin",
      message: `uneven side margins: ${margins.left}px left vs ${margins.right}px right (difference above ${round(max)}px)`,
      detail: { ...margins, max: round(max) },
    });
  return { margins, findings };
}

/** Largest empty rectangle (px) inside the content region that is at least the minimum size, or null. */
export function emptyArea(
  m: LayoutMeasurement,
  extent: { left: number; right: number } | null,
): { left: number; top: number; width: number; height: number } | null {
  const occupied = [
    ...m.texts.map((t) => t.rect),
    ...m.blocks.map((b) => b.rect),
  ];
  if (!extent || !occupied.length) return null;
  const top = Math.max(0, Math.min(...occupied.map((r) => r.top)));
  const bottom = Math.max(...occupied.map((r) => r.bottom));
  const [cell, left] = [EMPTY_CELL_PX, Math.max(0, extent.left)];
  const cols = Math.ceil(
    (Math.min(extent.right, m.viewport.width) - left) / cell,
  );
  const rows = Math.ceil((bottom - top) / cell);
  if (cols < 1 || rows < 1) return null;
  const grid = new Uint8Array(cols * rows);
  for (const r of occupied) {
    const c0 = Math.max(0, Math.floor((r.left - left) / cell));
    const c1 = Math.min(cols, Math.ceil((r.right - left) / cell));
    const r0 = Math.max(0, Math.floor((r.top - top) / cell));
    const r1 = Math.min(rows, Math.ceil((r.bottom - top) / cell));
    for (let y = r0; y < r1; y++)
      grid.fill(1, y * cols + c0, y * cols + Math.max(c0, c1));
  }
  const minW = EMPTY_MIN_WIDTH_RATIO * m.viewport.width;
  const minH = EMPTY_MIN_HEIGHT_RATIO * m.viewport.height;
  const heights = new Array<number>(cols + 1).fill(0);
  let best: {
    left: number;
    top: number;
    width: number;
    height: number;
  } | null = null;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++)
      heights[x] = grid[y * cols + x] ? 0 : heights[x]! + 1;
    const stack: number[] = [];
    for (let x = 0; x <= cols; x++) {
      const h = x === cols ? 0 : heights[x]!;
      while (stack.length && heights[stack[stack.length - 1]!]! > h) {
        const bar = heights[stack.pop()!]!;
        const start = stack.length ? stack[stack.length - 1]! + 1 : 0;
        const [w, ht] = [(x - start) * cell, bar * cell];
        if (
          w >= minW &&
          ht >= minH &&
          (!best || w * ht > best.width * best.height)
        )
          best = {
            left: left + start * cell,
            top: top + (y - bar + 1) * cell,
            width: w,
            height: ht,
          };
      }
      stack.push(x);
    }
  }
  return best;
}

export function evaluateView(
  view: ViewName,
  m: LayoutMeasurement,
  documentView?: DeclaredView,
): ViewReport {
  const extent = extentOf(m);
  const { margins, findings: marginIssues } = marginFindings(m, extent);
  const smallest = m.texts.reduce<TextBox | null>(
    (min, t) => (!min || t.size < min.size ? t : min),
    null,
  );
  const pageViewports = m.pageHeight / m.viewport.height;
  const text = crossingFindings(m.texts, m.viewport.width);
  const findings: Finding[] = [
    ...fontFindings(m.texts),
    ...capped(
      "crossing",
      text.filter((f) => f.rule === "crossing"),
    ),
    ...capped(
      "overlap",
      text.filter((f) => f.rule === "overlap"),
    ),
    ...marginIssues,
  ];
  // Both narrow frames share the narrow-width limit.
  const maxViewports =
    PAGE_MAX_VIEWPORTS[view === "desktop" ? "desktop" : "mobile"];
  if (pageViewports > maxViewports)
    findings.push({
      rule: "page-height",
      message: `page is ${round(pageViewports)} frame heights tall (${Math.round(m.pageHeight)}px); the limit is ${maxViewports}`,
      detail: {
        viewports: round(pageViewports),
        max: maxViewports,
      },
    });
  if (m.unsettledMs !== undefined)
    findings.push({
      rule: "unsettled",
      message: `still changing after waiting ${Math.round(m.unsettledMs)} ms; measured as it stood`,
      detail: { waitedMs: Math.round(m.unsettledMs) },
    });
  const empty = emptyArea(m, extent);
  if (empty)
    findings.push({
      rule: "empty-area",
      message: `empty area ${empty.width}x${empty.height}px at x ${empty.left}, y ${empty.top} (limit ${round(EMPTY_MIN_WIDTH_RATIO * m.viewport.width)}x${round(EMPTY_MIN_HEIGHT_RATIO * m.viewport.height)}px)`,
      detail: { ...empty },
    });
  const stamp = (f: Finding): Finding =>
    documentView
      ? { ...f, viewId: documentView.id, route: documentView.route }
      : f;
  return {
    view,
    ...(documentView && { documentView }),
    viewport: m.viewport,
    pageHeight: Math.round(m.pageHeight),
    pageViewports: round(pageViewports),
    minFont: smallest
      ? { size: round(smallest.size), text: clip(smallest.text) }
      : null,
    margins,
    errors: findings.filter((f) => isHard(f.rule)).map(stamp),
    warnings: findings.filter((f) => !isHard(f.rule)).map(stamp),
  };
}

export interface DocumentMeasurements {
  id: string;
  /** A document without declared views: its one state at each frame width. */
  views?: Frames<LayoutMeasurement>;
  /** A document with declared views: each view at each frame width, in declaration order (the first is the initial view). */
  declared?: {
    view: DeclaredView;
    frames: Frames<LayoutMeasurement>;
  }[];
  /** Set when the document exceeded its time budget: nothing of it is reported but this. */
  timeout?: string;
  /** Wall time spent on the document, ms. */
  elapsedMs?: number;
}
/** The outcome of one declared view over every frame width. */
export interface ViewResult extends DeclaredView {
  ok: boolean;
  errorCount: number;
  warningCount: number;
}
export interface DocumentReport {
  id: string;
  /** False when any view has a hard finding or the document timed out. */
  ok: boolean;
  errorCount: number;
  warningCount: number;
  /** Findings of the document as a whole (the time budget); empty when it was measured. */
  errors: Finding[];
  /** One entry per frame width, and per declared view when the document declares views (each entry names its `documentView`). */
  views: ViewReport[];
  /** Per declared view, all its widths together; absent for a document without declared views. */
  viewResults?: ViewResult[];
  elapsedMs?: number;
}
export interface LayoutReport {
  /** False when any document has a hard finding; warnings never fail it. */
  ok: boolean;
  errorCount: number;
  warningCount: number;
  documents: DocumentReport[];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
function evaluateDocument(item: DocumentMeasurements): ViewReport[] {
  if (item.declared)
    return item.declared.flatMap(({ view, frames }) =>
      measuredFrames(frames).map(([width, m]) => evaluateView(width, m, view)),
    );
  if (item.views)
    return measuredFrames(item.views).map(([width, m]) =>
      evaluateView(width, m),
    );
  throw new Error(`${item.id}: nothing was measured`);
}

export function checkLayout(items: DocumentMeasurements[]): LayoutReport {
  const documents = items.map((item): DocumentReport => {
    const timeout: Finding[] = item.timeout
      ? [{ rule: "timeout", message: item.timeout }]
      : [];
    const views = item.timeout ? [] : evaluateDocument(item);
    const errorCount = sum(views.map((v) => v.errors.length)) + timeout.length;
    const viewResults = item.declared?.map(({ view }): ViewResult => {
      const own = views.filter((v) => v.documentView?.id === view.id);
      const errors = sum(own.map((v) => v.errors.length));
      return {
        id: view.id,
        route: view.route,
        ok: errors === 0,
        errorCount: errors,
        warningCount: sum(own.map((v) => v.warnings.length)),
      };
    });
    return {
      id: item.id,
      ok: errorCount === 0,
      errorCount,
      warningCount: sum(views.map((v) => v.warnings.length)),
      errors: timeout,
      views,
      ...(viewResults && !item.timeout && { viewResults }),
      ...(item.elapsedMs !== undefined && { elapsedMs: item.elapsedMs }),
    };
  });
  return {
    ok: documents.every((d) => d.ok),
    errorCount: sum(documents.map((d) => d.errorCount)),
    warningCount: sum(documents.map((d) => d.warningCount)),
    documents,
  };
}

export function formatLayoutReport(report: LayoutReport): string {
  const failing = report.documents.filter((d) => !d.ok).length;
  const count = plural(report.documents.length, "document");
  const warnings = plural(report.warningCount, "warning");
  const summary = !report.ok
    ? `Layout: FAIL (${plural(report.errorCount, "error")}, ${warnings}; ${failing} of ${count} failing)`
    : report.warningCount
      ? `Layout: PASS with ${warnings} (${count})`
      : `Layout: PASS (${count})`;
  const where = (v: ViewReport) =>
    v.documentView ? `view ${v.documentView.id} #${v.documentView.route} ` : "";
  const stats = (v: ViewReport) =>
    `${where(v)}${v.view} ${v.viewport.width}px: min text ${v.minFont?.size ?? "-"}px, margins ${v.margins ? `${v.margins.left}/${v.margins.right}` : "-"}px, page ${v.pageViewports} frames`;
  const named = (v: ViewReport, kind: string, f: Finding) =>
    `      ${kind} ${v.view} ${f.rule}${v.documentView ? ` (view ${v.documentView.id} #${v.documentView.route})` : ""}: ${f.message}`;
  return [
    summary,
    ...report.documents.flatMap((d) => [
      `  ${d.id}: ${d.ok ? (d.warningCount ? "PASS with warnings" : "PASS") : "FAIL"}`,
      ...d.errors.map((f) => `      error ${f.rule}: ${f.message}`),
      ...d.views.flatMap((v) => [
        `    ${stats(v)}`,
        ...v.errors.map((f) => named(v, "error", f)),
        ...v.warnings.map((f) => named(v, "warning", f)),
      ]),
    ]),
  ].join("\n");
}
