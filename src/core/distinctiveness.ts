/**
 * Visual distinctiveness of rendered free-mode proposals (pure, no browser).
 *
 * The runner (scripts/check-distinct.ts) renders each composed document and
 * hands this module a downscaled RGBA screenshot, the computed typography of
 * the visible text and a count of non-text visuals. Three axes are compared per
 * pair (palette, typography, composition); a pair fails when it is too similar
 * on more than PAIR_MAX_SIMILAR_AXES of them, so two proposals must differ on
 * at least two of the three. A proposal is also flagged when it has the generic
 * look the human complained about: a light, low-saturation, paper-like surface
 * with text only. The numbers are heuristics tuned on small fixtures, not a
 * measure of taste; they catch "one idea in two colours", not good design.
 */

/** Palette: each RGB channel is bucketed in steps of this many levels (of 256). */
export const PALETTE_QUANT_STEP = 16;
/** Palette: at most this many swatches per proposal. */
export const PALETTE_MAX_SWATCHES = 6;
/** Palette: buckets below this share of the screenshot are ignored (text edges, noise). */
export const PALETTE_MIN_SHARE = 0.02;
/** Palette: buckets closer than this CIE76 ΔE merge into one swatch (gradients). */
export const PALETTE_MERGE_DELTA_E = 10;
/** Palette: weighted colour-transport distance (ΔE) below this is "too similar". ΔE≈2 is barely visible; 20 is a clearly different surface or hue. */
export const PALETTE_MIN_DISTANCE = 20;
/** Composition: a pixel counts as ink when its ΔE from the dominant background exceeds this. */
export const INK_DELTA_E = 12;
/** Composition: the layout signature is an ink-density grid of this size. */
export const LAYOUT_COLUMNS = 16;
export const LAYOUT_ROWS = 10;
/** Composition: weighted Jaccard distance (0 same, 1 disjoint) below this is "too similar". */
export const LAYOUT_MIN_DISTANCE = 0.35;
/** Typography: fewer differing attributes than this (of 5) is "too similar". */
export const TYPE_MIN_DIFFERENCES = 2;
/** Typography: display weights this far apart differ (600 vs 400, not 700 vs 600). */
export const TYPE_WEIGHT_STEP = 200;
/** Typography: display-size/body-size ratios this far apart (max/min) differ. */
export const TYPE_SCALE_RATIO = 1.4;
/** Typography: body sizes this far apart (max/min) differ. */
export const TYPE_SIZE_RATIO = 1.2;
/** A pair fails when similar on MORE than this many of the three axes. */
export const PAIR_MAX_SIMILAR_AXES = 1;
/** Generic look: a light, low-saturation dominant colour (CIELAB L* at least, chroma at most)... */
export const PAPER_MIN_LIGHTNESS = 78;
export const PAPER_MAX_CHROMA = 30;
/** ...covering at least this share of the screenshot, with no non-text visual. */
export const PAPER_MIN_COVERAGE = 0.6;

/** Row-major RGBA pixels (the runner supplies 128x80 block averages of a 1280x800 screenshot). */
export interface PixelGrid {
  width: number;
  height: number;
  data: ArrayLike<number>;
}
/** One visible text element: first computed font family (lowercase), px size, weight, characters. */
export interface TextSample {
  family: string;
  size: number;
  weight: number;
  chars: number;
}
export interface RenderedProposal {
  id: string;
  grid: PixelGrid;
  text: TextSample[];
  /** Visible img, picture, video, canvas, svg or background-image boxes (not full-bleed textures). */
  visuals: number;
  /** Wall time spent rendering it, ms; passed through to the report. */
  elapsedMs?: number;
}
export type Axis = "palette" | "typography" | "composition";
export interface TypeRole {
  family: string;
  size: number;
  weight: number;
}
export interface TypeRoles {
  display?: TypeRole;
  body?: TypeRole;
}

type Lab = [number, number, number];
export interface Swatch {
  hex: string;
  /** Fraction of the whole screenshot. */
  share: number;
  lab: Lab;
}

function toLab(r: number, g: number, b: number): Lab {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [R, G, B] = [lin(r), lin(g), lin(b)] as const;
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number) =>
    t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116;
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const deltaE = (a: Lab, b: Lab) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const round = (value: number, places = 3) => {
  const k = 10 ** places;
  return Math.round(value * k) / k;
};

// --- Palette ---------------------------------------------------------------

