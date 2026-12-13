/**
 * Accessibility check of the free documents of a bundle (pure, no browser):
 * the shaping of axe-core's violations into findings, the keyboard-trap
 * detector and the report. The runner (scripts/check-a11y.ts) renders each
 * declared view at both frame widths, runs axe in the page and presses Tab and
 * Shift+Tab; it hands the raw results to the functions here.
 *
 * Blocker policy (the human's choice, «Solo lo roto»): an axe violation with
 * `serious` or `critical` impact and a keyboard trap are hard findings and fail
 * the check; `moderate` and `minor` violations, focus held in a modal dialog
 * (`modal-focus`) and a view that was still changing when it was checked, are
 * warnings (advisories) that never change the outcome.
 */
import { VIEWS, type ViewName } from "./layout-quality";
import type { DeclaredView } from "./check-views";

export type A11yImpact = "critical" | "serious" | "moderate" | "minor";
/** Impacts that fail the check; the others are advisories. */
export const BLOCKING_IMPACTS: readonly A11yImpact[] = ["serious", "critical"];
const isImpact = (value: unknown): value is A11yImpact =>
  value === "critical" ||
  value === "serious" ||
  value === "moderate" ||
  value === "minor";

/** At most this many selectors are listed per finding; `nodes` counts them all. */
export const MAX_TARGETS_PER_FINDING = 3;
/** A listed selector is cut to this many characters. */
export const MAX_TARGET_CHARS = 100;
/** Findings printed per view in the plain report; the rest are counted (the JSON lists them all). */
export const MAX_REPORT_LINES_PER_VIEW = 12;

export interface A11yFinding {
  /** An axe rule id (`button-name`), or `keyboard-trap`, `modal-focus`, `unsettled`, `timeout`. */
  rule: string;
  /** axe's impact; absent for the other findings. */
  impact?: A11yImpact;
  message: string;
  /** Where axe explains the rule. */
  helpUrl?: string;
  /** Short selectors of the elements (at most MAX_TARGETS_PER_FINDING), never their HTML. */
  targets?: string[];
  /** How many elements the rule matched. */
  nodes?: number;
  detail?: Record<string, number | string>;
  /** The declared view (id and route) the finding belongs to; absent for a document without views. */
  viewId?: string;
  route?: string;
}

/** What the page hands back for one axe violation: axe's own fields, trimmed (no HTML, no node summaries). */
export interface AxeViolation {
  id: string;
  impact?: string | null;
  help: string;
  helpUrl: string;
  /** Only the first nodes are sent; `nodeCount` is how many matched. */
  nodes: { target?: unknown }[];
  nodeCount?: number;
}

const flatten = (value: unknown): string[] =>
  Array.isArray(value) ? value.flatMap(flatten) : [String(value)];
const shortSelector = (target: unknown) => {
  const text = flatten(target).join(" >> ");
  return text.length > MAX_TARGET_CHARS
    ? `${text.slice(0, MAX_TARGET_CHARS - 1)}…`
    : text;
};

/** Hard findings (serious and critical) and warnings (moderate, minor, or no impact) from axe's violations. */
export function shapeAxeViolations(violations: AxeViolation[]): {
  errors: A11yFinding[];
  warnings: A11yFinding[];
} {
  const errors: A11yFinding[] = [];
  const warnings: A11yFinding[] = [];
  for (const violation of violations) {
    const impact = isImpact(violation.impact) ? violation.impact : undefined;
    const finding: A11yFinding = {
      rule: violation.id,
      ...(impact && { impact }),
      message: violation.help,
      helpUrl: violation.helpUrl,
      targets: violation.nodes
        .slice(0, MAX_TARGETS_PER_FINDING)
        .map((node) => shortSelector(node.target ?? []))
        .filter((selector) => selector !== ""),
      nodes: violation.nodeCount ?? violation.nodes.length,
    };
    (impact && BLOCKING_IMPACTS.includes(impact) ? errors : warnings).push(
      finding,
    );
  }
  return { errors, warnings };
}

// --- Keyboard traps ----------------------------------------------------------

/** Where focus was after one Tab (or Shift+Tab) press. */
export type TabState =
  /** The page no longer has focus (it went to the browser, or the page ended): the ordinary end of the tab order. */
  | { at: "outside" }
  /** The page has focus but no element does. */
  | { at: "document" }
  | {
      at: "element";
      /** Stable per element for one page. */
      id: number;
      /** A short selector of the element. */
      label: string;
      /** The modal dialog the element is inside, when it is inside one, and a short label of that dialog. */
      modal?: number;
      modalLabel?: string;
      /** How many Tab presses the element may take by itself (a time or date field has one stop per segment); default 1. */
      parts?: number;
    };

