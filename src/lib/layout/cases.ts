// Every fixture with the findings it must produce. Anything not listed must
// pass or be "unknown".
import {
  BODY, column, docx, DOCX_MIME, MAIN, p, pdf, PDF_MIME, SIDEBAR, textBox,
  type Page, type Row,
} from "./fixtures";
import type { LayoutCheckId } from "./schema";

export type Case = {
  name: string;
  mime: string;
  build: () => Buffer | Promise<Buffer>;
  expected: Partial<Record<LayoutCheckId, "warn" | "fail">>;
};

const onePage = (rows: Row[], raw?: string): Page[] => [{ rows, raw }];
const body = (lines: string[] = BODY) => onePage(column(50, lines));
const replaced = (from: string, to: string) => BODY.map((line) => (line === from ? to : line));
const pdfCase = (name: string, pages: Page[], expected: Case["expected"] = {}): Case => ({
  name: `PDF ${name}`,
  mime: PDF_MIME,
  build: () => pdf(pages),
  expected,
});
const docxCase = (name: string, options: Parameters<typeof docx>[0], expected: Case["expected"] = {}): Case => ({
  name: `DOCX ${name}`,
  mime: DOCX_MIME,
  build: () => docx(options),
  expected,
});

// Columns written one after the other (reads in order) or row by row (mixed).
const main = (x: number, top = 700) => column(x, MAIN, top);
const side = (x: number, top = 694) => column(x, SIDEBAR, top, 23);
const zigzag = (a: Row[], b: Row[]) =>
  Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]])
    .flat()
    .filter(Boolean);
const aligned = (left: string[], right: string[]) => [
  ...zigzag(column(50, left), column(450, right)),
  ...column(50, BODY, 500),
];

const HEADER: Row[] = [
  [50, 760, "Jane Example, product manager for billing and onboarding tools in small teams"],
  [50, 740, "jane@example.test  +49 30 1234567  Berlin, Germany  example.test/jane-portfolio"],
];
const ROLES = [
  "Product Manager, Example Company",
  "Engineer, Sample Industries",
  "Analyst, Placeholder Works",
  "Intern, Demo Laboratory",
];
const grid = [600, 640, 680].map((y) => `50 ${y} m 450 ${y} l S`).join("\n") +
  [50, 250, 450].map((x) => `\n${x} 600 m ${x} 680 l S`).join("");
const image = "q 80 0 0 80 450 650 cm /Im1 Do Q";
const spaced = (heading: string) => [...heading].join(" ");

// Full-width standard sections below the layout under test.
const TAIL = column(
  40,
  ["Experience", "Education", "Skills"].flatMap((heading) => [
    heading,
    "A full-width sentence that runs across the whole page below the columns.",
  ]),
  150,
  16,
);

// Tabular CV: a date beside each job, at x=40 and x=170.
const DATES = ["03/2021 - heute", "06/2017 - 02/2021", "01/2014 - 05/2017", "08/2011 - 12/2013"];
const JOB = (n: number): string[] => [
  `Projektleiter bei Beispiel ${"ABCD"[n]} GmbH`,
  "Leitung eines Teams von zwölf Personen",
  "Einführung einer neuen Planungssoftware",
  "Abstimmung mit Kunden und Lieferanten",
];
const jobs = DATES.map((date, n) => {
  const top = 680 - n * 100;
  return { date: [40, top - 18, date] as Row, content: column(170, JOB(n), top) };
});
// The date sits beside the second line, not the job title.
const tableByRow = jobs.flatMap(({ date, content }) => [date, ...content]);
const tableByColumn = [...jobs.map((j) => j.date), ...jobs.flatMap((j) => j.content)];

// Company, title and dates on the left of each description.
const titleLeft = [0, 1, 2].flatMap((n) => {
  const top = 700 - n * 70;
  return [
    ...zigzag(
      column(50, [`Example Company ${"ABC"[n]}`, "Product Manager", "Jan 2021 - Mar 2023"], top, 15),
      column(230, MAIN.slice(1, 4), top, 15),
    ),
  ];
});

// Wrapped sentences on the right, with a label level with each continuation.
const splitSentences = [0, 1, 2].flatMap((n) => {
  const top = 700 - n * 60;
  return zigzag(
    column(50, ["Telephone:", "Birth date:"], top),
    column(150, ["Led a team that rebuilt the billing platform and moved every customer to the", "new system without a single day of downtime for anyone."], top),
  );
});
const labels = ["Name:", "Address:", "Telephone:", "Email:", "Birth date:", "Nationality:", "Status:"];
const values = ["Jane Example", "1 Sample Street", "+49 30 1234567", "jane@example.test", "1 February 1988", "British", "Available now"];

