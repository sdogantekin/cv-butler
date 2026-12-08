import { getAtsVerdict, type AtsVerdict } from "@/lib/scoring/verdict";

// Full class names (not interpolated) so Tailwind can see them.
const TONES: Record<AtsVerdict, { bar: string; pill: string }> = {
  strong: { bar: "bg-score-strong", pill: "bg-score-strong/10 text-score-strong dark:bg-score-strong/20" },
  good: { bar: "bg-score-good", pill: "bg-score-good/10 text-score-good dark:bg-score-good/20" },
  needsWork: { bar: "bg-score-fair", pill: "bg-score-fair/15 text-score-fair dark:bg-score-fair/20" },
  poor: { bar: "bg-score-poor", pill: "bg-score-poor/10 text-score-poor dark:bg-score-poor/20" },
};

// Same thresholds as the verdict label, so colour and wording always agree.
export function getScoreTone(score: number) {
  return TONES[getAtsVerdict(score)];
}
