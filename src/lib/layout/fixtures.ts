// Synthetic resumes for the layout analyzer tests. All people and companies are
// invented.
import JSZip from "jszip";

export const PDF_MIME = "application/pdf";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// --- PDF ----------------------------------------------------------------------

// Characters outside WinAnsi, mapped to free codes by glyph name.
const EXTRA_GLYPHS: [string, string][] = [
  ["ğ", "gbreve"], ["Ğ", "Gbreve"], ["ş", "scedilla"], ["Ş", "Scedilla"], ["ı", "dotlessi"],
  ["İ", "Idotaccent"], ["\uE001", "uniE001"], ["☎", "uni260E"], ["•", "bullet"], ["\u200B", "uni200B"],
];

export type Row = [x: number, y: number, text: string];
export type Page = { rows: Row[]; raw?: string };

const hex = (text: string) =>
  [...text]
    .map((char) => {
      const extra = EXTRA_GLYPHS.findIndex(([c]) => c === char);
      const code = extra >= 0 ? extra + 1 : char.charCodeAt(0);
      return code.toString(16).padStart(2, "0");
    })
    .join("");

const textOps = (rows: Row[]) =>
  rows.map(([x, y, text]) => `BT /F1 10 Tf ${x} ${y} Td <${hex(text)}> Tj ET`).join("\n");

export function pdf(pages: Page[]): Buffer {
  const stream = (body: string) => `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  const font = [
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding << /Type /Encoding",
    `/BaseEncoding /WinAnsiEncoding /Differences [1 ${EXTRA_GLYPHS.map(([, n]) => `/${n}`).join(" ")}] >> >>`,
  ].join(" ");
  // Objects 1-7 are shared; each page then adds a page object and its content.
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${8 + i * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    font,
    // A font with no Unicode mapping.
    "<< /Type /Font /Subtype /Type0 /BaseFont /Mystery /Encoding /Identity-H /DescendantFonts [5 0 R] >>",
    "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Mystery /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>",
    "<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\nA\nendstream",
    "<< >>",
    ...pages.flatMap((page, i) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${9 + i * 2} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Im1 6 0 R >> >> >>`,
      stream(`${textOps(page.rows)}\n${page.raw ?? ""}`),
    ]),
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

// Places lines top to bottom at one x position.
export const column = (x: number, lines: string[], top = 700, step = 18): Row[] =>
  lines.map((text, i) => [x, top - i * step, text]);

export const BODY = [
  "Jane Example",
  "jane@example.test  +49 30 1234567",
  "Summary",
  "Product manager who builds tools for small teams and ships them.",
  "Experience",
  "Product Manager, Example Company",
  "Jan 2021 - Mar 2023",
  "Led a team of five and cut onboarding time by 30 percent.",
  "Engineer, Sample Industries",
  "Feb 2018 - Dec 2020",
  "Built the internal reporting service used by forty people.",
  "Education",
  "BSc Computer Engineering, Example University",
  "Skills",
  "Python, TypeScript, SQL, Roadmapping, User research",
];

export const MAIN = [
  "Experience",
  "Product Manager at Example Company",
  "Led a team of five people on billing",
  "Cut onboarding time by thirty percent",
  "Engineer at Sample Industries",
  "Built the reporting service for staff",
  "Education",
  "BSc Computer Engineering, Example University",
  "Wrote a thesis about search ranking",
  "Mentored two junior developers",
];

export const SIDEBAR = ["Skills", "Python", "TypeScript", "Roadmaps", "Research", "Contact", "Berlin"];

// --- DOCX ---------------------------------------------------------------------

const NAMESPACES = [
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"',
  'xmlns:v="urn:schemas-microsoft-com:vml"',
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"',
].join(" ");

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export const p = (text: string) => `<w:p><w:r><w:t xml:space="preserve">${escape(text)}</w:t></w:r></w:p>`;

export async function docx(options: {
  lines?: string[];
  extraXml?: string;
  header?: string[];
  columns?: number;
  pages?: number;
  padding?: number;
}): Promise<Buffer> {
  const { lines = BODY, extraXml = "", header, columns, pages, padding } = options;
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  const section = columns ? `<w:sectPr><w:cols w:num="${columns}"/></w:sectPr>` : "";
  zip.file(
    "word/document.xml",
    `<?xml version="1.0"?><w:document ${NAMESPACES}><w:body>${lines.map(p).join("")}${extraXml}${section}</w:body></w:document>`,
  );
  if (header) {
    zip.file("word/header1.xml", `<?xml version="1.0"?><w:hdr ${NAMESPACES}>${header.map(p).join("")}</w:hdr>`);
  }
  if (pages) zip.file("docProps/app.xml", `<Properties><Pages>${pages}</Pages></Properties>`);
  if (padding) zip.file("word/media/padding.bin", new Uint8Array(padding));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

// A text box as Word writes it: the same content twice.
export const textBox = (text: string) =>
  `<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><w:txbxContent>${p(text)}</w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict><v:textbox><w:txbxContent>${p(text)}</w:txbxContent></v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>`;
