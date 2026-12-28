import { beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeResumeLayout } from "@/lib/layout/analyze";
import { BODY, column, pdf, PDF_MIME } from "@/lib/layout/fixtures";
import { POST } from "./route";

const { inserted, invoke } = vi.hoisted(() => ({ inserted: [] as unknown[], invoke: vi.fn() }));

vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: "user-1" } }) }));
vi.mock("@/db", () => ({
  db: {
    insert: () => ({
      values: (row: unknown) => {
        inserted.push(row);
        return { returning: async () => [{ id: "resume-1" }] };
      },
    }),
  },
}));
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/db/schema", () => ({ resumes: {}, analyses: {} }));
vi.mock("@/lib/i18n/locale-cookie", () => ({ getLocale: async () => "en" }));
vi.mock("@/lib/rate-limit", () => ({
  checkAndConsumeAction: async () => ({ allowed: true, remaining: 2, usageId: "usage-1" }),
  refundAction: vi.fn(),
}));
vi.mock("@/lib/graph", () => ({ graph: { invoke } }));
vi.mock("@/lib/layout/analyze", async (original) => {
  const actual = await original<typeof import("@/lib/layout/analyze")>();
  return { analyzeResumeLayout: vi.fn(actual.analyzeResumeLayout) };
});

const PARSED = {
  fullName: "Jane Example", email: null, phone: null, summary: null,
  experience: [], education: [], skills: [], languages: [], location: null,
};

function upload() {
  const form = new FormData();
  const bytes = new Uint8Array(pdf([{ rows: column(50, BODY) }]));
  form.append("resume", new File([bytes], "resume.pdf", { type: PDF_MIME }));
  return new Request("http://localhost/api/analyze/score", { method: "POST", body: form });
}

describe("score route", () => {
  beforeEach(() => {
    inserted.length = 0;
    invoke.mockReset().mockResolvedValue({
      parsedResume: PARSED,
      atsScore: { overallScore: 50, categories: [] },
      recommendations: [],
    });
  });

  it("feeds the report's text to the graph and returns it without storing or logging it", async () => {
    const logs = (["log", "warn", "error", "info"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const body = await (await POST(upload())).json();

    const { resumeText, layoutReport } = invoke.mock.calls[0][0];
    expect(resumeText).toBe(layoutReport.extractedText);
    expect(body.layoutReport.extractedText).toContain("Jane Example");
    expect(JSON.stringify(inserted)).not.toContain("onboarding");
    expect(JSON.stringify(inserted)).not.toContain("extractedText");
    expect(JSON.stringify(logs.flatMap((spy) => spy.mock.calls))).not.toContain("Jane");
    logs.forEach((spy) => spy.mockRestore());
  });

  it("carries on without a report when only the layout inspection fails", async () => {
    vi.mocked(analyzeResumeLayout).mockRejectedValueOnce(new Error("boom"));
    const response = await POST(upload());

    expect(response.status).toBe(200);
    expect((await response.json()).layoutReport).toBeNull();
    expect(invoke.mock.calls[0][0]).toMatchObject({ layoutReport: null });
    expect(invoke.mock.calls[0][0].resumeText).toContain("Jane Example");
  });
});
