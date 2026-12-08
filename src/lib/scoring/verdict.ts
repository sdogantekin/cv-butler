export const ATS_VERDICTS = ["strong", "good", "needsWork", "poor"] as const;
export type AtsVerdict = (typeof ATS_VERDICTS)[number];

// Fixed thresholds so the label can never disagree with the number.
export function getAtsVerdict(score: number): AtsVerdict {
  if (score >= 85) return "strong";
  if (score >= 70) return "good";
  if (score >= 50) return "needsWork";
  return "poor";
}
