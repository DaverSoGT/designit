import { describe, expect, it } from "vitest";
import {
  PHONE_HEIGHT,
  PHONE_MIN_SCALE,
  PHONE_WIDTH,
  phoneScale,
  phoneScaleLabel,
} from "../../src/studio/phone-frame";

describe("phoneScale", () => {
  it("frames a 390 x 844 phone", () => {
    expect([PHONE_WIDTH, PHONE_HEIGHT]).toEqual([390, 844]);
  });

  it("never enlarges the phone", () => {
    expect(phoneScale(390, 844)).toBe(1);
    expect(phoneScale(1200, 2000)).toBe(1);
  });

  it("fits the narrower of the two limits", () => {
    expect(phoneScale(195, 844)).toBe(0.5);
    expect(phoneScale(390, 633)).toBe(0.75);
    expect(phoneScale(312, 844)).toBe(0.8);
    expect(phoneScale(195, 700)).toBe(0.5);
  });

  it("stops shrinking for a short window at half size, so the page scrolls", () => {
    expect(PHONE_MIN_SCALE).toBe(0.5);
    for (const height of [422, 300, 0, -60])
      expect(phoneScale(800, height)).toBe(0.5);
  });

  it("lets a narrow space go below half size, so nothing scrolls sideways", () => {
    expect(phoneScale(156, 844)).toBe(0.4);
    expect(phoneScale(156, 100)).toBe(0.4);
  });

  it("stays at full size while there is nothing to measure", () => {
    for (const [width, height] of [
      [0, 844],
      [-16, 844],
      [Number.NaN, 844],
      [390, Number.NaN],
    ] as const)
      expect(phoneScale(width, height)).toBe(1);
  });
});

describe("phoneScaleLabel", () => {
  it("names the size, and the scale only below 100%", () => {
    expect(phoneScaleLabel(1)).toBe("Phone frame 390 × 844.");
    expect(phoneScaleLabel(0.5)).toBe("Phone frame 390 × 844, shown at 50%.");
    // Rounded down, so a reduced frame never reads as 100%.
    expect(phoneScaleLabel(0.999)).toBe("Phone frame 390 × 844, shown at 99%.");
  });
});