const grid2 = (left: string[], right: string[], x = 300) => zigzag(column(50, left, 300), column(x, right, 300));
const SKILLS_A = ["Discovery", "Roadmaps", "Analytics", "Research", "Pricing", "Writing"];
const SKILLS_B = ["TypeScript", "Python", "Leadership", "Forecasting", "Budgeting", "Planning"];

// A sidebar with the same line spacing as the main text, written row by row.
const LONG_MAIN = [...MAIN, "Volunteer at a local repair cafe", "Organised monthly community evenings"];
const PLAIN_SIDE = [
  "Python", "TypeScript", "Roadmaps", "Research", "Discovery", "Pricing",
  "Analytics", "Writing", "Planning", "Hiring", "Coaching", "Berlin",
];
// A normal experience column: it has date lines of its own.
const DATED_MAIN = [2021, 2018, 2015].flatMap((year, n) => [
  `Product Manager at Example ${"ABC"[n]}`,
  `Jan ${year} - Dec ${year + 2}`,
  "Led a team of five people on billing and onboarding",
  "Cut onboarding time by thirty percent for new users",
]);
const datedRows = (side: string[]) => onePage([...zigzag(column(40, side), column(170, DATED_MAIN)), ...TAIL]);
const sharedRows = (side: string[]) => onePage([...zigzag(column(40, side), column(170, LONG_MAIN)), ...TAIL]);

const GERMAN = [
  "Jürgen Müßig", "juergen@example.test", "Berufserfahrung",
  "Produktmanager bei der Beispiel GmbH für Zahlungen und Abrechnung",
  "03.2020 - 05.2023", "Verantwortlich für ein Team von fünf Personen und die Einführung",
  "Ausbildung", "Studium der Informatik an der Beispiel Universität in Köln",
  "Kenntnisse", "Python, TypeScript, Gesprächsführung, Priorisierung, Nutzerforschung",
];
const TURKISH = [
  "Gülşen Çağrı Işık", "gulsen@example.test", "DENEYİM",
  "Örnek Şirketinde ürün yöneticisi olarak ödeme sistemlerinden sorumlu",
  "Mart 2020 - Mayıs 2023", "Beş kişilik bir ekibi yönetti ve dönüşüm oranını artırdı",
  "EĞİTİM", "Örnek Üniversitesi Bilgisayar Mühendisliği lisans programı",
  "BECERİLER", "Python, TypeScript, ürün keşfi, kullanıcı araştırması",
];

