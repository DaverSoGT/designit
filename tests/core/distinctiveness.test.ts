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

describe("one proposal against the others", () => {
  const set = () => [
    poster("one"),
    poster("two"),
    garden("three"),
    paper("four"),
  ];

  it("reports only the pairs and the proposal of the focus, still comparing it with every other", () => {
    const report = checkDistinctness(set(), { proposalId: "three" });
    expect(report.focus).toBe("three");
    expect(report.proposals.map((p) => p.id)).toEqual(["three"]);
    expect(report.pairs.map((p) => [p.a, p.b])).toEqual([
      ["one", "three"],
      ["two", "three"],
      ["three", "four"],
    ]);
    // one ~ two is too similar, but that is not this proposal's problem.
    expect(report.ok).toBe(true);
  });

  it("fails when the focus is too similar to another proposal", () => {
    const report = checkDistinctness(set(), { proposalId: "two" });
    expect(report.ok).toBe(false);
    expect(report.pairs.filter((p) => p.failed).map((p) => [p.a, p.b])).toEqual(
      [["one", "two"]],
    );
  });

  it("fails when the focus is generic, and ignores the generic look of the others", () => {
    expect(checkDistinctness(set(), { proposalId: "four" }).ok).toBe(false);
    expect(checkDistinctness(set(), { proposalId: "three" }).ok).toBe(true);
  });

  it("fails on an unknown focus instead of passing an empty report", () => {
    expect(() => checkDistinctness(set(), { proposalId: "nope" })).toThrow(
      'Unknown proposal "nope"',
    );
  });

  it("leaves the unfocused report as before", () => {
    const report = checkDistinctness(set());
    expect(report).not.toHaveProperty("focus");
    expect(report.timeouts).toEqual([]);
    expect(report.proposals).toHaveLength(4);
    expect(report.pairs).toHaveLength(6);
  });

  it("reads the focus in the plain report", () => {
    const text = formatReport(
      checkDistinctness(set(), { proposalId: "three" }),
    );
    expect(text).toContain(
      "Distinctiveness of three (initial view) against 3 other proposals: PASS (3 pairs, 0 too similar, 0 generic)",
    );
    expect(text).not.toContain("one ~ two");
  });
});

describe("documents that exceeded their budget", () => {
  const timeouts = [
    {
      id: "slow",
      message: "slow did not finish within 60 s",
      elapsedMs: 60_001,
    },
  ];

  it("fail the check and are named, while the rendered ones are still compared", () => {
    const report = checkDistinctness([poster("one"), garden("two")], {
      timeouts,
    });
    expect(report.ok).toBe(false);
    expect(report.timeouts).toEqual(timeouts);
    expect(report.pairs).toHaveLength(1);
    const text = formatReport(report);
    expect(text).toContain("Distinctiveness: FAIL");
    expect(text).toContain("Timed out:");
    expect(text).toContain("  slow: slow did not finish within 60 s");
  });

  it("keep the elapsed time of rendered proposals in the report", () => {
    const report = checkDistinctness([
      { ...poster("one"), elapsedMs: 700 },
      garden("two"),
    ]);
    expect(report.proposals[0]!.elapsedMs).toBe(700);
    expect(report.proposals[1]).not.toHaveProperty("elapsedMs");
  });
});

describe("a sibling that timed out under --proposal", () => {
  const sibling = {
    id: "four",
    message: "four did not finish within 10 s",
    elapsedMs: 10_001,
  };
  const set = () => [poster("one"), poster("two"), garden("three")];

  it("only drops the pairs with that sibling, reported as skipped, and does not fail the check", () => {
    const report = checkDistinctness(set(), {
      proposalId: "three",
      timeouts: [sibling],
    });
    expect(report.ok).toBe(true);
    expect(report.timeouts).toEqual([]);
    expect(report.skippedPairs).toEqual([
      {
        a: "three",
        b: "four",
        message: sibling.message,
        elapsedMs: 10_001,
      },
    ]);
    expect(report.pairs).toHaveLength(2);
    const text = formatReport(report);
    expect(text).toContain("Distinctiveness of three");
    expect(text).toContain("Skipped pairs (not a failure):");
    expect(text).toContain("  three ~ four: four did not finish within 10 s");
  });

  it("still fails when the selected proposal itself timed out", () => {
    const own = { ...sibling, id: "three" };
    const report = checkDistinctness([poster("one"), poster("two")], {
      proposalId: "three",
      timeouts: [own],
    });
    expect(report.ok).toBe(false);
    expect(report.timeouts).toEqual([own]);
    expect(report.skippedPairs).toEqual([]);
  });

  it("fails on any timeout without a focus, as before", () => {
    const report = checkDistinctness(set(), { timeouts: [sibling] });
    expect(report.ok).toBe(false);
    expect(report.skippedPairs).toEqual([]);
  });
});
