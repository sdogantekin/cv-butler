import { extractTextFromPdf } from "./pdf";
import { extractTextFromDocx } from "./docx";

// A resume we can't use. `code` is an ApiErrorCode the routes can localize.
export class ResumeReadError extends Error {
  constructor(readonly code: "resume_parsing_failed" | "resume_no_text") {
    super(code);
    this.name = "ResumeReadError";
  }
}

// Dispatches by mimetype and returns extracted text. The buffer is processed
// in memory only and never persisted — see project decision on resume storage.
export async function extractResumeText(buffer: Buffer, mimeType: string): Promise<string> {
  let text: string;
  try {
    text = await parseByMimeType(buffer, mimeType);
  } catch (err) {
    // Logged so a server-side fault (e.g. a missing PDF worker) isn't mistaken
    // for a bad upload. Parser errors describe the file format, not its text.
    console.error("[resume] parse failed:", err instanceof Error ? `${err.name}: ${err.message}` : "unknown error");
    throw new ResumeReadError("resume_parsing_failed");
  }
  if (!text) throw new ResumeReadError("resume_no_text");
  return text;
}

async function parseByMimeType(buffer: Buffer, mimeType: string): Promise<string> {
  switch (mimeType) {
    case "application/pdf":
      return extractTextFromPdf(buffer);
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return extractTextFromDocx(buffer);
    default:
      throw new Error(`Unsupported resume mime type: ${mimeType}`);
  }
}
