import { describe, expect, it } from "vitest";
import type { LayoutFinding, LayoutReport } from "@/lib/layout/schema";
import type { ExperienceEntry, ParsedResume } from "@/lib/schemas/resume";
import {
  applyAtsFailCap,
  ATS_CATEGORY_WEIGHTS,
  checkContactInformation,
  checkContentDepth,
  checkDateFormatting,
  checkFormatting,
  checkQuantifiedAchievements,
  checkSectionStructure,
  computeOverallAtsScore,
  hasQuantifiedMetric,
  runDeterministicAtsChecks,
} from "./ats-checks";

function baseResume(overrides: Partial<ParsedResume> = {}): ParsedResume {
  return {
    fullName: "Ada Lovelace",
    email: "ada@example.com",
    phone: "+44 20 7946 0958",
    summary: "Experienced software engineer.",
    experience: [],
    education: [],
    skills: ["TypeScript"],
    languages: [],
    certifications: [],
    otherSections: [],
    location: "London, UK",
    ...overrides,
  };
}

function experienceEntry(overrides: Partial<ExperienceEntry> = {}): ExperienceEntry {
  return {
    company: "Acme Corp",
    title: "Software Engineer",
    startDate: "2020-01",
    endDate: null,
    description: "Led a team of 5 engineers and grew revenue by 20%.",
    ...overrides,
  };
}

const report = (...findings: [LayoutFinding["id"], LayoutFinding["status"], Partial<LayoutFinding>?][]): LayoutReport => ({
  extractedText: "text",
  pageCount: 1,
  findings: findings.map(([id, status, extra]) => ({ id, status, evidence: `${id} evidence.`, ...extra })),
});

const school = { institution: "Acme University", degree: "BSc", field: null, startDate: "2015", endDate: "2019" };

describe("checkContactInformation", () => {
  it("scores 100 when name, email, and phone are all present and valid", () => {
    const result = checkContactInformation(baseResume());
    expect(result.score).toBe(100);
  });

  it("scores 0 when everything is missing", () => {
    const result = checkContactInformation(
      baseResume({ fullName: "", email: null, phone: null }),
    );
    expect(result.score).toBe(0);
    expect(result.findings).toContain("Full name is missing.");
    expect(result.findings).toContain("Email address is missing.");
    expect(result.findings).toContain("Phone number is missing.");
  });

  it("flags a malformed email distinctly from a missing one", () => {
    const result = checkContactInformation(baseResume({ email: "not-an-email" }));
    expect(result.score).toBe(67);
    expect(result.findings.some((f) => f.includes("does not look like a valid email"))).toBe(true);
  });

  it("scores 67 when only phone is missing", () => {
    const result = checkContactInformation(baseResume({ phone: null }));
    expect(result.score).toBe(67);
  });
});

describe("checkSectionStructure", () => {
  it("scores 100 when all sections are populated", () => {
    const result = checkSectionStructure(
      baseResume({ experience: [experienceEntry()], education: [{ institution: "MIT", degree: "BSc", field: null, startDate: null, endDate: null }] }),
    );
    expect(result.score).toBe(100);
  });

  it("scores 25 when only skills is present", () => {
    const result = checkSectionStructure(baseResume({ summary: null }));
    expect(result.score).toBe(25);
    expect(result.findings).toContain("Summary section is missing.");
    expect(result.findings).toContain("Experience section is empty — no work experience entries found.");
  });
});