/** Same element focused after this many presses in a row: focus does not move on. An element that takes `parts` presses by itself (a time field) is stuck after `parts` + STUCK_PRESSES - 1. */
export const STUCK_PRESSES = 3;

export interface TrapSuspect {
  kind: "stuck" | "cycle";
  /** The elements held (the repeating ones; the one stuck on). */
  labels: string[];
  /** Set when every element held is in the same modal dialog (focus contained in a dialog is not a trap: see `judgeRun`). */
  modal?: number;
  /** Focus stayed on the document itself, not on an element. */
  onDocument?: boolean;
  /** For `stuck`: how many presses in a row left focus where it was. */
  presses?: number;
}

/**
 * The first place in a run of presses where focus looks held: it stays on one
 * element (or on the document) for STUCK_PRESSES presses, or it comes back to
 * an element it already visited without leaving the page in between (the
 * browser's own order leaves the page after the last stop, so a return means a
 * script moved focus). Whether that is a trap depends on what else could be
 * focused: see `judgeRun`.
 */
export function suspectTrap(states: TabState[]): TrapSuspect | undefined {
  let run: Extract<TabState, { at: "element" }>[] = [];
  let previous: string | number | undefined;
  let same = 0;
  for (const state of states) {
    if (state.at === "outside") {
      run = [];
      previous = undefined;
      same = 0;
      continue;
    }
    const key = state.at === "document" ? "document" : state.id;
    same = key === previous ? same + 1 : 1;
    const consecutive = key === previous;
    previous = key;
    const parts = state.at === "element" ? (state.parts ?? 1) : 1;
    if (same >= parts + STUCK_PRESSES - 1)
      return state.at === "document"
        ? { kind: "stuck", labels: [], onDocument: true, presses: same }
        : {
            kind: "stuck",
            presses: same,
            labels: [state.label],
            ...(state.modal !== undefined && { modal: state.modal }),
          };
    if (state.at !== "element" || consecutive) continue;
    const first = run.findIndex((seen) => seen.id === state.id);
    if (first >= 0) {
      const held = run.slice(first);
      const modal = held[0]!.modal;
      return {
        kind: "cycle",
        labels: held.map((seen) => seen.label),
        ...(modal !== undefined &&
          held.every((seen) => seen.modal === modal) && { modal }),
      };
    }
    run.push(state);
  }
  return undefined;
}

export type Direction = "forward" | "backward";

