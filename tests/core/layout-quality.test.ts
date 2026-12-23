import { describe, expect, it } from "vitest";
import {
  CROSSING_TOLERANCE_PX,
  EMPTY_CELL_PX,
  EMPTY_MIN_HEIGHT_RATIO,
  EMPTY_MIN_WIDTH_RATIO,
  FONT_MIN_PX,
  HARD_RULES,
  MARGIN_MAX_ASYMMETRY_RATIO,
  MARGIN_MIN_PX,
  MARGIN_MIN_RATIO,
  INK_INSET_RATIO,
  OVERLAP_MIN_RATIO,
  PAGE_MAX_VIEWPORTS,
  VIEWS,
  framesFor,
  WARNING_RULES,
  checkLayout,
  evaluateView,
  formatLayoutReport,
  type LayoutMeasurement,
  type Rect,
  type TextBox,
  type ViewReport,
} from "../../src/core/layout-quality";
import { MOBILE_SURFACE_SIZE } from "../../src/core/surface-size";

const rect = (
  left: number,
  top: number,
  right: number,
  bottom: number,
): Rect => ({
  left,
  top,
  right,
  bottom,
});
const label = (
  text: string,
  size: number,
  r: Rect,
  extra: Partial<TextBox> = {},
): TextBox => ({ text, size, rect: r, ...extra });

/** A clean 1118x720 page: one 16px line per 100px, margins of 60px each side. */
function clean(width = 1118, height = 720): LayoutMeasurement {
  const texts = [0, 1, 2, 3, 4, 5].map((i) =>
    label(`line ${i}`, 16, rect(60, 40 + i * 100, width - 60, 60 + i * 100)),
  );
  return { viewport: { width, height }, pageHeight: height, texts, blocks: [] };
}
const all = (report: ViewReport) => [...report.errors, ...report.warnings];
const rules = (m: LayoutMeasurement) =>
  all(evaluateView("desktop", m)).map((f) => f.rule);

describe("thresholds", () => {
  it("pins the documented values", () => {
    expect({
      CROSSING_TOLERANCE_PX,
      EMPTY_CELL_PX,
      EMPTY_MIN_HEIGHT_RATIO,
      EMPTY_MIN_WIDTH_RATIO,
      FONT_MIN_PX,
      MARGIN_MAX_ASYMMETRY_RATIO,
      MARGIN_MIN_PX,
      MARGIN_MIN_RATIO,
      INK_INSET_RATIO,
      OVERLAP_MIN_RATIO,
      PAGE_MAX_VIEWPORTS,
    }).toEqual({
      CROSSING_TOLERANCE_PX: 1.5,
      EMPTY_CELL_PX: 8,
      EMPTY_MIN_HEIGHT_RATIO: 0.5,
      EMPTY_MIN_WIDTH_RATIO: 0.35,
      FONT_MIN_PX: 11,
      MARGIN_MAX_ASYMMETRY_RATIO: 0.15,
      MARGIN_MIN_PX: 12,
      MARGIN_MIN_RATIO: 0.02,
      INK_INSET_RATIO: 0.2,
      OVERLAP_MIN_RATIO: 0.25,
      PAGE_MAX_VIEWPORTS: { desktop: 10, mobile: 20 },
    });
  });
});

describe("font size", () => {
  it("passes a clean page and reports the minimum size", () => {
    const report = evaluateView("desktop", clean());
    expect(all(report)).toEqual([]);
    expect(report.minFont?.size).toBe(16);
  });

  it("fails text below 11px, including 10.9, and passes exactly 11", () => {
    const small = (size: number) => {
      const m = clean();
      m.texts.push(label("tiny", size, rect(60, 650, 120, 660)));
      return rules(m);
    };
    expect(small(6)).toEqual(["font-size"]);
    expect(small(10.9)).toEqual(["font-size"]);
    expect(small(11)).toEqual([]);
  });
});

