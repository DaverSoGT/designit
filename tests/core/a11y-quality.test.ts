import { describe, expect, it } from "vitest";
import {
  MAX_TARGETS_PER_FINDING,
  MAX_TARGET_CHARS,
  STUCK_PRESSES,
  checkA11y,
  formatA11yReport,
  judgeRun,
  shapeAxeViolations,
  suspectTrap,
  type AxeViolation,
  type TabState,
  type ViewA11yMeasurement,
} from "../../src/core/a11y-quality";

const violation = (
  id: string,
  impact: string | null,
  targets: unknown[] = [["#x"]],
): AxeViolation => ({
  id,
  impact,
  help: `${id} help`,
  helpUrl: `https://dequeuniversity.com/rules/axe/4.14/${id}`,
  nodes: targets.map((target) => ({ target: target as unknown[] })),
});

describe("shapeAxeViolations", () => {
  it("makes serious and critical violations hard findings and moderate and minor ones warnings", () => {
    const { errors, warnings } = shapeAxeViolations([
      violation("button-name", "critical"),
      violation("color-contrast", "serious"),
      violation("region", "moderate"),
      violation("tabindex", "minor"),
    ]);
    expect(errors.map((f) => [f.rule, f.impact])).toEqual([
      ["button-name", "critical"],
      ["color-contrast", "serious"],
    ]);
    expect(warnings.map((f) => [f.rule, f.impact])).toEqual([
      ["region", "moderate"],
      ["tabindex", "minor"],
    ]);
  });

  it("carries the rule id, impact, short selectors, node count and the help URL, and nothing else from axe", () => {
    const [finding] = shapeAxeViolations([
      violation("image-alt", "critical", [["img"], [".hero > img"]]),
    ]).errors;
    expect(finding).toEqual({
      rule: "image-alt",
      impact: "critical",
      message: "image-alt help",
      helpUrl: "https://dequeuniversity.com/rules/axe/4.14/image-alt",
      targets: ["img", ".hero > img"],
      nodes: 2,
    });
  });

  it("joins nested (iframe or shadow) targets, bounds the listed selectors and truncates long ones", () => {
    const long = `#${"a".repeat(300)}`;
    const many = Array.from({ length: 7 }, (_, i) => [`#n${i}`]);
    const [finding] = shapeAxeViolations([
      violation("label", "critical", [[["#host", "input"]], [long], ...many]),
    ]).errors;
    expect(finding!.nodes).toBe(9);
    expect(finding!.targets).toHaveLength(MAX_TARGETS_PER_FINDING);
    expect(finding!.targets![0]).toBe("#host >> input");
    expect(finding!.targets![1]).toHaveLength(MAX_TARGET_CHARS);
    expect(finding!.targets![1]!.endsWith("…")).toBe(true);
  });

  it("treats a violation without an impact as a warning and tolerates a node without a target", () => {
    const { errors, warnings } = shapeAxeViolations([
      { ...violation("odd", null), nodes: [{}] },
    ]);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([
      expect.objectContaining({ rule: "odd", targets: [], nodes: 1 }),
    ]);
    expect(warnings[0]).not.toHaveProperty("impact");
  });

  it("returns nothing for a clean page", () => {
    expect(shapeAxeViolations([])).toEqual({ errors: [], warnings: [] });
  });
});

const el = (
  id: number,
  modal?: number,
): Extract<TabState, { at: "element" }> => ({
  at: "element",
  id,
  label: `el${id}`,
  ...(modal !== undefined && { modal, modalLabel: `dialog#d${modal}` }),
});
const out: TabState = { at: "outside" };
const doc: TabState = { at: "document" };

