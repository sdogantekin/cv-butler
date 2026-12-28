import { describe, expect, it, vi } from "vitest";
import type { ParsedResume } from "@/lib/schemas/resume";
import { buildSharedContext } from "../interview/brief";
import { analystNode } from "../interview/analyst";
import { copywriterNode } from "./copywriter";
import { matchNode } from "./match";
import { RESUME_SECTIONS_NOTE } from "./resume-sections";

const { prompts } = vi.hoisted(() => ({ prompts: [] as string[] }));
vi.mock("@/lib/llm/provider", () => ({
  getChatModel: () => ({
    withStructuredOutput: () => ({
      invoke: async (prompt: string) => {
        prompts.push(prompt);
        throw new Error("only the prompt matters here");
      },
    }),
  }),
}));
vi.mock("@/lib/search/company-search", () => ({ searchCompanyInfo: async () => null }));

const RESUME: ParsedResume = {
  fullName: "Jane Example", email: null, phone: null, summary: null,
  experience: [], education: [], skills: [], languages: [], location: null,
  certifications: [{ name: "Certified Scrum Master", issuer: null, date: null }],
  otherSections: [{ heading: "Publications", items: ["A sample paper"] }],
};

describe("certifications and other sections", () => {
  it("reach matching, the cover letter and interview prep, marked as part of the resume", async () => {
    prompts.length = 0;
    const job = "Certified Scrum Master required.";
    await matchNode({ parsedResume: RESUME, jobDescriptionText: job, companyName: null, locale: "en" } as never);
    await copywriterNode({ parsedResume: RESUME, jobDescriptionText: job, locale: "en" });
    await analystNode({ parsedResume: RESUME, jobDescriptionText: job, interviewerText: null, locale: "en" } as never);
    prompts.push(
      buildSharedContext({
        parsedResume: RESUME, jobDescriptionText: job, brief: null,
        companyResearch: null, interviewerResearch: null,
      }),
    );

    expect(prompts).toHaveLength(4);
    for (const prompt of prompts) {
      expect(prompt).toContain(RESUME_SECTIONS_NOTE);
      expect(prompt).toContain("Certified Scrum Master");
      expect(prompt).toContain("A sample paper");
    }
  });
});
