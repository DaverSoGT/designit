import { describe, expect, it } from "vitest";
import { FREE_ASSET_MAX_COUNT } from "../../src/core/adaptive";
import {
  MAX_BUNDLE_BYTES,
  importAdaptiveBundle,
} from "../../src/studio/adaptive-import";
import { REQUEST_LIMIT } from "../../server/input";
import {
  multiViews,
  surfaceBundle,
  surfaceFree,
} from "../fixtures/adaptive-surface";

const KIB = 1024;
const MIB = 1024 * KIB;
const bytesOf = (value: string) => new TextEncoder().encode(value).byteLength;

/** Nine proposals, each with a document at the 128 KiB cap; `filler` sets how much JSON escaping it costs. */
const fullBundle = (filler = "x") =>
  surfaceBundle({
    surface: "spa",
    free: () => surfaceFree("spa", multiViews, 128 * KIB, filler),
  });

describe("the bundle input cap", () => {
  it("fits nine documents at the per-surface cap, with their JSON escaping and a margin", () => {
    const plain = bytesOf(JSON.stringify(fullBundle()));
    // A document made only of characters JSON escapes (each costs two bytes).
    const escaped = bytesOf(JSON.stringify(fullBundle('"')));
    expect(plain).toBeGreaterThan(9 * 128 * KIB);
    expect(escaped).toBeGreaterThan(2 * 9 * 128 * KIB - 10 * KIB);
    // Worst case of the parts that are not documents: every manifest at its
    // own caps (assets travel as declarations, never as bytes) plus the
    // structured specs and the brief, which the examples and the old 1 MiB
    // cap held at well under 0.5 MiB.
    const manifests = 9 * FREE_ASSET_MAX_COUNT * (64 + 500 + 300);
    const structured = 9 * 64 * KIB + 256 * KIB;
    expect(escaped + manifests + structured).toBeLessThan(MAX_BUNDLE_BYTES);
    // At least half a MiB of margin over this generous estimate, and still a bounded input.
    expect(
      MAX_BUNDLE_BYTES - (escaped + manifests + structured),
    ).toBeGreaterThan(MIB / 2);
    expect(MAX_BUNDLE_BYTES).toBeLessThanOrEqual(8 * MIB);
  });

  it("imports nine proposals at the 128 KiB document cap", () => {
    for (const filler of ["x", '"'])
      expect(
        importAdaptiveBundle(JSON.stringify(fullBundle(filler))).proposals,
      ).toHaveLength(9);
  });

  it("rejects one byte over the cap with the size message that names it", () => {
    const message = `Bundle exceeds the ${MAX_BUNDLE_BYTES / MIB} MiB UTF-8 size limit.`;
    expect(() =>
      importAdaptiveBundle(" ".repeat(MAX_BUNDLE_BYTES + 1)),
    ).toThrow(message);
    expect(() =>
      importAdaptiveBundle("é".repeat(MAX_BUNDLE_BYTES / 2 + 1)),
    ).toThrow(message);
    // At the cap the size check passes and the content is judged instead.
    expect(() => importAdaptiveBundle(" ".repeat(MAX_BUNDLE_BYTES))).toThrow(
      "Bundle is not valid JSON.",
    );
  });

  it("keeps the session request limit one envelope above the bundle cap", () => {
    expect(REQUEST_LIMIT).toBe(MAX_BUNDLE_BYTES + 4096);
  });
});
