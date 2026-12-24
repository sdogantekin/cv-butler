import type { LayoutCheckId, LayoutFinding, LayoutReport } from "@/lib/layout/schema";
import { MONTH } from "@/lib/layout/text-checks";
import type { ExperienceEntry, ParsedResume } from "@/lib/schemas/resume";

export interface AtsCategoryResult {
  name: string;
  score: number;
  findings: string[];
}

// Product heuristics, not measured against any particular ATS.
export const ATS_CATEGORY_WEIGHTS: Readonly<Record<string, number>> = {
  // LLM-judged (see score.ts); weighted highest as the most predictive,
  // genuinely-judgment-based signal.
  "Keyword & Content Relevance": 30,
  // Deterministic, from the layout analyzer: what a parser can actually read.
  "Formatting & Parseability": 20,
  "Quantified Achievements": 15,
  "Contact Information": 10,
  "Section Structure": 10,
  "Resume Length & Content Depth": 10,
  "Date Formatting": 5,
};

export function computeOverallAtsScore(categories: { name: string; score: number }[]): number {
  let weightedSum = 0;
  let weightTotal = 0;
  for (const category of categories) {
    const weight = ATS_CATEGORY_WEIGHTS[category.name];
    if (weight === undefined) {
      throw new Error(`computeOverallAtsScore: unknown category "${category.name}"`);
    }
    weightedSum += category.score * weight;
    weightTotal += weight;
  }
  if (weightTotal === 0) return 0;
  return Math.round(weightedSum / weightTotal);
}

// One below the "strong" verdict.
export const ATS_FAIL_SCORE_CAP = 84;
const CAPPING_CHECKS: LayoutCheckId[] = ["multi_column", "garbled_characters", "text_density"];

export function atsCapReasons(layout: LayoutReport | null): LayoutCheckId[] {
  return (layout?.findings ?? [])
    .filter((f) => f.status === "fail" && CAPPING_CHECKS.includes(f.id))
    .map((f) => f.id);
}

// A file a parser can't read reliably must not be called strong, however good
// its content is.
export function applyAtsFailCap(weightedScore: number, layout: LayoutReport | null): number {
  return atsCapReasons(layout).length ? Math.min(weightedScore, ATS_FAIL_SCORE_CAP) : weightedScore;
}

// Points off "Formatting & Parseability" (product heuristics). Checks absent
// here never cost points in this category: section_headings belongs to Section
// Structure, date_formats to Date Formatting, contact_header_footer already
// shows up as missing contact details, and page_count is informational.
export const FORMATTING_PENALTIES: Partial<Record<LayoutCheckId, { warn?: number; fail?: number }>> = {
  multi_column: { warn: 5, fail: 50 },
  garbled_characters: { warn: 10, fail: 40 },
  text_density: { fail: 60 },
  tables: { warn: 10 },
  text_boxes: { warn: 10 },
  letter_spaced_headings: { warn: 10 },
  images_graphics: { warn: 5 },
  icon_glyphs: { warn: 5 },
};

export function checkFormatting(layout: LayoutReport): AtsCategoryResult {
  let score = 100;
  const findings: string[] = [];
  for (const { id, status, evidence } of layout.findings) {
    if (status !== "warn" && status !== "fail") continue;
    const penalty = FORMATTING_PENALTIES[id]?.[status];
    if (!penalty) continue;
    score -= penalty;
    findings.push(`${evidence} (${status === "fail" ? "serious" : "minor"}, -${penalty})`);
  }
  if (findings.length === 0) findings.push("No layout or parsing problems were detected.");
  return { name: "Formatting & Parseability", score: Math.max(0, score), findings };
}

function findingById(layout: LayoutReport | null, id: LayoutCheckId): LayoutFinding | undefined {
  return layout?.findings.find((f) => f.id === id);
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+()\d][\d\s().-]{6,}\d$/;

export function checkContactInformation(
  resume: ParsedResume,
  layout: LayoutReport | null = null,
): AtsCategoryResult {
  const findings: string[] = [];
  const marginOnly = findingById(layout, "contact_header_footer");
  if (marginOnly?.status === "fail") {
    findings.push(`${marginOnly.evidence} That text is not read, so move it into the body.`);
  }
  let passed = 0;

  if (resume.fullName.trim()) {
    passed++;
    findings.push("Full name is present.");
  } else {
    findings.push("Full name is missing.");
  }

  if (!resume.email) {
    findings.push("Email address is missing.");
  } else if (EMAIL_REGEX.test(resume.email)) {
    passed++;
    findings.push("Email address is present and well-formed.");
  } else {
    findings.push(`Email address "${resume.email}" does not look like a valid email address.`);
  }

  if (!resume.phone) {
    findings.push("Phone number is missing.");
  } else if (PHONE_REGEX.test(resume.phone)) {
    passed++;
    findings.push("Phone number is present and plausible.");
  } else {
    findings.push(`Phone number "${resume.phone}" does not look like a valid phone number.`);
  }

  return { name: "Contact Information", score: Math.round((passed / 3) * 100), findings };
}

