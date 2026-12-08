import { describe, expect, it } from "vitest";
import { getAtsVerdict } from "./verdict";

describe("getAtsVerdict", () => {
  it.each([
    [100, "strong"],
    [85, "strong"],
    [84, "good"],
    [70, "good"],
    [69, "needsWork"],
    [50, "needsWork"],
    [49, "poor"],
    [0, "poor"],
  ])("maps %i to %s", (score, verdict) => {
    expect(getAtsVerdict(score)).toBe(verdict);
  });
});