describe("suspectTrap and judgeRun", () => {
  it("lets the ordinary flow through: every stop, leave the document, come back in", () => {
    const states = [el(1), el(2), el(3), out, out, el(1), el(2), el(3)];
    expect(suspectTrap(states)).toBeUndefined();
    expect(judgeRun("forward", { states })).toEqual({ stops: 3 });
  });

  it("counts distinct tab stops and none for a page without focusable elements", () => {
    expect(judgeRun("forward", { states: [el(1), el(2), out] }).stops).toBe(2);
    expect(judgeRun("forward", { states: [out, out, out, out] })).toEqual({
      stops: 0,
    });
  });

  it("does not take one lone focusable element for a trap (it is focused, then left, again and again)", () => {
    const states = [el(1), out, out, el(1), out, out, el(1)];
    expect(suspectTrap(states)).toBeUndefined();
  });

  it("flags focus that stays on one element for STUCK_PRESSES presses in a row", () => {
    expect(STUCK_PRESSES).toBe(3);
    const states = [el(1), el(2), el(2), el(2), el(2)];
    expect(suspectTrap(states)).toMatchObject({ kind: "stuck" });
    const verdict = judgeRun("forward", { states });
    expect(verdict.stops).toBe(2);
    expect(verdict.trap).toMatchObject({
      rule: "keyboard-trap",
      targets: ["el2"],
      detail: { direction: "forward", kind: "stuck" },
    });
    expect(verdict.trap!.message).toContain(
      "focus stays on el2 for 3 Tab presses in a row",
    );
    expect(suspectTrap([el(1), el(2), el(2)])).toBeUndefined();
  });

  it("gives an element that takes several Tab presses by itself (a time field) room to do so, and flags one that stays beyond that", () => {
    const time = (id: number): TabState => ({ ...el(id), parts: 4 });
    const segments = [el(1), time(2), time(2), time(2), time(2), el(3)];
    expect(suspectTrap(segments)).toBeUndefined();
    expect(judgeRun("forward", { states: segments }).stops).toBe(3);
    const stuck = [el(1), ...Array.from({ length: 6 }, () => time(2))];
    expect(suspectTrap(stuck)).toMatchObject({ kind: "stuck", presses: 6 });
    expect(judgeRun("forward", { states: stuck }).trap!.message).toContain(
      "focus stays on el2 for 6 Tab presses in a row",
    );
    expect(suspectTrap(stuck.slice(0, 6))).toBeUndefined();
  });

  it("flags Tab that never moves focus off the document when the page has focusable elements", () => {
    const states = [doc, doc, doc, doc];
    expect(suspectTrap(states)).toMatchObject({ kind: "stuck" });
    expect(judgeRun("forward", { states, unreached: 4 }).trap).toMatchObject({
      rule: "keyboard-trap",
      detail: { kind: "stuck" },
    });
    // ...but not when there is nothing to focus.
    expect(judgeRun("forward", { states, unreached: 0 }).trap).toBeUndefined();
  });

  it("flags a cycle inside a region when focusable elements outside it are never reached", () => {
    const states = [el(1), el(2), el(3), el(4), el(3), el(4), el(3)];
    expect(suspectTrap(states)).toMatchObject({
      kind: "cycle",
      labels: ["el3", "el4"],
    });
    const verdict = judgeRun("forward", { states, unreached: 2 });
    expect(verdict.stops).toBe(4);
    expect(verdict.trap).toMatchObject({
      rule: "keyboard-trap",
      targets: ["el3", "el4"],
      detail: { direction: "forward", kind: "cycle", unreached: 2 },
    });
    expect(verdict.trap!.message).toContain(
      "focus cycles through 2 elements (el3, el4) and never reaches 2 other focusable elements",
    );
  });

  it("does not flag a cycle through everything that can be focused", () => {
    const states = [el(1), el(2), el(1), el(2)];
    expect(suspectTrap(states)).toMatchObject({ kind: "cycle" });
    expect(judgeRun("forward", { states, unreached: 0 }).trap).toBeUndefined();
  });

  const modalWarning = {
    rule: "modal-focus",
    message:
      "Focus stays inside a modal dialog; make sure Escape or a visible close control dismisses it.",
    targets: ["dialog#d9"],
  };

  it("takes focus held in a modal dialog for a warning, never a trap: a cycle, one stuck element, or a pass the browser chrome interrupts", () => {
    const cycle = [el(1, 9), el(2, 9), el(1, 9), el(2, 9)];
    expect(suspectTrap(cycle)).toMatchObject({ kind: "cycle", modal: 9 });
    expect(judgeRun("forward", { states: cycle, unreached: 5 })).toEqual({
      stops: 2,
      warning: modalWarning,
    });
    const stuck = [el(1, 9), el(1, 9), el(1, 9)];
    expect(judgeRun("backward", { states: stuck })).toEqual({
      stops: 1,
      warning: modalWarning,
    });
    // A native modal dialog: Tab leaves for the browser chrome and comes back into it.
    const native = [el(2, 9), el(3, 9), out, el(2, 9)];
    expect(suspectTrap(native)).toBeUndefined();
    expect(judgeRun("forward", { states: native })).toEqual({
      stops: 2,
      warning: modalWarning,
    });
  });

  it("gives no modal warning when focus also reaches page elements outside the dialog", () => {
    const states = [el(1), el(2, 9), el(3, 9), el(4), out];
    expect(suspectTrap(states)).toBeUndefined();
    expect(judgeRun("forward", { states })).toEqual({ stops: 4 });
  });

  it("gives no modal warning (and no trap) when the pass reaches a page element and then loops inside a dialog", () => {
    const states = [el(1), el(2, 9), el(3, 9), el(2, 9), el(3, 9)];
    expect(suspectTrap(states)).toMatchObject({ kind: "cycle", modal: 9 });
    expect(judgeRun("forward", { states, unreached: 4 })).toEqual({
      stops: 3,
    });
    const stuck = [el(1), el(2, 9), el(2, 9), el(2, 9)];
    expect(judgeRun("forward", { states: stuck })).toEqual({ stops: 2 });
  });

  it("gives no modal warning when a pass with no loop visits controls in two different dialogs", () => {
    const states = [el(1, 8), el(2, 8), el(3, 9), out];
    expect(suspectTrap(states)).toBeUndefined();
    expect(judgeRun("forward", { states })).toEqual({ stops: 3 });
  });

  it("does not excuse a cycle whose elements are not all in the same modal dialog", () => {
    const states = [el(1, 9), el(2), el(1, 9), el(2)];
    expect(suspectTrap(states)).toMatchObject({ kind: "cycle" });
    expect(suspectTrap(states)!.modal).toBeUndefined();
    const verdict = judgeRun("backward", { states, unreached: 1 });
    expect(verdict.trap).toMatchObject({
      detail: { direction: "backward", kind: "cycle" },
    });
    expect(verdict.warning).toBeUndefined();
  });

  it("reports the first trap in the sequence", () => {
    const states = [el(1), el(2), el(2), el(2), el(1), el(2), el(1)];
    expect(suspectTrap(states)).toMatchObject({ kind: "stuck" });
  });
});

