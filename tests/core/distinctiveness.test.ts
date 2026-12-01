import { describe, expect, it } from "vitest";
import {
  INK_DELTA_E,
  LAYOUT_MIN_DISTANCE,
  PAIR_MAX_SIMILAR_AXES,
  PALETTE_MIN_DISTANCE,
  PAPER_MAX_CHROMA,
  PAPER_MIN_COVERAGE,
  PAPER_MIN_LIGHTNESS,
  TYPE_MIN_DIFFERENCES,
  TYPE_SCALE_RATIO,
  TYPE_SIZE_RATIO,
  TYPE_WEIGHT_STEP,
  checkDistinctness,
  extractPalette,
  formatReport,
  genericLook,
  paletteDistance,
  profileProposal,
  typeRoles,
  type PixelGrid,
  type RenderedProposal,
  type TextSample,
} from "../../src/core/distinctiveness";

type Rgb = [number, number, number];
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  color: Rgb;
}

// Synthetic 128x80 "screenshots": a background plus flat rectangles.
function grid(bg: Rgb, rects: Rect[] = []): PixelGrid {
  const [width, height] = [128, 80];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const rect = [...rects]
        .reverse()
        .find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
      data.set([...(rect?.color ?? bg), 255], (y * width + x) * 4);
    }
  return { width, height, data };
}
const text = (
  family: string,
  size: number,
  weight: number,
  chars = 100,
): TextSample => ({ family, size, weight, chars });
const proposal = (
  id: string,
  g: PixelGrid,
  samples: TextSample[],
  visuals = 1,
): RenderedProposal => ({ id, grid: g, text: samples, visuals });

const NAVY: Rgb = [20, 24, 60];
const ORANGE: Rgb = [255, 120, 30];
const poster = (id: string, bg = NAVY, accent = ORANGE, dx = 0) =>
  proposal(
    id,
    grid(bg, [{ x: dx, y: 0, w: 64, h: 80, color: accent }]),
    [text("anton", 96, 800, 20), text("inter", 16, 400, 400)],
    2,
  );
// Pale green with a teal band on top and a dot column: other palette, layout and type.
const garden = (id: string) =>
  proposal(
    id,
    grid(
      [200, 235, 210],
      [
        { x: 0, y: 0, w: 128, h: 18, color: [0, 120, 110] },
        { x: 100, y: 30, w: 20, h: 40, color: [250, 200, 60] },
      ],
    ),
    [text("georgia", 56, 400, 30), text("courier new", 20, 400, 300)],
    3,
  );
const PAPER: Rgb = [245, 236, 215];
const INK: Rgb = [60, 50, 40];
const paper = (id: string, visuals = 0) =>
  proposal(
    id,
    grid(
      PAPER,
      [8, 20, 32, 44, 56].map((y) => ({
        x: 30,
        y,
        w: 68,
        h: 4,
        color: INK,
      })),
    ),
    [text("garamond", 40, 400, 20), text("garamond", 18, 400, 900)],
    visuals,
  );

describe("thresholds", () => {
  it("pins the documented values", () => {
    expect({
      INK_DELTA_E,
      LAYOUT_MIN_DISTANCE,
      PAIR_MAX_SIMILAR_AXES,
      PALETTE_MIN_DISTANCE,
      PAPER_MAX_CHROMA,
      PAPER_MIN_COVERAGE,
      PAPER_MIN_LIGHTNESS,
      TYPE_MIN_DIFFERENCES,
      TYPE_SCALE_RATIO,
      TYPE_SIZE_RATIO,
      TYPE_WEIGHT_STEP,
    }).toEqual({
      INK_DELTA_E: 12,
      LAYOUT_MIN_DISTANCE: 0.35,
      PAIR_MAX_SIMILAR_AXES: 1,
      PALETTE_MIN_DISTANCE: 20,
      PAPER_MAX_CHROMA: 30,
      PAPER_MIN_COVERAGE: 0.6,
      PAPER_MIN_LIGHTNESS: 78,
      TYPE_MIN_DIFFERENCES: 2,
      TYPE_SCALE_RATIO: 1.4,
      TYPE_SIZE_RATIO: 1.2,
      TYPE_WEIGHT_STEP: 200,
    });
  });
});

describe("palette", () => {
  it("extracts dominant colours ordered by share", () => {
    const palette = extractPalette(poster("p").grid);
    expect(palette.map((s) => s.hex)).toEqual(["#ff781e", "#14183c"]);
    expect(palette[0]!.share).toBe(0.5);
  });

  it("weighs shares: swapped proportions of the same colours are not close", () => {
    const mostlyNavy = extractPalette(
      grid(NAVY, [{ x: 0, y: 0, w: 12, h: 80, color: ORANGE }]),
    );
    const mostlyOrange = extractPalette(
      grid(ORANGE, [{ x: 0, y: 0, w: 12, h: 80, color: NAVY }]),
    );
    expect(paletteDistance(mostlyNavy, mostlyNavy)).toBe(0);
    expect(paletteDistance(mostlyNavy, mostlyOrange)).toBeGreaterThan(
      PALETTE_MIN_DISTANCE,
    );
  });
});