const HEADING_PENALTY = 5;

export function checkSectionStructure(
  resume: ParsedResume,
  layout: LayoutReport | null = null,
): AtsCategoryResult {
  const findings: string[] = [];
  let passed = 0;

  if (resume.summary && resume.summary.trim()) {
    passed++;
    findings.push("Summary section is present.");
  } else {
    findings.push("Summary section is missing.");
  }

  if (resume.experience.length > 0) {
    passed++;
    findings.push(`Experience section has ${resume.experience.length} entry/entries.`);
  } else {
    findings.push("Experience section is empty — no work experience entries found.");
  }

  if (resume.education.length > 0) {
    passed++;
    findings.push(`Education section has ${resume.education.length} entry/entries.`);
  } else {
    findings.push("Education section is empty — no education entries found.");
  }

  if (resume.skills.length > 0) {
    passed++;
    findings.push(`Skills section lists ${resume.skills.length} skill(s).`);
  } else {
    findings.push("Skills section is empty — no skills listed.");
  }

  // An empty section already lost its points, and a letter-spaced heading is
  // already counted under formatting.
  const spaced = findingById(layout, "letter_spaced_headings")?.status === "warn";
  const unlabelled = spaced
    ? []
    : (findingById(layout, "section_headings")?.missing ?? []).filter((key) => resume[key].length > 0);
  if (unlabelled.length > 0) {
    findings.push(`No standard heading for: ${unlabelled.join(", ")}.`);
  }

  const score = Math.round((passed / 4) * 100) - HEADING_PENALTY * unlabelled.length;
  return { name: "Section Structure", score: Math.max(0, score), findings };
}

function isBlank(value: string | null): boolean {
  return !value || !value.trim();
}

const MIXED_DATES_SCORE = 80;
const MISSING_START_PENALTY = 15;

// Style comes from the raw text (the date_formats finding), because the
// extraction step normalizes every date. Returns null when the category should
// be left out: dates exist but their style can't be judged.
export function checkDateFormatting(
  resume: ParsedResume,
  layout: LayoutReport | null = null,
): AtsCategoryResult | null {
  const name = "Date Formatting";
  const entries = [...resume.experience, ...resume.education];
  if (entries.every((e) => isBlank(e.startDate) && isBlank(e.endDate))) {
    return { name, score: 0, findings: ["No dates were found on any experience or education entry."] };
  }

  const style = findingById(layout, "date_formats");
  const judged = style?.status === "pass" || style?.status === "warn" ? style : null;
  const missingStart = resume.experience.filter((e) => isBlank(e.startDate));
  if (!judged && missingStart.length === 0) return null;

  const findings: string[] = [];
  if (judged) findings.push(judged.evidence);
  if (missingStart.length > 0) {
    findings.push(
      `startDate missing on ${missingStart.length} of ${resume.experience.length} experience entries (${missingStart
        .map((e) => `${e.company} — ${e.title}`)
        .join(", ")}).`,
    );
  }
  const base = judged?.status === "warn" ? MIXED_DATES_SCORE : 100;
  return { name, score: Math.max(0, base - MISSING_START_PENALTY * missingStart.length), findings };
}

const MIN_DESC_LEN = 40;
const MAX_DESC_LEN = 2000;