const clean: ViewA11yMeasurement = {
  violations: [],
  keyboard: { tabStops: 3, tabStopsBackward: 3, traps: [] },
};
const frames = (m: ViewA11yMeasurement, mobile = m) => ({
  desktop: m,
  mobile,
});
const trapFinding = {
  rule: "keyboard-trap",
  message: "focus cycles",
  targets: ["a"],
  detail: { direction: "forward", kind: "cycle" },
};

describe("checkA11y", () => {
  const home = { id: "home", route: "/" };
  const settings = { id: "settings", route: "/settings" };

  it("passes a clean document and reports tab stops per view and width", () => {
    const report = checkA11y([
      {
        id: "p1",
        declared: [
          { view: home, frames: frames(clean) },
          { view: settings, frames: frames(clean) },
        ],
        elapsedMs: 12,
      },
    ]);
    expect(report).toMatchObject({ ok: true, errorCount: 0, warningCount: 0 });
    const [d] = report.documents;
    expect(d).toMatchObject({ id: "p1", ok: true, elapsedMs: 12, errors: [] });
    expect(
      d!.views.map((v) => [v.documentView!.id, v.view, v.viewport.width]),
    ).toEqual([
      ["home", "desktop", 1118],
      ["home", "mobile", 322],
      ["settings", "desktop", 1118],
      ["settings", "mobile", 322],
    ]);
    expect(d!.viewResults).toEqual([
      { ...home, ok: true, errorCount: 0, warningCount: 0, tabStops: 3 },
      { ...settings, ok: true, errorCount: 0, warningCount: 0, tabStops: 3 },
    ]);
  });

  it("reports a modal-focus note as a warning on its view and width: the check still passes", () => {
    const note = {
      rule: "modal-focus",
      message: "Focus stays inside a modal dialog",
      targets: ["dialog#d9"],
    };
    const report = checkA11y([
      {
        id: "p1",
        declared: [
          {
            view: home,
            frames: frames({
              ...clean,
              keyboard: { ...clean.keyboard, notes: [note] },
            }),
          },
        ],
      },
    ]);
    expect(report).toMatchObject({ ok: true, errorCount: 0, warningCount: 2 });
    expect(report.documents[0]!.views[0]!.warnings).toEqual([
      { ...note, viewId: "home", route: "/" },
    ]);
  });

  it("names the view and route on every finding and fails only on hard ones", () => {
    const bad: ViewA11yMeasurement = {
      violations: [
        violation("button-name", "critical"),
        violation("region", "moderate"),
      ],
      keyboard: { tabStops: 2, tabStopsBackward: 2, traps: [trapFinding] },
    };
    const report = checkA11y([
      {
        id: "p1",
        declared: [
          { view: home, frames: frames(clean) },
          { view: settings, frames: frames(bad, clean) },
        ],
      },
    ]);
    expect(report).toMatchObject({ ok: false, errorCount: 2, warningCount: 1 });
    const [d] = report.documents;
    const desktop = d!.views.find(
      (v) => v.documentView!.id === "settings" && v.view === "desktop",
    )!;
    expect(desktop.errors).toEqual([
      expect.objectContaining({
        rule: "button-name",
        impact: "critical",
        viewId: "settings",
        route: "/settings",
      }),
      expect.objectContaining({
        rule: "keyboard-trap",
        viewId: "settings",
        route: "/settings",
      }),
    ]);
    expect(desktop.warnings).toEqual([
      expect.objectContaining({ rule: "region", viewId: "settings" }),
    ]);
    expect(d!.viewResults!.map((v) => [v.id, v.ok, v.errorCount])).toEqual([
      ["home", true, 0],
      ["settings", false, 2],
    ]);
  });

  it("warnings alone never fail", () => {
    const warn: ViewA11yMeasurement = {
      ...clean,
      violations: [violation("region", "moderate")],
    };
    const report = checkA11y([{ id: "p1", views: frames(warn) }]);
    expect(report).toMatchObject({ ok: true, errorCount: 0, warningCount: 2 });
  });

  it("a document without views has one entry per width and no view fields", () => {
    const [d] = checkA11y([{ id: "p1", views: frames(clean) }]).documents;
    expect(d!.views.map((v) => v.view)).toEqual(["desktop", "mobile"]);
    expect(d!.views.every((v) => v.documentView === undefined)).toBe(true);
    expect(d!.viewResults).toBeUndefined();
  });

  it("flags a view that was still changing after a hash switch as a warning with the time waited", () => {
    const report = checkA11y([
      {
        id: "p1",
        declared: [
          { view: home, frames: frames(clean) },
          {
            view: settings,
            frames: frames({ ...clean, unsettledMs: 6100 }, clean),
          },
        ],
      },
    ]);
    expect(report.ok).toBe(true);
    const warnings = report.documents[0]!.views.flatMap((v) => v.warnings);
    expect(warnings).toEqual([
      expect.objectContaining({
        rule: "unsettled",
        viewId: "settings",
        route: "/settings",
        detail: { waitedMs: 6100 },
      }),
    ]);
  });

  it("reports a timeout as a hard document-level finding with nothing else", () => {
    const report = checkA11y([
      { id: "p1", timeout: "p1 did not finish within 3 s", elapsedMs: 3100 },
    ]);
    expect(report).toMatchObject({ ok: false, errorCount: 1, warningCount: 0 });
    expect(report.documents[0]).toMatchObject({
      id: "p1",
      ok: false,
      views: [],
      errors: [{ rule: "timeout", message: "p1 did not finish within 3 s" }],
    });
    expect(report.documents[0]).not.toHaveProperty("viewResults");
  });

  it("throws for a document with nothing measured", () => {
    expect(() => checkA11y([{ id: "p1" }])).toThrow("p1: nothing was measured");
  });
});

