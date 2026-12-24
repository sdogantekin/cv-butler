import { DOMParser } from "@xmldom/xmldom";
import { extractTextFromDocx } from "@/lib/parsers/docx";
import { readCappedDocx } from "@/lib/parsers/docx-zip";
import { ResumeReadError } from "@/lib/parsers/resume-file";
import type { LayoutFinding, LayoutReport } from "./schema";
import { checkDates, checkGlyphs, checkHeadings, finding, type TextLine } from "./text-checks";

const MIN_TOTAL_CHARS = 200;
const INSPECTED_PARTS = /^(word\/(document|header\d*|footer\d*)|docProps\/app)\.xml$/;

type XmlElement = {
  nodeName: string;
  nodeType: number;
  childNodes: ArrayLike<XmlElement>;
  textContent: string | null;
  getAttribute(name: string): string | null;
};

// Depth-first walk that reads only one branch of mc:AlternateContent, which
// stores the same object twice.
function walk(node: XmlElement, visit: (element: XmlElement) => void) {
  const children = Array.from(node.childNodes).filter((child) => child.nodeType === 1);
  const hasChoice = children.some((child) => child.nodeName === "mc:Choice");
  for (const child of children) {
    if (hasChoice && child.nodeName === "mc:Fallback") continue;
    visit(child);
    walk(child, visit);
  }
}

function elements(xml: string): XmlElement[] {
  const document = new DOMParser({ errorHandler: () => {} }).parseFromString(xml, "text/xml");
  const found: XmlElement[] = [];
  walk(document as unknown as XmlElement, (element) => found.push(element));
  return found;
}

const paragraphText = (xml: XmlElement[]) =>
  xml
    .filter((e) => e.nodeName === "w:t" || e.nodeName === "w:p")
    .map((e) => (e.nodeName === "w:p" ? "\n" : (e.textContent ?? "")))
    .join("");

const EMAIL = /[\p{L}\d._%+-]+@[\p{L}\d.-]+\.\p{L}{2,}/u;
const PHONE = /(?:(?:\+|\b00|\(0|\b0)\d?[\d ()./-]{7,}\d)|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/;

export async function analyzeDocx(buffer: Buffer): Promise<LayoutReport> {
  // The size check runs first: mammoth would otherwise inflate the file unchecked.
  const parts = await readCappedDocx(buffer, INSPECTED_PARTS);
  const documentXml = parts.get("word/document.xml");
  if (!documentXml) throw new ResumeReadError("resume_parsing_failed");
  const extractedText = await extractTextFromDocx(buffer);

  const body = elements(documentXml);
  const margins = [...parts]
    .filter(([name]) => /(header|footer)\d*\.xml$/.test(name))
    .flatMap(([, xml]) => elements(xml));

  const count = (all: XmlElement[], ...names: string[]) =>
    all.filter((e) => names.includes(e.nodeName)).length;

  const columns = Math.max(
    1,
    ...body.filter((e) => e.nodeName === "w:cols").map((e) => Number(e.getAttribute("w:num")) || 1),
  );
  const tables = count(body, "w:tbl");
  const textBoxes = count(body, "w:txbxContent");
  const everything = [...body, ...margins];
  const images = count(everything, "pic:pic", "v:imagedata", "c:chart", "dgm:relIds");
  const symbols = count(everything, "w:sym");

  const bodyText = paragraphText(body);
  const marginText = paragraphText(margins);
  const kinds = [
    ["email", EMAIL],
    ["phone", PHONE],
  ] as const;
  const onlyInMargin = kinds.filter(([, p]) => p.test(marginText) && !p.test(bodyText)).map(([k]) => k);
  const inBody = kinds.some(([, p]) => p.test(bodyText));

  const lines: TextLine[] = extractedText.split("\n").map((text, line) => ({ text, location: { line } }));
  const [icons, garbled] = checkGlyphs(lines);

  const savedPages = Number(parts.get("docProps/app.xml")?.match(/<Pages>(\d+)<\/Pages>/)?.[1]) || null;
  const chars = extractedText.replace(/\s+/g, "").length;

  const findings: LayoutFinding[] = [
    columns > 1
      ? finding("multi_column", "warn", `${columns} columns, read in document order.`)
      : finding("multi_column", "pass", "Single column."),
    tables ? finding("tables", "warn", `${tables} table(s).`) : finding("tables", "pass", "No tables."),
    textBoxes
      ? finding("text_boxes", "warn", `${textBoxes} text box(es).`)
      : finding("text_boxes", "pass", "No text boxes."),
    images
      ? finding("images_graphics", "warn", `${images} image(s) or chart(s).`)
      : finding("images_graphics", "pass", "No images."),
    onlyInMargin.length
      ? finding("contact_header_footer", "fail", `Only in header or footer: ${onlyInMargin.join(", ")}.`)
      : inBody
        ? finding("contact_header_footer", "pass", "Contact details are in the body.")
        : finding("contact_header_footer", "unknown", "No email or phone number found."),
    symbols && icons.status === "pass"
      ? finding("icon_glyphs", "warn", `${symbols} symbol character(s).`)
      : icons,
    garbled,
    ...checkHeadings(lines),
    checkDates(lines),
    savedPages
      ? finding("page_count", "pass", `${savedPages} page(s), as last saved by the editor.`)
      : finding("page_count", "unknown", "The file doesn't record a page count."),
    chars < MIN_TOTAL_CHARS
      ? finding("text_density", "fail", `${chars} characters in total.`)
      : finding("text_density", "pass", `${chars} characters in total.`),
  ];

  return { extractedText, pageCount: savedPages, findings };
}