export function checkContentDepth(resume: ParsedResume): AtsCategoryResult {
  const n = resume.experience.length;
  const findings: string[] = [`Resume has ${n} experience entry/entries.`];

  let subScoreA: number;
  if (n === 0) {
    subScoreA = 0;
  } else if (n <= 8) {
    subScoreA = 30;
  } else {
    subScoreA = 20;
    findings.push(`Resume has an unusually high number of experience entries (${n}); consider consolidating older or less relevant roles.`);
  }

  let subScoreB: number;
  if (n === 0) {
    subScoreB = 0;
    findings.push("No experience descriptions to evaluate.");
  } else {
    const tooShort = resume.experience.filter((e) => e.description.trim().length < MIN_DESC_LEN);
    const tooLong = resume.experience.filter((e) => e.description.trim().length > MAX_DESC_LEN);
    const adequateCount = n - tooShort.length - tooLong.length;
    subScoreB = Math.round((adequateCount / n) * 70);

    if (tooShort.length > 0) {
      findings.push(
        `${tooShort.length} of ${n} experience description(s) are missing or too short (<${MIN_DESC_LEN} characters) to convey real accomplishments: ${tooShort.map((e) => `${e.company} — ${e.title}`).join(", ")}.`,
      );
    } else {
      findings.push(`0 of ${n} experience descriptions are too short.`);
    }
    if (tooLong.length > 0) {
      findings.push(
        `${tooLong.length} of ${n} experience description(s) are unusually long (>${MAX_DESC_LEN} characters): ${tooLong.map((e) => `${e.company} — ${e.title}`).join(", ")}.`,
      );
    } else {
      findings.push(`0 of ${n} experience descriptions are unusually long.`);
    }
  }

  return { name: "Resume Length & Content Depth", score: Math.min(100, subScoreA + subScoreB), findings };
}

// Numbers that are not achievements: standards, "24/7", technology versions,
// dates and bare years.
const NOT_METRICS = [
  /\b(?:ISO|IEC|DIN|RFC)(?:\/IEC)?[\s-]?\d+(?:[-:]\d+)*/g,
  /\b24\s?[/x]\s?7\b/g,
  /(?<![\p{L}\d])(?:Java|Python|PHP|Angular|React|Vue|Node(?:\.js)?|Spring(?: Boot)?|\.NET|Windows|iOS|Android|C\+\+|ES|HTML|CSS)\s?v?\d+(?:\.\d+)*(?!\d|[.,]\d|\s?%)/gu,
  new RegExp(`(?<!\\p{L})${MONTH}\\.?\\s+(?:\\d{1,2},?\\s+)?(?:19|20)\\d{2}(?!\\d)`, "giu"),
  /\b\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d{2}\b/g,
  /\b\d{1,2}[./](?:19|20)\d{2}\b/g,
  /\b(?:19|20)\d{2}-\d{2}(?:-\d{2})?\b/g,
  // A year, unless money, a unit or a suffix marks it as a quantity.
  /(?<![$€£₺]\s?)(?<![\p{L}\d]|\d[.,])(?:19|20)\d{2}(?![\p{L}\d]|[.,]\d|\s?[%€+]|\s(?:EUR|USD|GBP|TL)\b)/gu,
];
const CURRENCY_AMOUNT = /[$€£₺]\s?\d/;
const NUMBER = /(?<![\p{L}\d])\d+(?:[.,]\d+)*(?=(?:[kKMBx]|bn|ms)?(?![\p{L}\d]))/u;

export function hasQuantifiedMetric(text: string): boolean {
  const rest = NOT_METRICS.reduce((value, pattern) => value.replace(pattern, " "), text);
  return CURRENCY_AMOUNT.test(rest) || NUMBER.test(rest);
}

export function checkQuantifiedAchievements(experience: ExperienceEntry[]): AtsCategoryResult {
  const n = experience.length;

  if (n === 0) {
    return {
      name: "Quantified Achievements",
      score: 0,
      findings: ["No experience entries, so no quantified achievements are present."],
    };
  }

  const withoutMetrics = experience.filter((e) => !hasQuantifiedMetric(e.description));
  const quantifiedCount = n - withoutMetrics.length;

  const findings = [
    `${quantifiedCount} of ${n} experience description(s) contain a quantified metric (number, %, or currency); ${withoutMetrics.length} do not.`,
  ];
  if (withoutMetrics.length > 0) {
    findings.push(
      `Entries without quantified metrics: ${withoutMetrics.slice(0, 5).map((e) => `${e.company} — ${e.title}`).join(", ")}.`,
    );
  }

  return { name: "Quantified Achievements", score: Math.round((quantifiedCount / n) * 100), findings };
}

// Without a layout report (the analyzer failed) there is no formatting
// category and dates have no style to judge.
export function runDeterministicAtsChecks(
  resume: ParsedResume,
  layout: LayoutReport | null = null,
): AtsCategoryResult[] {
  const dates = checkDateFormatting(resume, layout);
  return [
    checkContactInformation(resume, layout),
    checkSectionStructure(resume, layout),
    ...(dates ? [dates] : []),
    checkContentDepth(resume),
    checkQuantifiedAchievements(resume.experience),
    ...(layout ? [checkFormatting(layout)] : []),
  ];
}