describe("checkDateFormatting", () => {
  const dated = baseResume({ experience: [experienceEntry()], education: [school] });

  it("scores 100 or 80 from the date_formats finding", () => {
    expect(checkDateFormatting(dated, report(["date_formats", "pass"]))?.score).toBe(100);
    expect(checkDateFormatting(dated, report(["date_formats", "warn"]))?.score).toBe(80);
  });

  it("is left out when dates exist but their style can't be judged", () => {
    expect(checkDateFormatting(dated, report(["date_formats", "unknown"]))).toBeNull();
    expect(checkDateFormatting(dated, null)).toBeNull();
  });

  it("penalises experience entries without a start date, judged or not", () => {
    const resume = baseResume({ experience: [experienceEntry({ startDate: "", endDate: "2021" }), experienceEntry()] });
    expect(checkDateFormatting(resume, report(["date_formats", "unknown"]))?.score).toBe(85);
    expect(checkDateFormatting(resume, report(["date_formats", "warn"]))?.score).toBe(65);
  });

  it("does not require a start date on education", () => {
    const resume = baseResume({ education: [{ ...school, startDate: null }] });
    expect(checkDateFormatting(resume, report(["date_formats", "pass"]))?.score).toBe(100);
  });

  it("scores 0 when there are no dates at all", () => {
    expect(checkDateFormatting(baseResume(), null)?.score).toBe(0);
  });

  it.each(["pass", "unknown"] as const)(
    "never ranks a resume without dates above the same one with dates (%s)",
    (status) => {
      const undated = baseResume({
        experience: [experienceEntry({ startDate: "", endDate: null })],
        education: [{ ...school, startDate: null, endDate: null }],
      });
      // Weak everywhere else, where an extra category could lift the average.
      for (const keyword of [0, 30, 100]) {
        const overall = (resume: ParsedResume, finding: LayoutReport) =>
          computeOverallAtsScore([
            ...runDeterministicAtsChecks(resume, finding),
            { name: "Keyword & Content Relevance", score: keyword },
          ]);
        expect(overall(undated, report(["date_formats", "unknown"]))).toBeLessThanOrEqual(
          overall(dated, report(["date_formats", status])),
        );
      }
    },
  );
});

describe("checkFormatting", () => {
  it("takes a few points for a warn and many for a fail", () => {
    expect(checkFormatting(report(["multi_column", "warn"])).score).toBe(95);
    expect(checkFormatting(report(["multi_column", "fail"])).score).toBe(50);
  });

  it("ignores unknown findings and checks that belong elsewhere or are informational", () => {
    const result = checkFormatting(
      report(
        ["tables", "unknown"],
        ["page_count", "warn"],
        ["section_headings", "warn"],
        ["date_formats", "warn"],
        ["contact_header_footer", "fail"],
      ),
    );
    expect(result.score).toBe(100);
  });

  it("never goes below 0", () => {
    const worst = report(["multi_column", "fail"], ["garbled_characters", "fail"], ["text_density", "fail"]);
    expect(checkFormatting(worst).score).toBe(0);
  });
});

describe("section headings and contact details", () => {
  const resume = baseResume({ experience: [experienceEntry()], education: [school] });
  const headings: LayoutReport = report(["section_headings", "warn", { missing: ["experience", "skills"] }]);

  it("takes 5 points per filled section without a standard heading", () => {
    expect(checkSectionStructure(resume, headings).score).toBe(90);
    // An empty section has already lost its points.
    expect(checkSectionStructure(baseResume({ education: [school] }), headings).score).toBe(70);
  });

  it("leaves a letter-spaced heading to formatting", () => {
    const spaced = report(["section_headings", "warn", { missing: ["experience"] }], ["letter_spaced_headings", "warn"]);
    expect(checkSectionStructure(resume, spaced).score).toBe(100);
  });

  it("explains missing contact details that sit only in the header", () => {
    const result = checkContactInformation(baseResume(), report(["contact_header_footer", "fail"]));
    expect(result.findings[0]).toContain("move it into the body");
  });
});

describe("applyAtsFailCap", () => {
  it.each(["multi_column", "garbled_characters", "text_density"] as const)("caps at 84 when %s fails", (id) => {
    expect(applyAtsFailCap(95, report([id, "fail"]))).toBe(84);
    expect(applyAtsFailCap(60, report([id, "fail"]))).toBe(60);
    expect(applyAtsFailCap(95, report([id, "warn"]))).toBe(95);
  });

  it("does not cap for other findings or without a report", () => {
    expect(applyAtsFailCap(95, report(["contact_header_footer", "fail"]))).toBe(95);
    expect(applyAtsFailCap(95, null)).toBe(95);
  });
});