describe("formatA11yReport", () => {
  const settings = { id: "settings", route: "/settings" };
  const bad: ViewA11yMeasurement = {
    violations: [
      violation("button-name", "critical", [["button:nth-child(2)"]]),
      violation("region", "moderate"),
    ],
    keyboard: { tabStops: 4, tabStopsBackward: 4, traps: [] },
  };

  it("summarises, names view and route, lists tab stops and each finding with its selector and help URL", () => {
    const text = formatA11yReport(
      checkA11y([
        {
          id: "p1",
          declared: [
            { view: { id: "home", route: "/" }, frames: frames(clean) },
            { view: settings, frames: frames(bad, clean) },
          ],
        },
      ]),
    );
    expect(text.split("\n")[0]).toBe(
      "A11y: FAIL (1 error, 1 warning; 1 of 1 document failing)",
    );
    expect(text).toContain("p1: FAIL");
    expect(text).toContain("view home #/ desktop 1118px: 3 tab stops");
    expect(text).toContain(
      "view settings #/settings desktop 1118px: 4 tab stops",
    );
    expect(text).toContain(
      "error desktop button-name critical (view settings #/settings): button-name help [button:nth-child(2)] https://dequeuniversity.com/rules/axe/4.14/button-name",
    );
    expect(text).toContain(
      "warning desktop region moderate (view settings #/settings): region help",
    );
  });

  it("strips control characters from what the document controls, so it cannot rewrite or hide lines of the report", () => {
    const evil = 'x"\n  error forged\r\u001b[2K\u0007';
    const text = formatA11yReport(
      checkA11y([
        {
          id: "p1",
          views: frames({
            ...clean,
            violations: [violation("label", "critical", [[evil]])],
            keyboard: {
              ...clean.keyboard,
              traps: [
                {
                  ...trapFinding,
                  message: `focus stays on ${evil}`,
                  targets: [evil],
                },
              ],
            },
          }),
        },
      ]),
    );
    expect(text).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/);
    const forged = text.split("\n").filter((line) => line.includes("forged"));
    // Two findings at two widths, each on its own line.
    expect(forged).toHaveLength(4);
    for (const line of forged)
      expect(line).toMatch(/^ {6}error (desktop|mobile) /);
  });

  it("says PASS and PASS with warnings", () => {
    expect(
      formatA11yReport(checkA11y([{ id: "p", views: frames(clean) }])),
    ).toMatch(/^A11y: PASS \(1 document\)/);
    expect(
      formatA11yReport(
        checkA11y([
          {
            id: "p",
            views: frames({
              ...clean,
              violations: [violation("region", "minor")],
            }),
          },
        ]),
      ),
    ).toMatch(/^A11y: PASS with 2 warnings \(1 document\)/);
  });

  it("prints a timeout without view lines", () => {
    const text = formatA11yReport(
      checkA11y([{ id: "p1", timeout: "p1 did not finish within 3 s" }]),
    );
    expect(text).toContain("error timeout: p1 did not finish within 3 s");
  });
});

