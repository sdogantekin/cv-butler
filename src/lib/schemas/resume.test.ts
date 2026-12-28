import { describe, expect, it } from "vitest";
import { ParsedResumeSchema, ResumeExtractionSchema } from "./resume";

// What a resume stored before certifications and otherSections looks like.
const OLD = {
  fullName: "Jane Example",
  email: "jane@example.com",
  phone: null,
  summary: null,
  experience: [],
  education: [],
  skills: ["SQL"],
  languages: [],
  location: null,
};

describe("ParsedResumeSchema", () => {
  it("reads a stored resume without the new fields", () => {
    expect(ParsedResumeSchema.parse(OLD)).toEqual({ ...OLD, certifications: [], otherSections: [] });
  });

  it("keeps certifications and publications", () => {
    const resume = {
      ...OLD,
      certifications: [{ name: "PSM I", issuer: "Scrum.org", date: "2022" }],
      otherSections: [{ heading: "Publications", items: ["A sample paper, 2021"] }],
    };
    expect(ParsedResumeSchema.parse(resume)).toEqual(resume);
    expect(ResumeExtractionSchema.parse(resume)).toEqual(resume);
  });

  it("accepts a resume with neither", () => {
    const resume = { ...OLD, certifications: [], otherSections: [] };
    expect(ResumeExtractionSchema.parse(resume)).toEqual(resume);
  });

  it("requires both lists from the extraction step", () => {
    expect(ResumeExtractionSchema.safeParse(OLD).success).toBe(false);
  });
});
