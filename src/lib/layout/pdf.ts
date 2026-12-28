import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { extractPdfPages, joinPdfPages } from "@/lib/parsers/pdf";
import { cutOffHeadings, findColumns, judgeColumns, type Segment } from "./columns";
import type { LayoutFinding, LayoutLocation, LayoutReport } from "./schema";
import { checkDates, checkGlyphs, checkHeadings, finding, type TextLine } from "./text-checks";

// Positions and operators are read for this many pages; resumes are far shorter.
const MAX_INSPECTED_PAGES = 10;
const MIN_CHARS_PER_PAGE = 200;

type Matrix = [number, number, number, number, number, number];

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

const STROKES = new Set<number>([
  OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke,
  OPS.closeFillStroke, OPS.closeEOFillStroke,
]);
const IMAGES = new Set<number>([
  OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject,
]);

// Counts raster images and collects the positions of long straight rules.
function readOperators(fnArray: number[], argsArray: unknown[]) {
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  let images = 0;
  const horizontal = new Set<number>();
  const vertical = new Set<number>();

  const addRule = (x1: number, y1: number, x2: number, y2: number) => {
    const at = (x: number, y: number) => [
      ctm[0] * x + ctm[2] * y + ctm[4],
      ctm[1] * x + ctm[3] * y + ctm[5],
    ];
    const [ax, ay] = at(x1, y1);
    const [bx, by] = at(x2, y2);
    if (Math.abs(ay - by) < 1 && Math.abs(ax - bx) >= 20) horizontal.add(Math.round(ay));
    if (Math.abs(ax - bx) < 1 && Math.abs(ay - by) >= 12) vertical.add(Math.round(ax));
  };

  fnArray.forEach((fn, i) => {
    const args = argsArray[i] as never;
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = multiply(ctm, args as unknown as Matrix);
    else if (IMAGES.has(fn)) {
      // Ignore tiny ones (rules, spacer pixels).
      if (Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]) >= 400) images++;
    } else if (fn === OPS.constructPath) {
      const [paint, [data]] = args as [number, [ArrayLike<number> | null]];
      if (!STROKES.has(paint) || !data) return;
      let start = [0, 0];
      let current = [0, 0];
      for (let p = 0; p < data.length; ) {
        const op = data[p++];
        if (op === 0) {
          current = start = [data[p++], data[p++]];
        } else if (op === 1) {
          const next = [data[p++], data[p++]];
          addRule(current[0], current[1], next[0], next[1]);
          current = next;
        } else if (op === 2) {
          p += 4;
          current = [data[p++], data[p++]];
        } else if (op === 3) {
          addRule(current[0], current[1], start[0], start[1]);
          current = start;
        } else {
          p += 2;
          current = [data[p++], data[p++]];
        }
      }
    }
  });
  // A page border alone gives two of each.
  return { images, grid: horizontal.size >= 3 && vertical.size >= 3 };
}

async function inspectPages(buffer: Buffer) {
  const task = getDocument({ data: new Uint8Array(buffer), verbosity: 0 });
  try {
    const document = await task.promise;
    const pages: { segments: Segment[]; images: number; grid: boolean }[] = [];
    for (let n = 1; n <= Math.min(document.numPages, MAX_INSPECTED_PAGES); n++) {
      const page = await document.getPage(n);
      const content = await page.getTextContent();
      const segments = content.items.flatMap((item) =>
        "str" in item && item.str.trim()
          ? [{ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width }]
          : [],
      );
      const operators = await page.getOperatorList();
      pages.push({ segments, ...readOperators(operators.fnArray, operators.argsArray) });
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

export async function analyzePdf(buffer: Buffer): Promise<LayoutReport> {
  const pageTexts = await extractPdfPages(buffer);
  const extractedText = joinPdfPages(pageTexts);
  const pages = await inspectPages(buffer);

  // Map each page's lines to their index in extractedText (joined, then trimmed).
  const joined = pageTexts.join("\n\n");
  const trimmed = joined.slice(0, joined.length - joined.trimStart().length).split("\n").length - 1;
  const lineCount = extractedText.split("\n").length;
  let offset = -trimmed;
  const lines: TextLine[] = [];
  const pageRanges = pageTexts.map((text, i) => {
    const own = text.split("\n");
    own.forEach((line, j) => {
      const index = offset + j;
      if (index >= 0 && index < lineCount) lines.push({ text: line, location: { page: i + 1, line: index } });
    });
    const start = offset;
    offset += own.length + 1; // the blank line between pages
    return { start, own };
  });

  // Lines to point at, kept apart so a "fail" only marks the mixed ones.
  const failAt: LayoutLocation[] = [];
  const warnAt: LayoutLocation[] = [];
  let status = "pass" as "pass" | "warn" | "fail";
  let sideBySide = false;
  pages.forEach((page, i) => {
    const cutOff = cutOffHeadings(pageRanges[i].own, page.segments);
    for (const columns of findColumns(page.segments)) {
      sideBySide = true;
      const verdict = judgeColumns(pageRanges[i].own, columns);
      if (verdict.status === "pass") continue;
      if (verdict.status === "fail") status = "fail";
      else if (status === "pass") status = "warn";
      (verdict.status === "fail" ? failAt : warnAt).push(
        ...(verdict.status === "fail" && cutOff.length ? cutOff : verdict.lines).map((line) => ({ page: i + 1, line: Math.max(0, pageRanges[i].start + line) })),
      );
    }
  });

  const imageCount = pages.reduce((sum, page) => sum + page.images, 0);
  const gridPage = pages.findIndex((page) => page.grid) + 1;
  const pageCount = pageTexts.length;
  const chars = extractedText.replace(/\s+/g, "").length;

  const findings: LayoutFinding[] = [
    status === "fail"
      ? finding("multi_column", "fail", "Columns are mixed or read out of order in the extracted text.", failAt)
      : status === "warn"
        ? finding("multi_column", "warn", "Multiple columns; check that they read in order.", warnAt)
        : finding("multi_column", "pass", sideBySide ? "Side-by-side rows, read in order." : "Single column."),
    // Borderless tables can't be seen, so without a grid there is nothing to say.
    ...(gridPage
      ? [{ ...finding("tables", "warn", `Ruled grid on page ${gridPage}.`), page: gridPage }]
      : []),
    imageCount
      ? finding("images_graphics", "warn", `${imageCount} image(s).`)
      : finding("images_graphics", "pass", "No images."),
    ...checkGlyphs(lines),
    ...checkHeadings(lines, pages.flatMap((page) => page.segments.map((s) => s.text))),
    checkDates(lines),
    finding("page_count", "pass", `${pageCount} page(s).`),
    chars < MIN_CHARS_PER_PAGE * pageCount
      ? finding("text_density", "fail", `${chars} characters across ${pageCount} page(s).`)
      : finding("text_density", "pass", `${chars} characters across ${pageCount} page(s).`),
  ];

  return { extractedText, pageCount, findings };
}