describe("text crossing its container or other text", () => {
  const card = rect(100, 100, 300, 200);
  it("fails a label that sticks out of its container beyond the tolerance", () => {
    const m = clean();
    m.texts.push(
      label("$ 7.500", 16, rect(120, 120, 320, 140), { container: card }),
    );
    const finding = all(evaluateView("desktop", m)).find(
      (f) => f.rule === "crossing",
    );
    expect(finding?.message).toMatch(/\$ 7\.500.*container/);
  });

  it("compares ink, not the line box, vertically: tight leading near a container edge is fine", () => {
    const m = clean();
    // 60px heading, line-height 0.9: the 72px content box pokes 6px above the card.
    m.texts.push(
      label("Cartelera", 60, rect(120, 94, 280, 166), { container: card }),
    );
    expect(rules(m)).toEqual([]);
    const cut = clean();
    cut.texts.push(
      label("Cartelera", 60, rect(120, 40, 280, 112), { container: card }),
    );
    expect(rules(cut)).toContain("crossing");
  });

  it("tolerates sub-pixel overshoot and text that fits", () => {
    const m = clean();
    m.texts.push(
      label("fits", 16, rect(120, 120, 300 + CROSSING_TOLERANCE_PX, 140), {
        container: card,
      }),
    );
    expect(rules(m)).toEqual([]);
  });

  it("fails text running past the frame edge", () => {
    const m = clean();
    m.texts.push(label("wide", 16, rect(1000, 650, 1200, 670)));
    expect(rules(m)).toContain("crossing");
  });

  it("fails two labels that overlap, not ones that merely touch", () => {
    const overlap = clean();
    overlap.texts.push(label("09:00", 14, rect(60, 400, 120, 420)));
    overlap.texts.push(label("10:00", 14, rect(90, 405, 150, 425)));
    expect(rules(overlap)).toEqual(["overlap"]);
    const touch = clean();
    touch.texts.push(label("09:00", 14, rect(60, 400, 120, 420)));
    touch.texts.push(label("10:00", 14, rect(120, 400, 180, 420)));
    expect(rules(touch)).toEqual([]);
  });

  it("ignores rotated text for overlap (its box is not its ink)", () => {
    const m = clean();
    m.texts.push(label("a", 14, rect(60, 400, 160, 420), { rotated: true }));
    m.texts.push(label("b", 14, rect(80, 405, 180, 425)));
    expect(rules(m)).toEqual([]);
  });
});

describe("overlap precision", () => {
  it("does not flag tight display leading (line pitch 0.9em on a 1.2em box)", () => {
    const m = clean();
    m.texts = [
      label("Open", 100, rect(60, 300, 1058, 420)),
      label("Bench", 100, rect(60, 390, 1058, 510)),
    ];
    expect(rules(m)).toEqual([]);
  });
  it("still flags lines that really collide", () => {
    const m = clean();
    m.texts = [
      label("Open", 100, rect(60, 300, 1058, 420)),
      label("Bench", 100, rect(60, 330, 1058, 450)),
    ];
    expect(rules(m)).toEqual(["overlap"]);
  });
  it("leaves position:fixed text out of the overlap check", () => {
    const m = clean();
    const bar = label("bar", 14, rect(60, 142, 160, 158));
    m.texts.push(bar);
    expect(rules(m)).toEqual(["overlap"]);
    bar.floating = true;
    expect(rules(m)).toEqual([]);
  });
});

describe("side margins", () => {
  const withMargins = (left: number, right: number, width = 1118) => {
    const m = clean(width);
    m.texts = m.texts.map((t) => ({
      ...t,
      rect: rect(left, t.rect.top, width - right, t.rect.bottom),
    }));
    return evaluateView(width > 500 ? "desktop" : "mobile", m);
  };
  it("passes even margins and reports them", () => {
    const report = withMargins(60, 60);
    expect(all(report)).toEqual([]);
    expect(report.margins).toEqual({ left: 60, right: 60 });
  });
  it("leaves decorative graphics out of the margins but counts content graphics", () => {
    const m = clean();
    m.blocks = [
      { kind: "visual", rect: rect(0, 100, 1118, 140), margin: false },
    ];
    expect(evaluateView("desktop", m).margins).toEqual({ left: 60, right: 60 });
    m.blocks = [{ kind: "visual", rect: rect(0, 100, 1118, 140) }];
    expect(rules(m)).toContain("margin");
  });
  it("fails margins below the minimum, scaled by width with a pixel floor", () => {
    expect(all(withMargins(8, 8)).map((f) => f.rule)).toContain("margin");
    expect(all(withMargins(20, 20)).map((f) => f.rule)).toContain("margin");
    expect(all(withMargins(24, 24))).toEqual([]);
    // mobile: 2% of 322 is 6.4px, so the 12px floor applies
    expect(all(withMargins(8, 8, 322)).map((f) => f.rule)).toContain("margin");
    expect(all(withMargins(12, 12, 322))).toEqual([]);
  });
  it("fails uneven margins beyond the asymmetry ratio and passes within it", () => {
    expect(all(withMargins(40, 400)).map((f) => f.rule)).toEqual(["margin"]);
    expect(all(withMargins(60, 200))).toEqual([]);
  });
});