export function extractPalette(grid: PixelGrid): Swatch[] {
  const total = grid.width * grid.height;
  const buckets = new Map<number, number[]>();
  for (let i = 0; i < total; i++) {
    const [r, g, b] = [
      grid.data[i * 4]!,
      grid.data[i * 4 + 1]!,
      grid.data[i * 4 + 2]!,
    ];
    const key =
      (Math.floor(r / PALETTE_QUANT_STEP) << 16) |
      (Math.floor(g / PALETTE_QUANT_STEP) << 8) |
      Math.floor(b / PALETTE_QUANT_STEP);
    const bucket = buckets.get(key) ?? [0, 0, 0, 0];
    buckets.set(key, [
      bucket[0]! + 1,
      bucket[1]! + r,
      bucket[2]! + g,
      bucket[3]! + b,
    ]);
  }
  const swatches: Swatch[] = [];
  const sorted = [...buckets.values()].sort((a, b) => b[0]! - a[0]!);
  for (const [n, r, g, b] of sorted as [number, number, number, number][]) {
    const lab = toLab(r / n, g / n, b / n);
    const near = swatches.find(
      (s) => deltaE(s.lab, lab) < PALETTE_MERGE_DELTA_E,
    );
    if (near) near.share += n / total;
    else if (
      swatches.length < PALETTE_MAX_SWATCHES &&
      (n / total >= PALETTE_MIN_SHARE || swatches.length === 0)
    ) {
      const hex = [r, g, b]
        .map((v) =>
          Math.round(v / n)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("");
      swatches.push({ hex: `#${hex}`, share: n / total, lab });
    }
  }
  return swatches.sort((a, b) => b.share - a.share);
}

/** Weighted colour transport (greedy earth mover's distance) in ΔE; shares are renormalized. */
export function paletteDistance(a: Swatch[], b: Swatch[]): number {
  const sum = (s: Swatch[]) => s.reduce((t, x) => t + x.share, 0) || 1;
  const left = a.map((s) => s.share / sum(a));
  const right = b.map((s) => s.share / sum(b));
  const moves = a.flatMap((x, i) =>
    b.map((y, j) => [deltaE(x.lab, y.lab), i, j] as const),
  );
  let cost = 0;
  for (const [distance, i, j] of moves.sort((p, q) => p[0] - q[0])) {
    const flow = Math.min(left[i]!, right[j]!);
    cost += flow * distance;
    left[i]! -= flow;
    right[j]! -= flow;
  }
  return cost;
}

// --- Composition -----------------------------------------------------------

/** Ink density (0..1) per cell of the LAYOUT grid; independent of the actual colours. */
export function layoutSignature(grid: PixelGrid, background: Lab): number[] {
  const ink = new Array<number>(LAYOUT_COLUMNS * LAYOUT_ROWS).fill(0);
  const area = new Array<number>(ink.length).fill(0);
  for (let y = 0; y < grid.height; y++)
    for (let x = 0; x < grid.width; x++) {
      const cell =
        Math.floor((y * LAYOUT_ROWS) / grid.height) * LAYOUT_COLUMNS +
        Math.floor((x * LAYOUT_COLUMNS) / grid.width);
      const at = (y * grid.width + x) * 4;
      const pixel = toLab(
        grid.data[at]!,
        grid.data[at + 1]!,
        grid.data[at + 2]!,
      );
      area[cell]!++;
      if (deltaE(pixel, background) > INK_DELTA_E) ink[cell]!++;
    }
  return ink.map((n, i) => n / area[i]!);
}
export function layoutDistance(a: number[], b: number[]): number {
  const weighted = (other: number[]) => {
    let [diff, union] = [0, 0];
    a.forEach((v, i) => {
      diff += Math.abs(v - other[i]!);
      union += Math.max(v, other[i]!);
    });
    return union === 0 ? 0 : diff / union;
  };
  // Which colour counts as "background" can flip when two colours cover about
  // half each, so also accept the inverted map as the same composition.
  return Math.min(weighted(b), weighted(b.map((v) => 1 - v)));
}

// --- Typography ------------------------------------------------------------

export function typeRoles(samples: TextSample[]): TypeRoles {
  const role = (s: TextSample): TypeRole => ({
    family: s.family,
    size: s.size,
    weight: s.weight,
  });
  const best = (list: TextSample[], rank: (s: TextSample) => number) =>
    list.reduce<TextSample | undefined>(
      (top, s) => (top === undefined || rank(s) > rank(top) ? s : top),
      undefined,
    );
  const groups = new Map<string, TextSample>();
  for (const s of samples) {
    const key = `${s.family}|${s.size}|${s.weight}`;
    const seen = groups.get(key);
    groups.set(key, { ...s, chars: s.chars + (seen?.chars ?? 0) });
  }
  const display = best(samples, (s) => s.size * 1e6 + s.chars);
  const body = best([...groups.values()], (s) => s.chars);
  return {
    ...(display && { display: role(display) }),
    ...(body && { body: role(body) }),
  };
}

const ratio = (x: number, y: number) =>
  x > 0 && y > 0 ? Math.max(x, y) / Math.min(x, y) : x === y ? 1 : Infinity;

/** Names of the typography attributes (of five) on which two proposals differ. */
export function typographyDifferences(a: TypeRoles, b: TypeRoles): string[] {
  const out: string[] = [];
  if ((a.display?.family ?? "") !== (b.display?.family ?? ""))
    out.push("display family");
  if ((a.body?.family ?? "") !== (b.body?.family ?? ""))
    out.push("body family");
  if (
    Math.abs((a.display?.weight ?? 0) - (b.display?.weight ?? 0)) >=
    TYPE_WEIGHT_STEP
  )
    out.push("display weight");
  const scale = (r: TypeRoles) => (r.display?.size ?? 0) / (r.body?.size ?? 1);
  if (ratio(scale(a), scale(b)) >= TYPE_SCALE_RATIO) out.push("display scale");
  if (ratio(a.body?.size ?? 0, b.body?.size ?? 0) >= TYPE_SIZE_RATIO)
    out.push("body size");
  return out;
}

// --- Profiles, pairs, report -------------------------------------------------

export interface Profile {
  id: string;
  palette: Swatch[];
  layout: number[];
  roles: TypeRoles;
  visuals: number;
}
export function profileProposal(p: RenderedProposal): Profile {
  const palette = extractPalette(p.grid);
  return {
    id: p.id,
    palette,
    layout: layoutSignature(p.grid, palette[0]?.lab ?? [100, 0, 0]),
    roles: typeRoles(p.text),
    visuals: p.visuals,
  };
}

/** Why the proposal has the generic paper-and-text look, or null. */
export function genericLook(profile: Profile): string | null {
  const top = profile.palette[0];
  if (!top || profile.visuals > 0) return null;
  const chroma = Math.hypot(top.lab[1], top.lab[2]);
  return top.lab[0] >= PAPER_MIN_LIGHTNESS &&
    chroma <= PAPER_MAX_CHROMA &&
    top.share >= PAPER_MIN_COVERAGE
    ? `paper-like background ${top.hex} (L* ${round(top.lab[0], 0)}, chroma ${round(chroma, 0)}, ${round(top.share * 100, 0)}% of the screen) with text only and no non-text visual`
    : null;
}

export interface PairFinding {
  a: string;
  b: string;
  failed: boolean;
  similar: Axis[];
  paletteDistance: number;
  layoutDistance: number;
  typographyDifferences: string[];
}
export interface ProposalFinding {
  id: string;
  generic: boolean;
  reason?: string;
  visuals: number;
  palette: { hex: string; share: number }[];
  typography: TypeRoles;
  elapsedMs?: number;
}
/** A proposal whose document exceeded its time budget: it could not be compared. */
export interface ProposalTimeout {
  id: string;
  message: string;
  elapsedMs: number;
}
export interface DistinctReport {
  /** False when a pair is too similar, a proposal is generic or a document timed out. */
  ok: boolean;
  /** Set when only one proposal was checked: `proposals` and `pairs` then hold only it and the pairs it is in. */
  focus?: string;
  proposals: ProposalFinding[];
  pairs: PairFinding[];
  /** Documents that exceeded their budget and make the check fail (with `focus`: only the focus's own). */
  timeouts: ProposalTimeout[];
  /** With `focus`: pairs with a sibling that timed out. They are left out, not a failure. */
  skippedPairs: SkippedPair[];
}
export interface SkippedPair {
  a: string;
  b: string;
  message: string;
  /** How long the sibling ran before it timed out, ms. */
  elapsedMs: number;
}

export function comparePair(a: Profile, b: Profile): PairFinding {
  const palette = paletteDistance(a.palette, b.palette);
  const layout = layoutDistance(a.layout, b.layout);
  const type = typographyDifferences(a.roles, b.roles);
  const similar: Axis[] = [
    ...(palette < PALETTE_MIN_DISTANCE ? (["palette"] as const) : []),
    ...(type.length < TYPE_MIN_DIFFERENCES ? (["typography"] as const) : []),
    ...(layout < LAYOUT_MIN_DISTANCE ? (["composition"] as const) : []),
  ];
  return {
    a: a.id,
    b: b.id,
    failed: similar.length > PAIR_MAX_SIMILAR_AXES,
    similar,
    paletteDistance: round(palette, 1),
    layoutDistance: round(layout),
    typographyDifferences: type,
  };
}

/**
 * Compares the initial views of the proposals (the check never looks at the
 * other views of a document). With `proposalId`, every proposal is still
 * compared with it but only it and its pairs are reported and judged.
 */
export function checkDistinctness(
  items: RenderedProposal[],
  options: { proposalId?: string; timeouts?: ProposalTimeout[] } = {},
): DistinctReport {
  const { proposalId: focus, timeouts: allTimeouts = [] } = options;
  // Under a focus only the focus's own timeout fails; a sibling's drops its pairs.
  const siblings = allTimeouts.filter(
    (t) => focus !== undefined && t.id !== focus,
  );
  const timeouts = allTimeouts.filter((t) => !siblings.includes(t));
  if (
    focus !== undefined &&
    !items.some((item) => item.id === focus) &&
    !allTimeouts.some((item) => item.id === focus)
  )
    throw new Error(`Unknown proposal "${focus}".`);
  const elapsed = new Map(items.map((item) => [item.id, item.elapsedMs]));
  const profiles = items.map(profileProposal);
  const proposals = profiles
    .filter((p) => focus === undefined || p.id === focus)
    .map((p): ProposalFinding => {
      const reason = genericLook(p);
      const ms = elapsed.get(p.id);
      return {
        id: p.id,
        generic: reason !== null,
        ...(reason && { reason }),
        visuals: p.visuals,
        palette: p.palette.map((s) => ({ hex: s.hex, share: round(s.share) })),
        typography: p.roles,
        ...(ms !== undefined && { elapsedMs: ms }),
      };
    });
  const pairs = profiles
    .flatMap((a, i) => profiles.slice(i + 1).map((b) => comparePair(a, b)))
    .filter((p) => focus === undefined || p.a === focus || p.b === focus);
  return {
    ok:
      !pairs.some((p) => p.failed) &&
      !proposals.some((p) => p.generic) &&
      timeouts.length === 0,
    ...(focus !== undefined && { focus }),
    proposals,
    pairs,
    timeouts,
    skippedPairs: siblings.map((t) => ({
      a: focus!,
      b: t.id,
      message: t.message,
      elapsedMs: t.elapsedMs,
    })),
  };
}

export function formatReport(report: DistinctReport): string {
  const detail = (p: PairFinding, axis: Axis) =>
    axis === "palette"
      ? `palette (distance ${p.paletteDistance} < ${PALETTE_MIN_DISTANCE})`
      : axis === "composition"
        ? `composition (distance ${p.layoutDistance} < ${LAYOUT_MIN_DISTANCE})`
        : `typography (${p.typographyDifferences.length} of 5 attributes differ: ${p.typographyDifferences.join(", ") || "none"})`;
  const failed = report.pairs.filter((p) => p.failed);
  const generic = report.proposals.filter((p) => p.generic);
  const font = (r?: TypeRole) =>
    r ? `${r.family} ${r.size}px/${r.weight}` : "-";
  const counts = `${report.pairs.length} pairs, ${failed.length} too similar, ${generic.length} generic`;
  const others = report.pairs.length;
  return [
    report.focus === undefined
      ? `Distinctiveness: ${report.ok ? "PASS" : "FAIL"} (${report.proposals.length} proposals, ${counts})`
      : `Distinctiveness of ${report.focus} (initial view) against ${others} other proposal${others === 1 ? "" : "s"}: ${report.ok ? "PASS" : "FAIL"} (${counts})`,
    ...report.proposals.map(
      (p) =>
        `  ${p.id}: ${p.palette
          .slice(0, 3)
          .map((s) => s.hex)
          .join(
            " ",
          )} | ${font(p.typography.display)} + ${font(p.typography.body)} | ${p.visuals} visuals`,
    ),
    ...(failed.length
      ? [
          `Too similar (similar on more than ${PAIR_MAX_SIMILAR_AXES} of palette, typography, composition):`,
          ...failed.map(
            (p) =>
              `  ${p.a} ~ ${p.b}: ${p.similar.map((axis) => detail(p, axis)).join("; ")}`,
          ),
        ]
      : []),
    ...(generic.length
      ? ["Generic look:", ...generic.map((p) => `  ${p.id}: ${p.reason}`)]
      : []),
    ...(report.skippedPairs.length
      ? [
          "Skipped pairs (not a failure):",
          ...report.skippedPairs.map((p) => `  ${p.a} ~ ${p.b}: ${p.message}`),
        ]
      : []),
    ...(report.timeouts.length
      ? ["Timed out:", ...report.timeouts.map((t) => `  ${t.id}: ${t.message}`)]
      : []),
  ].join("\n");
}
