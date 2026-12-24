import { beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "@/lib/i18n/dictionaries/en";
import { docx, DOCX_MIME } from "@/lib/layout/fixtures";

// The real parsers run against real bytes; auth, the database, the rate limit
// and the LLM are mocked.
const { refundAction, getChatModel } = vi.hoisted(() => ({
  refundAction: vi.fn(),
  getChatModel: vi.fn(() => {
    throw new Error("LLM must not be called");
  }),
}));

vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: "user-1" } }) }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/db/schema", () => ({ resumes: {}, analyses: {} }));
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/lib/i18n/locale-cookie", () => ({ getLocale: async () => "en" }));
vi.mock("@/lib/llm/provider", () => ({ getChatModel }));
vi.mock("@/lib/rate-limit", () => ({
  checkAndConsumeAction: async () => ({ allowed: true, remaining: 2, usageId: "usage-1" }),
  refundAction,
}));

import { POST as score } from "./score/route";
import { POST as matchUpload } from "./match-upload/route";
import { POST as coverLetter } from "./cover-letter/route";
import { POST as interviewPrep } from "./interview-prep/route";

// A valid one-page PDF with no text layer, like a scan.
function textlessPdf(): Buffer {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf);
}

function upload(bytes: Buffer, type = "application/pdf") {
  const name = type === DOCX_MIME ? "resume.docx" : "resume.pdf";
  const form = new FormData();
  form.append("resume", new File([new Uint8Array(bytes)], name, { type }));
  form.append("jobDescriptionText", "TypeScript developer");
  return new Request("http://localhost/api/analyze", { method: "POST", body: form });
}

const ROUTES = [
  ["score", score],
  ["match-upload", matchUpload],
  ["cover-letter", coverLetter],
  ["interview-prep", interviewPrep],
] as const;

describe.each(ROUTES)("%s route with an unreadable resume", (_name, post) => {
  beforeEach(() => {
    refundAction.mockClear();
    getChatModel.mockClear();
  });

  it("returns a localized error and refunds the action for a corrupt PDF", async () => {
    const response = await post(upload(Buffer.from("this is not a pdf")));

    expect(response.status).toBe(422);
    expect((await response.json()).error).toBe(en.errors.resume_parsing_failed);
    expect(refundAction).toHaveBeenCalledWith("usage-1");
    expect(getChatModel).not.toHaveBeenCalled();
  });

  it("rejects a PDF with no text layer before any LLM call", async () => {
    const response = await post(upload(textlessPdf()));

    expect(response.status).toBe(422);
    expect((await response.json()).error).toBe((en.errors as Record<string, string>).resume_no_text);
    expect(refundAction).toHaveBeenCalledWith("usage-1");
    expect(getChatModel).not.toHaveBeenCalled();
  });

  it("rejects a DOCX that decompresses past the size cap", async () => {
    const bomb = await docx({ padding: 60 * 1024 * 1024 });
    const response = await post(upload(bomb, DOCX_MIME));

    expect(response.status).toBe(422);
    expect((await response.json()).error).toBe(en.errors.resume_parsing_failed);
    expect(refundAction).toHaveBeenCalledWith("usage-1");
    expect(getChatModel).not.toHaveBeenCalled();
  });
});
