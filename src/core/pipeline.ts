import {
  DesignSpecSchema,
  ProjectBriefSchema,
  UXAnalysisSchema,
  EvaluationReportSchema,
  type DesignSpec,
  type EvaluationReport,
  type LayoutFingerprint,
  type ProjectBrief,
  type UXAnalysis,
} from "./contracts";
import { presentationSpecs } from "./presentations";

export function validateBrief(input: unknown): ProjectBrief {
  return ProjectBriefSchema.parse(input);
}
export function analyzeUX(brief: ProjectBrief): UXAnalysis {
  const valid = validateBrief(brief);
  return UXAnalysisSchema.parse({
    briefId: valid.id,
    priorityFlows: valid.tasks,
    informationHierarchy: [...valid.views],
    accessibilityNeeds: [
      "Keyboard operability and visible focus",
      "Meaningful labels and contrast",
    ],
    usabilityRisks: [
      "Dense records can obscure important status",
      "Mobile tables require a usable alternative",
    ],
    assumptions: [
      "Users have permission to manage fictional employee records",
      ...valid.constraints.slice(0, 5),
    ],
  });
}
export interface GenerationRequest {
  brief: ProjectBrief;
  analysis: UXAnalysis;
  seed: string;
  count: 6;
  constraints: {
    missingAxes: string[];
    acceptedFingerprints: LayoutFingerprint[];
  };
}
/** Provider output is untrusted. A provider owns network timeout and secret handling. */
export interface DesignProvider {
  generate(request: GenerationRequest): Promise<unknown>;
}
export const demoProvider: DesignProvider = {
  async generate({ brief, seed }) {
    return presentationSpecs(brief, seed);
  },
};
export interface Comparison {
  leftId: string;
  rightId: string;
  similarity: number;
  explanation: string;
}
export interface Rejection {
  id: string;
  reason: string;
}
export interface DiversityResult {
  ok: boolean;
  accepted: DesignSpec[];
  rejected: Rejection[];
  comparisons: Comparison[];
  attempts: number;
  errors: string[];
}
// Structural axes dominate decoration; the threshold is a heuristic, not a creativity measurement.
const weights: Record<keyof LayoutFingerprint, number> = {
  structure: 0.35,
  navigation: 0.25,
  hierarchy: 0.2,
  density: 0.08,
  visualLanguage: 0.07,
  colorFamily: 0.05,
};
export const DUPLICATE_THRESHOLD = 0.8;
export function compareDesigns(
  left: DesignSpec,
  right: DesignSpec,
): Comparison {
  const same = (Object.keys(weights) as (keyof LayoutFingerprint)[]).filter(
    (key) => left.layoutFingerprint[key] === right.layoutFingerprint[key],
  );
  const similarity =
    Math.round(same.reduce((sum, key) => sum + weights[key], 0) * 100) / 100;
  return {
    leftId: left.id,
    rightId: right.id,
    similarity,
    explanation: `Matching axes: ${same.join(", ") || "none"}; weighted similarity ${similarity.toFixed(2)} (structure 0.35, navigation 0.25, hierarchy 0.20; threshold ${DUPLICATE_THRESHOLD}).`,
  };
}
export async function validateAndDiversify(
  input: unknown,
  provider: DesignProvider,
  seed: string,
): Promise<DiversityResult> {
  const brief = validateBrief(input);
  if (typeof seed !== "string" || seed.length > 128)
    throw new Error("Seed must be a string of at most 128 characters");
  const accepted: DesignSpec[] = [],
    rejected: Rejection[] = [],
    comparisons: Comparison[] = [],
    errors: string[] = [];
  let attempts = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    attempts++;
    let output: unknown;
    try {
      output = await provider.generate({
        brief,
        analysis: analyzeUX(brief),
        seed,
        count: 6,
        constraints: {
          missingAxes: attempt ? ["structure", "navigation", "hierarchy"] : [],
          acceptedFingerprints: accepted.map((spec) => ({
            ...spec.layoutFingerprint,
          })),
        },
      });
    } catch {
      errors.push(`Provider failed on attempt ${attempt + 1}`);
      continue;
    }
    if (!Array.isArray(output) || output.length > 30) {
      errors.push(
        `Attempt ${attempt + 1} must return an array of at most 30 specs`,
      );
      continue;
    }
    // A full but structurally insufficient set cannot be extended; retry it as a new set.
    if (
      attempt === 1 &&
      accepted.length === 6 &&
      new Set(accepted.map((spec) => spec.layoutFingerprint.structure)).size < 4
    ) {
      for (const spec of accepted)
        rejected.push({
          id: spec.id,
          reason: "First set has fewer than four structural families",
        });
      accepted.length = 0;
    }
    for (const [index, candidate] of output.entries()) {
      const parsed = DesignSpecSchema.safeParse(candidate);
      if (!parsed.success) {
        rejected.push({
          id: `attempt-${attempt + 1}-item-${index + 1}`,
          reason: "Invalid design spec",
        });
        continue;
      }
      const spec = parsed.data;
      if (spec.briefId !== brief.id) {
        rejected.push({
          id: spec.id,
          reason: "Brief reference does not match",
        });
        continue;
      }
      if (accepted.some((item) => item.id === spec.id)) {
        rejected.push({ id: spec.id, reason: "Duplicate id" });
        continue;
      }
      const pairs = accepted.map((item) => compareDesigns(item, spec));
      comparisons.push(...pairs);
      const duplicate = pairs.find(
        (pair) => pair.similarity >= DUPLICATE_THRESHOLD,
      );
      if (duplicate) {
        rejected.push({
          id: spec.id,
          reason: `Too similar to ${duplicate.leftId} (${duplicate.similarity})`,
        });
        continue;
      }
      if (accepted.length < 6) accepted.push(spec);
    }
    if (
      accepted.length >= 6 &&
      new Set(accepted.map((spec) => spec.layoutFingerprint.structure)).size >=
        4
    )
      break;
    // Retry once even with four or five distinct specs: the requested set has six.
  }
  const structures = new Set(
    accepted.map((spec) => spec.layoutFingerprint.structure),
  );
  const ok = accepted.length === 6 && structures.size >= 4;
  if (!ok)
    errors.push(
      "Need six accepted designs with at least four different structures; heuristic may require human review.",
    );
  return { ok, accepted, rejected, comparisons, attempts, errors };
}
export function contrastRatio(first: string, second: string): number {
  const luminance = (hex: string) => {
    if (!/^#[\da-fA-F]{6}$/.test(hex))
      throw new Error("Expected six-digit hex color");
    const channels = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return (
      0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
    );
  };
  const a = luminance(first),
    b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
export function evaluateDesign(
  specInput: unknown,
  comparisons: Comparison[] = [],
): EvaluationReport {
  const spec = DesignSpecSchema.parse(specInput);
  const textContrast = contrastRatio(spec.tokens.text, spec.tokens.surface);
  const accentContrast = contrastRatio(
    spec.tokens.accentText,
    spec.tokens.accent,
  );
  const relevant = comparisons.filter(
    (item) => item.leftId === spec.id || item.rightId === spec.id,
  );
  return EvaluationReportSchema.parse({
    specId: spec.id,
    schemaErrors: [],
    renderIssues: [],
    accessibility: [
      `Text/surface contrast ${textContrast.toFixed(2)}:1; accent text/accent ${accentContrast.toFixed(2)}:1.`,
      "Contrast is a basic token check, not WCAG certification.",
    ],
    structuralSimilarity: relevant
      .slice(0, 30)
      .map((item) => `${item.leftId} vs ${item.rightId}: ${item.explanation}`),
    visualVariety:
      "Weighted fingerprint comparison is a heuristic, not a measure of creativity.",
    scores: [
      {
        name: "token contrast",
        value: Math.min(1, Math.min(textContrast, accentContrast) / 4.5),
        explanation:
          "Lower of text/surface and accent-text/accent contrast divided by 4.5, capped at 1.",
      },
    ],
    observations: [
      "Rendering, keyboard interaction, responsive overflow and actual accessibility have not been evaluated.",
    ],
  });
}
export interface PipelineStage {
  name: string;
  durationMs: number;
}
export interface GenerationResult {
  brief: ProjectBrief;
  analysis: UXAnalysis;
  specs: DesignSpec[];
  diversity: DiversityResult;
  evaluations: EvaluationReport[];
  stages: PipelineStage[];
}
export async function generateDesigns(
  input: unknown,
  options: { seed: string; provider: DesignProvider },
): Promise<GenerationResult> {
  const stages: PipelineStage[] = [];
  let start = performance.now();
  const brief = validateBrief(input);
  stages.push({ name: "validateBrief", durationMs: performance.now() - start });
  start = performance.now();
  const analysis = analyzeUX(brief);
  stages.push({ name: "analyzeUX", durationMs: performance.now() - start });
  start = performance.now();
  const diversity = await validateAndDiversify(
    brief,
    options.provider,
    options.seed,
  );
  stages.push({ name: "diversify", durationMs: performance.now() - start });
  start = performance.now();
  const evaluations = diversity.accepted.map((spec) =>
    evaluateDesign(spec, diversity.comparisons),
  );
  stages.push({
    name: "evaluateTokens",
    durationMs: performance.now() - start,
  });
  return {
    brief,
    analysis,
    specs: diversity.accepted,
    diversity,
    evaluations,
    stages,
  };
}
export function generateDemo(
  input: unknown,
  seed = "demo",
): Promise<GenerationResult> {
  return generateDesigns(input, { seed, provider: demoProvider });
}