export interface TabRun {
  states: TabState[];
  /** Focusable elements this run never reached (the runner checks only when `suspectTrap` suspects something). */
  unreached?: number;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Focus held in a modal dialog: an advisory, never a trap (WCAG 2.1.2: a dialog is expected to contain focus while it offers a way out, which the check cannot judge). */
const modalWarning = (label: string): A11yFinding => ({
  rule: "modal-focus",
  message:
    "Focus stays inside a modal dialog; make sure Escape or a visible close control dismisses it.",
  targets: [label],
});

/**
 * Tab stops of a run and, when focus is held, the trap. A trap: focus that
 * does not move on, or a cycle that leaves focusable elements out of reach.
 * Not a trap, but a `modal-focus` warning: focus held in one modal dialog, that
 * is, every element the pass reached is inside the same dialog (a loop inside it,
 * or an order the browser's own chrome interrupts). Not a trap and no warning:
 * a loop inside a dialog after the pass reached elements outside it, or a pass
 * with no loop that visits controls in different dialogs. Not a trap at all: a
 * cycle through everything that can be focused.
 */
export function judgeRun(
  direction: Direction,
  run: TabRun,
): { stops: number; trap?: A11yFinding; warning?: A11yFinding } {
  const elements = run.states.flatMap((state) =>
    state.at === "element" ? [state] : [],
  );
  const stops = new Set(elements.map((state) => state.id)).size;
  const suspect = suspectTrap(run.states);
  // A modal advisory means focus stayed in one dialog: every element the pass reached is inside the same one.
  const first = elements[0]?.modal;
  if (first !== undefined && elements.every((s) => s.modal === first))
    return {
      stops,
      warning: modalWarning(elements[0]!.modalLabel ?? "dialog"),
    };
  // A loop inside a dialog after the pass reached other elements is the documented outside-focus exception: neither a trap nor a warning.
  if (!suspect || suspect.modal !== undefined) return { stops };
  const key = direction === "forward" ? "Tab" : "Shift+Tab";
  const unreached = run.unreached ?? 0;
  const labels = suspect.labels.slice(0, MAX_TARGETS_PER_FINDING);
  const held = labels.join(", ");
  let message: string;
  if (suspect.onDocument) {
    if (unreached < 1) return { stops };
    message = `${key} never moves focus onto the page although it has ${plural(unreached, "focusable element")}`;
  } else if (suspect.kind === "cycle") {
    if (unreached < 1) return { stops };
    message = `focus cycles through ${plural(suspect.labels.length, "element")} (${held}) and never reaches ${plural(unreached, "other focusable element")}`;
  } else {
    message = `focus stays on ${held} for ${suspect.presses} ${key} presses in a row`;
  }
  return {
    stops,
    trap: {
      rule: "keyboard-trap",
      message,
      targets: labels,
      detail: {
        direction,
        kind: suspect.kind,
        ...(run.unreached !== undefined && { unreached }),
      },
    },
  };
}

// --- Report ------------------------------------------------------------------

/** What the runner measured in one view at one frame width. */
export interface ViewA11yMeasurement {
  /** axe's violations. */
  violations: AxeViolation[];
  keyboard: {
    /** Distinct elements Tab reached, forward and backward. */
    tabStops: number;
    tabStopsBackward: number;
    /** The probe stopped at its step bound before the tab order ended. */
    capped?: boolean;
    /** Trap findings (hard), from `judgeRun`. */
    traps: A11yFinding[];
    /** Advisories of the probe (`modal-focus`), from `judgeRun`. */
    notes?: A11yFinding[];
  };
  /** Set when the view was still changing when the wait after the hash switch hit its cap: the ms waited. */
  unsettledMs?: number;
}

export interface DocumentA11yMeasurements {
  id: string;
  /** A document with declared views: each view at each frame width, in declaration order (the first is the initial view). */
  declared?: {
    view: DeclaredView;
    frames: Record<ViewName, ViewA11yMeasurement>;
  }[];
  /** A document without declared views. */
  views?: Record<ViewName, ViewA11yMeasurement>;
  /** Set when the document exceeded its time budget: nothing of it is reported but this. */
  timeout?: string;
  /** Wall time spent on the document, ms. */
  elapsedMs?: number;
}

export interface ViewA11yReport {
  /** The frame width this entry was measured at. */
  view: ViewName;
  documentView?: DeclaredView;
  viewport: { width: number; height: number };
  tabStops: number;
  tabStopsBackward: number;
  tabStopsCapped?: true;
  /** Hard findings: any one fails the check. */
  errors: A11yFinding[];
  /** Advisories: reported, never change the outcome. */
  warnings: A11yFinding[];
}

export interface A11yViewResult extends DeclaredView {
  ok: boolean;
  errorCount: number;
  warningCount: number;
  /** The most Tab stops either width reached. */
  tabStops: number;
}

export interface A11yDocumentReport {
  id: string;
  ok: boolean;
  errorCount: number;
  warningCount: number;
  /** Findings of the document as a whole (the time budget); empty when it was checked. */
  errors: A11yFinding[];
  views: ViewA11yReport[];
  /** Per declared view, both widths together; absent for a document without declared views. */
  viewResults?: A11yViewResult[];
  elapsedMs?: number;
}

export interface A11yReport {
  /** False when any document has a hard finding. */
  ok: boolean;
  errorCount: number;
  warningCount: number;
  documents: A11yDocumentReport[];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const WIDTHS = Object.keys(VIEWS) as ViewName[];

function evaluateView(
  width: ViewName,
  measured: ViewA11yMeasurement,
  view?: DeclaredView,
): ViewA11yReport {
  const where = view ? { viewId: view.id, route: view.route } : {};
  const axe = shapeAxeViolations(measured.violations);
  const stamp = (findings: A11yFinding[]) =>
    findings.map((finding) => ({ ...finding, ...where }));
  const unsettled: A11yFinding[] =
    measured.unsettledMs === undefined
      ? []
      : [
          {
            rule: "unsettled",
            message: `still changing after waiting ${measured.unsettledMs} ms; checked as it stood`,
            detail: { waitedMs: measured.unsettledMs },
          },
        ];
  return {
    view: width,
    ...(view && { documentView: view }),
    viewport: VIEWS[width],
    tabStops: measured.keyboard.tabStops,
    tabStopsBackward: measured.keyboard.tabStopsBackward,
    ...(measured.keyboard.capped && { tabStopsCapped: true as const }),
    errors: stamp([...axe.errors, ...measured.keyboard.traps]),
    warnings: stamp([
      ...axe.warnings,
      ...(measured.keyboard.notes ?? []),
      ...unsettled,
    ]),
  };
}

function evaluateDocument(item: DocumentA11yMeasurements): ViewA11yReport[] {
  if (item.declared)
    return item.declared.flatMap(({ view, frames }) =>
      WIDTHS.map((width) => evaluateView(width, frames[width], view)),
    );
  if (item.views)
    return WIDTHS.map((width) => evaluateView(width, item.views![width]));
  throw new Error(`${item.id}: nothing was measured`);
}

export function checkA11y(items: DocumentA11yMeasurements[]): A11yReport {
  const documents = items.map((item): A11yDocumentReport => {
    const timeout: A11yFinding[] = item.timeout
      ? [{ rule: "timeout", message: item.timeout }]
      : [];
    const views = item.timeout ? [] : evaluateDocument(item);
    const errorCount = sum(views.map((v) => v.errors.length)) + timeout.length;
    const viewResults = item.declared?.map(({ view }): A11yViewResult => {
      const own = views.filter((v) => v.documentView?.id === view.id);
      const errors = sum(own.map((v) => v.errors.length));
      return {
        id: view.id,
        route: view.route,
        ok: errors === 0,
        errorCount: errors,
        warningCount: sum(own.map((v) => v.warnings.length)),
        tabStops: Math.max(0, ...own.map((v) => v.tabStops)),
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

/** The document controls labels, ids and selectors: a control character (a newline, an escape sequence) must not rewrite or hide lines of the report. */
// eslint-disable-next-line no-control-regex
const printable = (text: string) =>
  text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ");

export function formatA11yReport(report: A11yReport): string {
  const failing = report.documents.filter((d) => !d.ok).length;
  const count = plural(report.documents.length, "document");
  const warnings = plural(report.warningCount, "warning");
  const summary = !report.ok
    ? `A11y: FAIL (${plural(report.errorCount, "error")}, ${warnings}; ${failing} of ${count} failing)`
    : report.warningCount
      ? `A11y: PASS with ${warnings} (${count})`
      : `A11y: PASS (${count})`;
  const where = (v: ViewA11yReport) =>
    v.documentView ? `view ${v.documentView.id} #${v.documentView.route} ` : "";
  const stats = (v: ViewA11yReport) =>
    `${where(v)}${v.view} ${v.viewport.width}px: ${plural(v.tabStops, "tab stop")}${v.tabStopsCapped ? " (probe bound reached)" : ""}`;
  const line = (v: ViewA11yReport, kind: string, f: A11yFinding) => {
    const listed = f.targets?.length ? ` [${f.targets.join(", ")}]` : "";
    const more =
      f.nodes !== undefined && f.targets && f.nodes > f.targets.length
        ? ` (${f.nodes} elements)`
        : "";
    return printable(
      `      ${kind} ${v.view} ${f.rule}${f.impact ? ` ${f.impact}` : ""}${v.documentView ? ` (view ${v.documentView.id} #${v.documentView.route})` : ""}: ${f.message}${listed}${more}${f.helpUrl ? ` ${f.helpUrl}` : ""}`,
    );
  };
  return [
    summary,
    ...report.documents.flatMap((d) => [
      `  ${printable(d.id)}: ${d.ok ? (d.warningCount ? "PASS with warnings" : "PASS") : "FAIL"}`,
      ...d.errors.map((f) => printable(`      error ${f.rule}: ${f.message}`)),
      ...d.views.flatMap((v) => {
        const lines = [
          ...v.errors.map((f) => line(v, "error", f)),
          ...v.warnings.map((f) => line(v, "warning", f)),
        ];
        const shown = lines.slice(0, MAX_REPORT_LINES_PER_VIEW);
        return [
          `    ${stats(v)}`,
          ...shown,
          ...(lines.length > shown.length
            ? [
                `      … ${lines.length - shown.length} more findings (--json lists them all)`,
              ]
            : []),
        ];
      }),
    ]),
  ].join("\n");
}
