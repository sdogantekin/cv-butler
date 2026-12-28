import { beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeResumeLayout } from "@/lib/layout/analyze";
import { BODY, column, MAIN, pdf, PDF_MIME, SIDEBAR, type Row } from "@/lib/layout/fixtures";
import { AtsScoreResultSchema } from "@/lib/schemas/analysis";
import type { ParsedResume } from "@/lib/schemas/resume";
import { getAtsVerdict } from "@/lib/scoring/verdict";
import { scoreNode } from "./score";

const llm = vi.hoisted(() => ({ keyword: 70, prompt: "" }));

// Writes feedback for whatever categories the prompt lists.
vi.mock("@/lib/llm/provider", () => ({
  getChatModel: () => ({
    withStructuredOutput: () => ({
      invoke: async (prompt: string) => {
        llm.prompt = prompt;
        const names = [...prompt.matchAll(/^### (.+) \(deterministic score/gm)].map((m) => m[1]);
        return {
          categoryFeedback: names.map((name) => ({ name, feedback: "ok" })),
          keywordRelevance: { score: llm.keyword, feedback: "ok" },
        };
      },
    }),
  }),
}));

const role = (description: string) => ({
  company: "Example Company",
  title: "Product Manager",
  startDate: "2021-01",
  endDate: "2023-03",
  description,
});
const resume = (description: string): ParsedResume => ({
  fullName: "Jane Example",
  email: "jane@example.test",
  phone: "+49 30 1234567",
  summary: "Product manager who builds tools for small teams.",
  experience: [role(description), role(description)],
  education: [{ institution: "Example University", degree: "BSc", field: null, startDate: "2013", endDate: "2017" }],
  skills: ["Discovery", "SQL"],
  languages: [],
  certifications: [],
  otherSections: [],
  location: null,
});
const EXCELLENT = resume("Led a team of 5 engineers and cut onboarding time by 30% for 12,000 users.");
const GENERIC = resume("Responsible for various tasks and worked with the team on many different things.");

// The same strings, drawn as one column, two columns in order, or row by row.
const main = column(170, MAIN);
const side = column(40, SIDEBAR, 694, 23);
const zigzag: Row[] = side.flatMap((row, i) => [row, main[i]]).filter(Boolean);
const LAYOUTS = {
  clean: column(50, [...MAIN, ...SIDEBAR]),
  inOrder: [...side, ...main],
  mixed: [...zigzag, ...main.slice(side.length)],
};

async function score(parsedResume: ParsedResume, rows: Row[] | null) {
  const layoutReport = rows ? await analyzeResumeLayout(pdf([{ rows }]), PDF_MIME) : null;
  const result = await scoreNode({ parsedResume, layoutReport, locale: "en" } as Parameters<typeof scoreNode>[0]);
  return result.atsScore!;
}
const category = (result: Awaited<ReturnType<typeof score>>, name: string) =>
  result.categories.find((c) => c.name === name)?.score;

describe("scoreNode with a layout report", () => {
  beforeEach(() => {
    llm.keyword = 70;
  });

  it("scores the same content lower with mixed columns than in a clean layout", async () => {
    const clean = await score(EXCELLENT, LAYOUTS.clean);
    const mixed = await score(EXCELLENT, LAYOUTS.mixed);
    expect(category(mixed, "Formatting & Parseability")).toBe(50);
    expect(clean.overallScore - mixed.overallScore).toBeGreaterThanOrEqual(8);
  });

  it("takes only a few points for columns that are read in order", async () => {
    const clean = await score(EXCELLENT, LAYOUTS.clean);
    const inOrder = await score(EXCELLENT, LAYOUTS.inOrder);
    expect(category(inOrder, "Formatting & Parseability")).toBe(95);
    expect(clean.overallScore - inOrder.overallScore).toBeLessThanOrEqual(2);
  });

  it("never calls excellent content in mixed columns strong, and says why", async () => {
    llm.keyword = 100;
    const mixed = await score(EXCELLENT, LAYOUTS.mixed);
    expect(mixed.overallScore).toBe(84);
    expect(getAtsVerdict(mixed.overallScore)).not.toBe("strong");
    expect(mixed.scoreCap).toEqual({ limit: 84, reasons: ["multi_column"] });
  });

  it("keeps weak generic content in a clean layout below good", async () => {
    llm.keyword = 30;
    const weak = await score(GENERIC, column(50, BODY.map((l) => l.replace(/30 percent|forty/, "many"))));
    expect(category(weak, "Quantified Achievements")).toBe(0);
    expect(weak.overallScore).toBeLessThan(70);
  });

  it("gives the LLM the findings but lets it change no score", async () => {
    const mixed = await score(EXCELLENT, LAYOUTS.mixed);
    expect(llm.prompt).toContain("Columns are mixed or read out of order");
    expect(mixed.formattingChecked).toBe(true);
  });

  it("says formatting was not checked without a report", async () => {
    const result = await score(EXCELLENT, null);
    expect(result.formattingChecked).toBe(false);
    expect(category(result, "Formatting & Parseability")).toBeUndefined();
  });

  it("still parses an analysis stored before these fields existed", () => {
    const old = { overallScore: 70, categories: [{ name: "Date Formatting", score: 90, feedback: "ok" }] };
    expect(AtsScoreResultSchema.parse(old)).toEqual(old);
  });
});
