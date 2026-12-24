import { ResumeReadError } from "@/lib/parsers/resume-file";
import { SUPPORTED_RESUME_MIME_TYPES } from "@/lib/schemas/upload";
import { analyzeDocx } from "./docx";
import { analyzePdf } from "./pdf";
import { LayoutReportSchema, type LayoutReport } from "./schema";

const [PDF, DOCX] = SUPPORTED_RESUME_MIME_TYPES;

// Deterministic, no LLM. Not wired into any route yet. A file with no text
// still gets a report; an unreadable one throws ResumeReadError.
export async function analyzeResumeLayout(buffer: Buffer, mimeType: string): Promise<LayoutReport> {
  if (mimeType !== PDF && mimeType !== DOCX) throw new ResumeReadError("resume_parsing_failed");
  try {
    const report = mimeType === PDF ? await analyzePdf(buffer) : await analyzeDocx(buffer);
    return LayoutReportSchema.parse(report);
  } catch (err) {
    if (err instanceof ResumeReadError) throw err;
    // The error name only: messages could echo file content.
    console.error("[layout] analysis failed:", err instanceof Error ? err.name : "unknown error");
    throw new ResumeReadError("resume_parsing_failed");
  }
}