describe("checkContentDepth", () => {
  it("scores 0 when there is no experience", () => {
    expect(checkContentDepth(baseResume()).score).toBe(0);
  });

  it("treats a 39-character description as too short and a 40-character one as adequate", () => {
    const short = "a".repeat(39);
    const adequate = "a".repeat(40);
    const result = checkContentDepth(
      baseResume({
        experience: [experienceEntry({ description: short }), experienceEntry({ description: adequate })],
      }),
    );
    expect(result.findings.some((f) => f.includes("1 of 2 experience description(s)"))).toBe(true);
  });

  it("reduces the count sub-score for more than 8 experience entries", () => {
    const many = Array.from({ length: 9 }, () => experienceEntry());
    const result = checkContentDepth(baseResume({ experience: many }));
    expect(result.findings.some((f) => f.includes("unusually high number"))).toBe(true);
  });

  it("flags a description longer than 2000 characters", () => {
    const result = checkContentDepth(
      baseResume({ experience: [experienceEntry({ description: "a".repeat(2001) })] }),
    );
    expect(result.findings.some((f) => f.includes("unusually long"))).toBe(true);
  });
});

describe("checkQuantifiedAchievements", () => {
  it("scores 0 when there is no experience", () => {
    expect(checkQuantifiedAchievements([]).score).toBe(0);
  });

  it("computes the ratio of quantified to non-quantified descriptions", () => {
    const result = checkQuantifiedAchievements([
      experienceEntry({ company: "Acme", description: "Grew revenue by 20%." }),
      experienceEntry({ company: "Beta", description: "Worked on various projects." }),
    ]);
    expect(result.score).toBe(50);
    expect(result.findings.some((f) => f.includes("Beta"))).toBe(true);
  });
});

describe("hasQuantifiedMetric", () => {
  it.each([
    "Led 5 engineers.",
    "Grew revenue by 20%.",
    "Ciroyu %20 artırdı.",
    "Saved €1.2M.",
    "Managed a €2000 budget.",
    "Served 2,000 users.",
    "Scaled to 10k requests.",
    "Cut build time 3x.",
    "In 2019 cut costs by 15 percent.",
  ])("counts %s", (text) => {
    expect(hasQuantifiedMetric(text)).toBe(true);
  });

  it.each([
    "Joined in 2019.",
    "Product work, 2019-2021.",
    "Shipped in March 2020.",
    "Started 01.03.2020 and left 05/2021.",
    "Introduced ISO 27001 and ISO/IEC 9001:2015.",
    "Provided 24/7 support.",
    "Built services in Java 17 and Python 3.11.",
    "Moved the stack to S3 and OAuth2.",
    // Known miss: indistinguishable from a year without a thousands separator.
    "Served 2000 users.",
  ])("does not count %s", (text) => {
    expect(hasQuantifiedMetric(text)).toBe(false);
  });
});

describe("computeOverallAtsScore", () => {
  it("weights sum to 100", () => {
    const total = Object.values(ATS_CATEGORY_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(total).toBe(100);
  });

  it("computes a known weighted average", () => {
    const score = computeOverallAtsScore([
      { name: "Contact Information", score: 100 },
      { name: "Section Structure", score: 0 },
    ]);
    // (100*10 + 0*10) / (10+10) = 50
    expect(score).toBe(50);
  });

  it("throws on an unrecognized category name", () => {
    expect(() => computeOverallAtsScore([{ name: "Nonexistent", score: 50 }])).toThrow();
  });
});

describe("runDeterministicAtsChecks", () => {
  const resume = baseResume({ experience: [experienceEntry()] });
  const names = (layout: LayoutReport | null) => runDeterministicAtsChecks(resume, layout).map((r) => r.name);

  it("adds formatting when there is a layout report", () => {
    expect(names(report(["date_formats", "pass"]))).toEqual([
      "Contact Information",
      "Section Structure",
      "Date Formatting",
      "Resume Length & Content Depth",
      "Quantified Achievements",
      "Formatting & Parseability",
    ]);
  });

  it("leaves out formatting and unjudged dates without one", () => {
    expect(names(null)).toEqual([
      "Contact Information",
      "Section Structure",
      "Resume Length & Content Depth",
      "Quantified Achievements",
    ]);
  });
});
