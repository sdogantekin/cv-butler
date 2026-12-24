import { extractResumeText, ResumeReadError } from "@/lib/parsers/resume-file";
import { analyzeResumeLayout } from "./analyze";
import type { LayoutReport } from "./schema";

// The report already holds the text, so the file is parsed once. If only the
// layout inspection fails, a readable file still gets reviewed without it.
export async function readResumeWithLayout(
  buffer: Buffer,
  mimeType: string,
): Promise<{ resumeText: string; layoutReport: LayoutReport | null }> {
  let layoutReport: LayoutReport;
  try {
    layoutReport = await analyzeResumeLayout(buffer, mimeType);
  } catch {
    // The analyzer logs the error name. This throws for unreadable files.
    return { resumeText: await extractResumeText(buffer, mimeType), layoutReport: null };
  }
  if (!layoutReport.extractedText) throw new ResumeReadError("resume_no_text");
  return { resumeText: layoutReport.extractedText, layoutReport };
}