describe("typography roles", () => {
  it("picks display (largest) and body (most characters)", () => {
    expect(
      typeRoles([
        text("a", 64, 800, 10),
        text("b", 16, 400, 500),
        text("b", 16, 400, 200),
        text("c", 11, 600, 12),
      ]),
    ).toEqual({
      display: { family: "a", size: 64, weight: 800 },
      body: { family: "b", size: 16, weight: 400 },
    });
    expect(typeRoles([])).toEqual({});
  });
});

describe("pairs", () => {
  const pair = (a: RenderedProposal, b: RenderedProposal) =>
    checkDistinctness([a, b]).pairs[0]!;

  it("fails an identical pair on every axis", () => {
    const result = pair(poster("one"), poster("two"));
    expect(result).toMatchObject({
      a: "one",
      b: "two",
      failed: true,
      similar: ["palette", "typography", "composition"],
      paletteDistance: 0,
      layoutDistance: 0,
    });
  });

  it("fails a near-identical pair (slightly shifted block, tinted colours)", () => {
    const result = pair(
      poster("one"),
      poster("two", [22, 26, 58], [250, 124, 34], 2),
    );
    expect(result.similar).toEqual(["palette", "typography", "composition"]);
    expect(result.failed).toBe(true);
  });

  it("fails one idea in two colours (same type and layout, other palette)", () => {
    const result = pair(
      poster("one"),
      poster("two", [235, 245, 235], [0, 150, 120]),
    );
    expect(result.similar).toEqual(["typography", "composition"]);
    expect(result.failed).toBe(true);
  });

  it("passes a clearly distinct pair with no similar axis", () => {
    const result = pair(poster("one"), garden("two"));
    expect(result).toMatchObject({ failed: false, similar: [] });
    expect(result.paletteDistance).toBeGreaterThan(PALETTE_MIN_DISTANCE);
    expect(result.layoutDistance).toBeGreaterThan(LAYOUT_MIN_DISTANCE);
    expect(result.typographyDifferences.length).toBeGreaterThanOrEqual(
      TYPE_MIN_DIFFERENCES,
    );
  });

  it("tolerates one similar axis (same fonts, other palette and layout)", () => {
    const g = garden("two");
    const result = pair(poster("one"), {
      ...g,
      text: poster("x").text,
    });
    expect(result.similar).toEqual(["typography"]);
    expect(result.failed).toBe(false);
  });

  it("compares typography by attribute", () => {
    const base = poster("one");
    const variant = (samples: TextSample[]) =>
      pair(base, { ...base, id: "two", text: samples }).typographyDifferences;
    expect(variant(base.text)).toEqual([]);
    expect(
      variant([text("anton", 96, 800, 20), text("lora", 16, 400, 400)]),
    ).toEqual(["body family"]);
    expect(
      variant([text("anton", 96, 600, 20), text("inter", 16, 400, 400)]),
    ).toEqual(["display weight"]);
    expect(
      variant([text("anton", 96, 700, 20), text("inter", 16, 400, 400)]),
    ).toEqual([]);
    expect(
      variant([text("anton", 160, 800, 20), text("inter", 16, 400, 400)]),
    ).toEqual(["display scale"]);
    expect(
      variant([text("anton", 96, 800, 20), text("inter", 20, 400, 400)]),
    ).toEqual(["body size"]);
  });
});

describe("generic look", () => {
  it("flags a light, low-saturation, text-only page", () => {
    expect(genericLook(profileProposal(paper("p")))).toMatch(
      /paper-like background/,
    );
    const report = checkDistinctness([paper("p"), garden("g")]);
    expect(report.ok).toBe(false);
    expect(report.proposals.map((p) => p.generic)).toEqual([true, false]);
  });

  it("does not flag a paper-like page that has a non-text visual", () => {
    expect(genericLook(profileProposal(paper("p", 1)))).toBeNull();
  });

  it("does not flag dark or saturated backgrounds without visuals", () => {
    const flat = (bg: Rgb) =>
      genericLook(
        profileProposal(proposal("p", grid(bg), [text("a", 16, 400)], 0)),
      );
    expect(flat(NAVY)).toBeNull();
    expect(flat([255, 225, 77])).toBeNull();
  });

  it("does not flag a light page whose neutral background is not dominant", () => {
    const g = grid(PAPER, [{ x: 0, y: 0, w: 70, h: 80, color: [30, 90, 200] }]);
    expect(genericLook(profileProposal(proposal("p", g, [], 0)))).toBeNull();
  });
});

describe("report", () => {
  it("passes nine distinct proposals and names failures readably", () => {
    expect(checkDistinctness([poster("one"), garden("two")]).ok).toBe(true);
    const bad = checkDistinctness([
      poster("one"),
      poster("two"),
      garden("three"),
      paper("four"),
    ]);
    expect(bad.ok).toBe(false);
    expect(bad.pairs).toHaveLength(6);
    const out = formatReport(bad);
    expect(out).toContain("FAIL");
    expect(out).toContain("one ~ two");
    expect(out).toContain("palette");
    expect(out).toMatch(/four.*paper-like/);
    expect(out).not.toContain("one ~ three");
  });
});