describe("page height", () => {
  it("fails pages beyond the per-view limit in frame viewports", () => {
    const tall = (view: "desktop" | "mobile", viewports: number) => {
      const m = clean(view === "desktop" ? 1118 : 322, 700);
      m.pageHeight = 700 * viewports;
      return all(evaluateView(view, m)).map((f) => f.rule);
    };
    expect(tall("desktop", 10)).toEqual([]);
    expect(tall("desktop", 10.1)).toEqual(["page-height"]);
    expect(tall("mobile", 20)).toEqual([]);
    expect(tall("mobile", 20.5)).toEqual(["page-height"]);
  });
});

describe("large empty areas", () => {
  // Left column with text for the whole page, nothing on the right half.
  const column = (rows: number, right = 1058) => {
    const m = clean();
    m.texts = [];
    for (let i = 0; i < rows; i++)
      m.texts.push(
        label(`row ${i}`, 16, rect(60, 40 + i * 40, 540, 60 + i * 40)),
      );
    m.texts.push(label("title", 16, rect(60, 0, right, 20)));
    m.pageHeight = 40 + rows * 40;
    return m;
  };
  it("fails an empty half-column taller than half the frame", () => {
    const finding = all(evaluateView("desktop", column(16))).find(
      (f) => f.rule === "empty-area",
    );
    expect(finding?.message).toMatch(/empty area/);
    expect(finding?.detail).toMatchObject({ width: expect.any(Number) });
  });
  it("passes when the empty column is shorter than half the frame", () => {
    expect(rules(column(6))).not.toContain("empty-area");
  });
  it("fails a full-width empty band between two blocks", () => {
    const m = clean();
    m.texts = [
      label("top", 16, rect(60, 40, 1058, 60)),
      label("bottom", 16, rect(60, 700, 1058, 720)),
    ];
    expect(rules(m)).toContain("empty-area");
  });
  it("counts visuals and painted boxes as content, not as empty", () => {
    const m = clean();
    m.texts = [
      label("top", 16, rect(60, 40, 1058, 60)),
      label("bottom", 16, rect(60, 700, 1058, 720)),
    ];
    m.blocks = [{ kind: "visual", rect: rect(60, 80, 1058, 680) }];
    expect(rules(m)).toEqual([]);
  });
});

describe("classification", () => {
  it("pins which rules are hard (fail the check) and which only warn", () => {
    expect(HARD_RULES).toEqual(["font-size", "crossing", "overlap"]);
    expect(WARNING_RULES).toEqual([
      "margin",
      "empty-area",
      "page-height",
      "unsettled",
    ]);
  });

  const tiny = (m: LayoutMeasurement) =>
    m.texts.push(label("tiny", 6, rect(60, 650, 120, 660)));
  const uneven = (m: LayoutMeasurement) =>
    (m.texts = m.texts.map((t) => ({
      ...t,
      rect: rect(40, t.rect.top, 718, t.rect.bottom),
    })));
  const collide = (m: LayoutMeasurement) =>
    m.texts.push(label("a", 14, rect(60, 142, 160, 158)));

  it("puts font-size, crossing and overlap in errors and the rest in warnings", () => {
    const m = clean();
    tiny(m);
    collide(m);
    m.texts.push(label("wide", 16, rect(1000, 650, 1200, 670)));
    const report = evaluateView("desktop", m);
    expect(new Set(report.errors.map((f) => f.rule))).toEqual(
      new Set(["font-size", "overlap", "crossing"]),
    );
    expect(report.warnings.map((f) => f.rule)).toEqual(["margin"]);
  });

  it("reports margin, empty-area and page-height as warnings only", () => {
    const m = clean();
    uneven(m);
    m.pageHeight = 720 * 11;
    m.texts.push(label("far", 16, rect(60, 5000, 718, 5020)));
    const report = evaluateView("desktop", m);
    expect(report.errors).toEqual([]);
    expect(new Set(report.warnings.map((f) => f.rule))).toEqual(
      new Set(["margin", "page-height", "empty-area"]),
    );
  });
});