export const CASES: Case[] = [
  // Clean negatives.
  pdfCase("single column", body()),
  pdfCase("right-aligned dates", onePage(aligned(ROLES, ["Jan 2021 - Mar 2023", "Feb 2018 - Dec 2020", "May 2016 - Jan 2018", "Jun 2015 - Sep 2015"]))),
  pdfCase("right-aligned locations", onePage(aligned(ROLES, ["Berlin, Germany", "Istanbul, Turkey", "Remote", "London, UK"]))),
  pdfCase("left date gutter", onePage([
    ...zigzag(
      column(50, ["Jan 2021", "Feb 2018", "May 2016", "Jun 2015"]),
      column(160, ROLES),
    ),
    ...column(50, BODY, 500),
  ])),
  pdfCase("two pages", [{ rows: column(50, BODY) }, { rows: column(50, MAIN) }]),
  pdfCase("German", body(GERMAN)),
  pdfCase("Turkish with uppercase headings", body(TURKISH)),
  pdfCase("bulleted list", onePage([
    ...column(50, BODY),
    ...column(50, ["•", "•", "•", "•", "•"], 380),
    ...column(68, MAIN.slice(1, 6), 380),
  ])),
  pdfCase("Top Skills heading", body(replaced("Skills", "Top Skills"))),
  pdfCase("Core Capabilities heading", body(replaced("Skills", "Core Capabilities"))),
  pdfCase("May and March", body(replaced("Jan 2021 - Mar 2023", "May 2020 - March 2023"))),
  pdfCase("Mar and March", body(replaced("Jan 2021 - Mar 2023", "Mar 2020 - March 2023"))),
  pdfCase("headings hung in the margin", onePage(
    ["Summary", "Experience", "Education", "Skills", "Languages"].flatMap((heading, i) => [
      [50, 700 - i * 60, heading] as Row,
      ...column(170, MAIN.slice(1, 4), 700 - i * 60),
    ]),
  )),
  pdfCase("left date gutter, wrapped ranges", onePage([
    ...zigzag(
      column(50, ["Jan 2021 -", "Mar 2023", "Feb 2018 -", "Dec 2020", "May 2016 -", "Jan 2018"]),
      column(170, MAIN.slice(0, 6)),
    ),
    ...column(50, BODY, 500),
  ])),
  docxCase("single column", {}),
  docxCase("German", { lines: GERMAN }),
  docxCase("Turkish with uppercase headings", { lines: TURKISH }),
  docxCase("invisible characters between words", {
    lines: replaced("Jane Example", "\u200BJane \u200B Example\u200B 42\u200B%"),
  }),
  docxCase("contact in header and body", { header: ["jane@example.test"] }),

  // Columns.
  pdfCase("narrow left sidebar", onePage([...side(40), ...main(170)]), { multi_column: "warn" }),
  pdfCase("narrow right sidebar", onePage([...main(50), ...side(450)]), { multi_column: "warn" }),
  pdfCase("left sidebar on shared baselines", onePage([...column(40, SIDEBAR), ...main(170)]), { multi_column: "warn" }),
  pdfCase("right sidebar on shared baselines", onePage([...main(50), ...column(450, SIDEBAR)]), { multi_column: "warn" }),
  pdfCase("header above two columns", onePage([...HEADER, ...side(40), ...main(170)]), { multi_column: "warn" }),
  pdfCase(
    "name and contact header split over two columns",
    onePage([
      ...column(40, ["Jane Example", "Product manager for small teams"], 760, 16),
      ...column(400, ["12 Sample Street", "Example City", "+49 30 1234567", "jane@example.test"], 766, 14),
      ...main(40, 660),
      ...side(400, 660),
    ]),
    { multi_column: "warn" },
  ),
  pdfCase("interleaved columns", onePage(zigzag(side(40, 700), main(170))), { multi_column: "fail" }),
  // All headings drawn first, then the text that belongs under them.
  pdfCase(
    "column headings drawn apart from their content",
    onePage([
      ...[700, 560, 420].map((y, i): Row => [40, y, ["Contact", "Skills", "Languages"][i]]),
      ...[682, 664, 646, 542, 524, 506, 402, 384].map((y, i): Row => [40, y, `Sidebar item ${"ABCDEFGH"[i]}`]),
      ...main(170),
    ]),
    { multi_column: "fail" },
  ),
  // Row layouts: each left cell belongs to the content beside it.
  pdfCase("table Lebenslauf", onePage([...tableByRow, ...TAIL])),
  pdfCase("title left, details right", onePage(titleLeft)),
  pdfCase("two-column skills grid", onePage([...column(50, BODY), ...grid2(SKILLS_A, SKILLS_B)])),
  pdfCase(
    "three-column skills grid below right-aligned dates",
    onePage([
      ...aligned(ROLES, ["Jan 2021 - Mar 2023", "Feb 2018 - Dec 2020", "May 2016 - Jan 2018", "Jun 2015 - Sep 2015"]),
      [50, 290, "Skills"],
      ...[0, 1, 2, 3].flatMap((i): Row[] => [
        [50, 270 - i * 15, SKILLS_A[i]],
        [220, 270 - i * 15, SKILLS_B[i]],
        [383, 270 - i * 15, MAIN[i + 1].slice(0, 16)],
      ]),
    ]),
  ),
  pdfCase("table Lebenslauf read column by column", onePage([...tableByColumn, ...TAIL]), { multi_column: "fail" }),
  pdfCase("labels splitting wrapped sentences", onePage([...splitSentences, ...TAIL]), { multi_column: "warn" }),
  pdfCase("labels read column by column", onePage([...column(50, labels), ...column(200, values), ...TAIL]), { multi_column: "warn" }),
  pdfCase(
    "sidebar without headings on shared baselines, row by row",
    sharedRows(PLAIN_SIDE),
    { multi_column: "warn" },
  ),
  pdfCase(
    "sidebar with an unrecognised heading, row by row",
    sharedRows(["My Toolbox", ...PLAIN_SIDE.slice(1)]),
    { multi_column: "warn" },
  ),
  pdfCase("sidebar without headings beside dated jobs, row by row", datedRows(PLAIN_SIDE), { multi_column: "warn" }),
  pdfCase(
    "sidebar with an unrecognised heading beside dated jobs, row by row",
    datedRows(["My Toolbox", ...PLAIN_SIDE.slice(1)]),
    { multi_column: "warn" },
  ),
  pdfCase(
    "Skills and Languages side by side, row by row",
    onePage([
      ...column(50, BODY),
      ...grid2(["Skills", ...SKILLS_A.slice(0, 4)], ["Languages", "English", "German", "Turkish", "French"]),
    ]),
    { multi_column: "warn" },
  ),
  pdfCase(
    "Experience beside Skills, row by row",
    onePage([
      ...column(50, BODY),
      ...grid2(["Experience", ...ROLES], ["Skills", ...SKILLS_B.slice(0, 4)]),
    ]),
    { multi_column: "fail" },
  ),
  docxCase("two-column section", { columns: 2 }, { multi_column: "warn" }),

  // Other layout problems.
  pdfCase("ruled table", onePage(column(50, BODY), grid), { tables: "warn" }),
  pdfCase("image", onePage(column(50, BODY), image), { images_graphics: "warn" }),
  pdfCase("icon glyphs", body(replaced("jane@example.test  +49 30 1234567", "☎ +49 30 1234567  \uE001 jane@example.test")), { icon_glyphs: "warn" }),
  pdfCase("unmapped characters", onePage(column(50, BODY), "BT /F2 10 Tf 50 300 Td <0041004200430044> Tj ET"), { garbled_characters: "fail" }),
  pdfCase("missing headings", body(replaced("Skills", "My Toolbox")), { section_headings: "warn" }),
  pdfCase("letter-spaced headings", body(replaced("Experience", spaced("EXPERIENCE"))), { letter_spaced_headings: "warn" }),
  pdfCase("mixed date formats", body(replaced("Feb 2018 - Dec 2020", "02/2018 - 12/2020")), { date_formats: "warn" }),
  pdfCase("three pages", [{ rows: column(50, BODY) }, { rows: column(50, BODY) }, { rows: column(50, BODY) }]),
  pdfCase("scanned page", onePage([], image), { images_graphics: "warn", text_density: "fail" }),
  docxCase("table", { extraXml: `<w:tbl><w:tr><w:tc>${p("Cell")}</w:tc></w:tr></w:tbl>` }, { tables: "warn" }),
  docxCase("text box (AlternateContent)", { extraXml: textBox("Side note") }, { text_boxes: "warn" }),
  docxCase("image", { extraXml: "<w:p><w:r><w:drawing><pic:pic/></w:drawing></w:r></w:p>" }, { images_graphics: "warn" }),
  docxCase(
    "contact only in header",
    { lines: BODY.filter((l) => !l.includes("@")), header: ["jane@example.test +49 30 1234567"] },
    { contact_header_footer: "fail" },
  ),
  docxCase("icon glyph", { lines: replaced("Jane Example", "Jane Example \uE001") }, { icon_glyphs: "warn" }),
  docxCase("replacement characters", { lines: replaced("Jane Example", "Jane \uFFFD\uFFFD\uFFFD") }, { garbled_characters: "fail" }),
  docxCase(
    "one word split by invisible characters",
    { lines: replaced("Jane Example", "Jane Exa\u200B\u200B\u200Cmple") },
    { garbled_characters: "warn" },
  ),
  docxCase(
    "several words split by invisible characters",
    { lines: replaced("Jane Example", "Ja\u200Bne Exa\u200Cmple Lea\u2060der") },
    { garbled_characters: "fail" },
  ),
  // The PDF parser drops it, so the word reaches the LLM intact.
  pdfCase("invisible character the parser removes", body(replaced("Jane Example", "Jane Exam\u200Bple"))),
  docxCase("missing headings", { lines: replaced("Education", "My Journey") }, { section_headings: "warn" }),
  docxCase("letter-spaced headings", { lines: replaced("Experience", spaced("EXPERIENCE")) }, { letter_spaced_headings: "warn" }),
  docxCase("mixed date formats", { lines: replaced("Feb 2018 - Dec 2020", "02/2018 - 12/2020") }, { date_formats: "warn" }),
  docxCase("nearly empty", { lines: ["Jane Example"] }, { text_density: "fail" }),
];

// Character spacing applied by the PDF, not typed as spaces.
export const trackedHeadingPdf = () =>
  pdf(onePage(column(50, BODY.filter((l) => l !== "Experience")), `BT /F1 10 Tf 6 Tc 50 300 Td (EXPERIENCE) Tj ET`));
