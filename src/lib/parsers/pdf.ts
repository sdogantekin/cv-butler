import { PDFParse } from "pdf-parse";

// Text-layer PDFs only — scanned/image-only PDFs are out of scope for v1 (no OCR).
export async function extractPdfPages(buffer: Buffer): Promise<string[]> {
  // Copy: pdfjs may detach the underlying ArrayBuffer.
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    // Per page, because the combined `text` adds "-- 1 of 1 --" page markers,
    // which would make a scanned PDF look like it has content.
    const { pages } = await parser.getText();
    return pages.map((page) => page.text);
  } finally {
    await parser.destroy();
  }
}

export function joinPdfPages(pages: string[]): string {
  return pages.join("\n\n").trim();
}

export async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  return joinPdfPages(await extractPdfPages(buffer));
}