describe("report and exit semantics", () => {
  const withTiny = clean(322, 680);
  withTiny.texts.push(label("tiny", 6, rect(20, 600, 60, 610)));
  const uneven = clean();
  uneven.texts = uneven.texts.map((t) => ({
    ...t,
    rect: rect(40, t.rect.top, 718, t.rect.bottom),
  }));
  const doc = (
    id: string,
    desktop: LayoutMeasurement,
    mobile = clean(322, 680),
  ) => ({
    id,
    views: { desktop, mobile },
  });

  it("passes a clean round with no warnings", () => {
    const report = checkLayout([doc("a", clean())]);
    expect(report).toMatchObject({ ok: true, errorCount: 0, warningCount: 0 });
    expect(formatLayoutReport(report)).toContain("Layout: PASS (1 document)");
  });

  it("passes a warnings-only round and says how many warnings", () => {
    const report = checkLayout([doc("a", clean()), doc("b", uneven)]);
    expect(report).toMatchObject({ ok: true, errorCount: 0, warningCount: 1 });
    expect(report.documents.map((d) => [d.id, d.ok, d.warningCount])).toEqual([
      ["a", true, 0],
      ["b", true, 1],
    ]);
    const text = formatLayoutReport(report);
    expect(text).toContain("Layout: PASS with 1 warning (2 documents)");
    expect(text).toMatch(/b: PASS with warnings/);
    expect(text).toMatch(/warning desktop margin: uneven side margins/);
  });

  it("fails the round when any document has a hard finding, however many warnings", () => {
    const report = checkLayout([doc("a", clean()), doc("b", uneven, withTiny)]);
    expect(report).toMatchObject({ ok: false, errorCount: 1, warningCount: 1 });
    expect(report.documents.map((d) => [d.id, d.ok])).toEqual([
      ["a", true],
      ["b", false],
    ]);
    expect(report.documents[1]!.views[1]).toMatchObject({
      view: "mobile",
      minFont: { size: 6 },
    });
    const text = formatLayoutReport(report);
    expect(text).toContain(
      "Layout: FAIL (1 error, 1 warning; 1 of 2 documents failing)",
    );
    expect(text).toMatch(/b: FAIL/);
    expect(text).toMatch(/error mobile font-size: .*“tiny” 6px/);
    expect(text).toMatch(/a: PASS\n/);
  });
});