describe("checkA11y at the 390 x 844 frame of a mobile surface", () => {
  const home = { id: "home", route: "/" };
  const bad: ViewA11yMeasurement = {
    ...clean,
    violations: [violation("button-name", "critical", [["button"]])],
  };

  it("reports the phone width like the others and counts it in the view's result", () => {
    const report = checkA11y([
      {
        id: "app",
        declared: [{ view: home, frames: { ...frames(clean), phone: bad } }],
      },
    ]);
    const [doc] = report.documents;
    expect(doc!.views.map((v) => [v.view, v.viewport])).toEqual([
      ["desktop", { width: 1118, height: 720 }],
      ["mobile", { width: 322, height: 680 }],
      ["phone", { width: 390, height: 844 }],
    ]);
    expect(report).toMatchObject({ ok: false, errorCount: 1 });
    expect(doc!.viewResults).toEqual([
      { ...home, ok: false, errorCount: 1, warningCount: 0, tabStops: 3 },
    ]);
    const text = formatA11yReport(report);
    expect(text).toContain("view home #/ phone 390px: 3 tab stops");
    expect(text).toContain(
      "error phone button-name critical (view home #/): button-name help",
    );
  });

  it("keeps one finding per width for a violation present at both narrow widths", () => {
    const report = checkA11y([
      { id: "app", views: { desktop: clean, mobile: bad, phone: bad } },
    ]);
    expect(report.errorCount).toBe(2);
    expect(report.documents[0]!.views.map((v) => v.errors.length)).toEqual([
      0, 1, 1,
    ]);
  });
});
