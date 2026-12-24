import { PDFParse } from "pdf-parse";

// Text-layer PDFs only — scanned/image-only PDFs are out of scope for v1 (no OCR).
export async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: buffer });
  try {
    // Join the pages ourselves: the combined `text` adds "-- 1 of 1 --" page
    // markers, which would make a scanned PDF look like it has content.
    const { pages } = await parser.getText();
    return pages
      .map((page) => page.text)
      .join("\n\n")
      .trim();
  } finally {
    await parser.destroy();
  }
}