describe("declared views of a document", () => {
  const home = { id: "home", route: "/" };
  const settings = { id: "settings", route: "/settings" };
  const frames = (desktop: LayoutMeasurement, mobile = clean(322, 680)) => ({
    desktop,
    mobile,
  });
  const tinyDesktop = clean();
  tinyDesktop.texts.push(label("tiny", 6, rect(60, 650, 120, 660)));
  const twoViews = (second: LayoutMeasurement) => ({
    id: "spa",
    declared: [
      { view: home, frames: frames(clean()) },
      { view: settings, frames: frames(second) },
    ],
  });

  it("measures every view at both widths, in declaration order, naming the view on each entry", () => {
    const report = checkLayout([twoViews(clean())]);
    expect(
      report.documents[0]!.views.map((v) => [
        v.view,
        v.viewport.width,
        v.documentView,
      ]),
    ).toEqual([
      ["desktop", 1118, home],
      ["mobile", 322, home],
      ["desktop", 1118, settings],
      ["mobile", 322, settings],
    ]);
    expect(report).toMatchObject({ ok: true, errorCount: 0, warningCount: 0 });
  });

  it("fails on a hard finding that only the second view has, and the finding carries the view id and route", () => {
    const report = checkLayout([twoViews(tinyDesktop)]);
    expect(report).toMatchObject({ ok: false, errorCount: 1 });
    const [doc] = report.documents;
    expect(doc!.ok).toBe(false);
    const hit = doc!.views.flatMap((v) => v.errors);
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({
      rule: "font-size",
      viewId: "settings",
      route: "/settings",
    });
    expect(doc!.views[0]!.errors).toEqual([]);
    expect(doc!.viewResults).toEqual([
      { id: "home", route: "/", ok: true, errorCount: 0, warningCount: 0 },
      {
        id: "settings",
        route: "/settings",
        ok: false,
        errorCount: 1,
        warningCount: 0,
      },
    ]);
  });

  it("applies the page-height limit to each view on its own and stamps its warning", () => {
    const tall = clean();
    tall.pageHeight = 720 * (PAGE_MAX_VIEWPORTS.desktop + 1);
    const report = checkLayout([twoViews(tall)]);
    expect(report.ok).toBe(true);
    const warnings = report.documents[0]!.views.flatMap((v) => v.warnings);
    expect(warnings.map((f) => [f.rule, f.viewId])).toEqual([
      ["page-height", "settings"],
    ]);
    expect(report.warningCount).toBe(1);
  });

  it("stamps the view on warnings and keeps every threshold", () => {
    const m = clean();
    m.texts = m.texts.map((t) => ({
      ...t,
      rect: rect(40, t.rect.top, 718, t.rect.bottom),
    }));
    const stamped = evaluateView("desktop", m, settings);
    expect(stamped.documentView).toEqual(settings);
    expect(stamped.warnings).toHaveLength(1);
    expect(stamped.warnings[0]).toMatchObject({
      rule: "margin",
      viewId: "settings",
      route: "/settings",
    });
    expect(stamped.warnings[0]!.message).toBe(
      evaluateView("desktop", m).warnings[0]!.message,
    );
  });

  it("leaves a document without declared views exactly as before", () => {
    const report = checkLayout([
      { id: "plain", views: { desktop: tinyDesktop, mobile: clean(322, 680) } },
    ]);
    const [doc] = report.documents;
    expect(doc!.views.map((v) => v.view)).toEqual(["desktop", "mobile"]);
    for (const v of doc!.views) expect(v).not.toHaveProperty("documentView");
    expect(doc!.errors).toEqual([]);
    expect(doc).not.toHaveProperty("viewResults");
    const [finding] = doc!.views[0]!.errors;
    expect(finding).not.toHaveProperty("viewId");
    expect(finding).not.toHaveProperty("route");
  });

  it("names view and route in the plain report", () => {
    const text = formatLayoutReport(checkLayout([twoViews(tinyDesktop)]));
    expect(text).toContain(
      "Layout: FAIL (1 error, 0 warnings; 1 of 1 document failing)",
    );
    expect(text).toContain("view home #/ desktop 1118px: min text 16px");
    expect(text).toContain("view settings #/settings mobile 322px");
    expect(text).toMatch(
      /error desktop font-size \(view settings #\/settings\): .*“tiny” 6px/,
    );
    expect(text).not.toMatch(/\(view home/);
  });
});

describe("a document that exceeded its budget", () => {
  const timedOut = {
    id: "slow",
    timeout: "slow did not finish within 60 s",
    elapsedMs: 60_012,
  };

  it("is a hard finding that fails the check, whatever the other documents say", () => {
    const report = checkLayout([
      { id: "ok", views: { desktop: clean(), mobile: clean(322, 680) } },
      timedOut,
    ]);
    expect(report).toMatchObject({ ok: false, errorCount: 1 });
    const slow = report.documents[1]!;
    expect(slow).toMatchObject({
      id: "slow",
      ok: false,
      errorCount: 1,
      elapsedMs: 60_012,
      views: [],
    });
    expect(slow.errors).toEqual([
      { rule: "timeout", message: "slow did not finish within 60 s" },
    ]);
    expect(report.documents[0]!.ok).toBe(true);
  });

  it("is named in the plain report", () => {
    const text = formatLayoutReport(checkLayout([timedOut]));
    expect(text).toContain(
      "Layout: FAIL (1 error, 0 warnings; 1 of 1 document failing)",
    );
    expect(text).toContain("  slow: FAIL");
    expect(text).toContain("error timeout: slow did not finish within 60 s");
  });

  it("keeps the elapsed time of measured documents", () => {
    const report = checkLayout([
      {
        id: "ok",
        elapsedMs: 1234,
        views: { desktop: clean(), mobile: clean(322, 680) },
      },
    ]);
    expect(report.documents[0]!.elapsedMs).toBe(1234);
  });

  it("rejects an item with nothing measured and no timeout", () => {
    expect(() => checkLayout([{ id: "empty" }])).toThrow(
      "empty: nothing was measured",
    );
  });
});

describe("a view that was still changing after the settle wait", () => {
  const settings = { id: "settings", route: "/settings" };
  const still = { ...clean(), unsettledMs: 6_100 };
  const doc = (m: LayoutMeasurement) => ({
    id: "spa",
    declared: [
      {
        view: { id: "home", route: "/" },
        frames: { desktop: clean(), mobile: clean(322, 680) },
      },
      { view: settings, frames: { desktop: m, mobile: clean(322, 680) } },
    ],
  });

  it("is a non-blocking warning with the view, the route and the waited ms", () => {
    const report = checkLayout([doc(still)]);
    expect(report).toMatchObject({ ok: true, errorCount: 0, warningCount: 1 });
    const warning = report.documents[0]!.views.flatMap((v) => v.warnings)[0]!;
    expect(warning).toMatchObject({
      rule: "unsettled",
      viewId: "settings",
      route: "/settings",
      detail: { waitedMs: 6_100 },
    });
    expect(warning.message).toBe(
      "still changing after waiting 6100 ms; measured as it stood",
    );
    expect(report.documents[0]!.viewResults![1]).toMatchObject({
      ok: true,
      warningCount: 1,
    });
  });

  it("is named in the plain report and never fails the check", () => {
    const text = formatLayoutReport(checkLayout([doc(still)]));
    expect(text).toContain("Layout: PASS with 1 warning (1 document)");
    expect(text).toContain(
      "warning desktop unsettled (view settings #/settings): still changing after waiting 6100 ms",
    );
  });

  it("is absent when the view settled", () => {
    expect(rules(clean())).toEqual([]);
    expect(checkLayout([doc(clean())]).warningCount).toBe(0);
  });
});

describe("the 390 x 844 frame of a mobile surface", () => {
  const home = { id: "home", route: "/" };
  const phone = () => clean(390, 844);
  const three = (at390 = phone(), at322 = clean(322, 680)) => ({
    desktop: clean(),
    mobile: at322,
    phone: at390,
  });
  const tiny = (m: LayoutMeasurement) => {
    m.texts.push(label("tiny", 6, rect(60, 650, 120, 660)));
    return m;
  };

  it("is the phone size, after the two Use-view frames", () => {
    expect(VIEWS.phone).toEqual({ width: 390, height: 844 });
    expect(VIEWS.phone).toBe(MOBILE_SURFACE_SIZE);
  });

  it("is added for the mobile surface only", () => {
    expect(framesFor("mobile")).toEqual(["desktop", "mobile", "phone"]);
    for (const surface of [
      "landing",
      "spa",
      "dashboard",
      "app-navigation",
      undefined,
    ])
      expect(framesFor(surface)).toEqual(["desktop", "mobile"]);
  });

  it("is measured per declared view and counted with the other widths", () => {
    const report = checkLayout([
      { id: "app", declared: [{ view: home, frames: three(tiny(phone())) }] },
    ]);
    const [doc] = report.documents;
    expect(doc!.views.map((v) => [v.view, v.viewport.width])).toEqual([
      ["desktop", 1118],
      ["mobile", 322],
      ["phone", 390],
    ]);
    expect(report).toMatchObject({ ok: false, errorCount: 1 });
    expect(doc!.viewResults).toEqual([
      { id: "home", route: "/", ok: false, errorCount: 1, warningCount: 0 },
    ]);
    const text = formatLayoutReport(report);
    expect(text).toContain("view home #/ phone 390px: min text 6px");
    expect(text).toMatch(
      /error phone font-size \(view home #\/\): .*“tiny” 6px/,
    );
  });

  it("is measured for a document without views", () => {
    const report = checkLayout([{ id: "plain", views: three() }]);
    expect(report.documents[0]!.views.map((v) => v.view)).toEqual([
      "desktop",
      "mobile",
      "phone",
    ]);
  });

  it("keeps one finding per width for a problem present at both narrow widths", () => {
    const report = checkLayout([
      { id: "plain", views: three(tiny(phone()), tiny(clean(322, 680))) },
    ]);
    expect(report.errorCount).toBe(2);
    const text = formatLayoutReport(report);
    expect(text).toContain("error mobile font-size");
    expect(text).toContain("error phone font-size");
  });

  it("uses the narrow page-height limit", () => {
    const tall = (frames: number) => {
      const m = phone();
      m.pageHeight = 844 * frames;
      return evaluateView("phone", m).warnings.map((f) => f.rule);
    };
    expect(tall(PAGE_MAX_VIEWPORTS.mobile)).toEqual([]);
    expect(tall(PAGE_MAX_VIEWPORTS.mobile + 1)).toEqual(["page-height"]);
  });
});
