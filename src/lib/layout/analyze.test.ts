import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import pkg from "../../../package.json";
import { MAX_DOCX_UNZIPPED_BYTES, MAX_DOCX_XML_BYTES } from "@/lib/parsers/docx-zip";
import { analyzeResumeLayout } from "./analyze";
import { CASES, trackedHeadingPdf } from "./cases";
import { cutOffHeadings } from "./columns";
import { docx, DOCX_MIME, PDF_MIME } from "./fixtures";
import type { LayoutReport } from "./schema";

const problems = (report: LayoutReport) =>
  Object.fromEntries(
    report.findings.filter((f) => f.status === "warn" || f.status === "fail").map((f) => [f.id, f.status]),
  );
const run = async (name: string) => {
  const fixture = CASES.find((c) => c.name === name)!;
  return analyzeResumeLayout(await fixture.build(), fixture.mime);
};
const byId = (report: LayoutReport, id: string) => report.findings.find((f) => f.id === id);

describe("layout analyzer fixtures", () => {
  it.each(CASES)("$name", async ({ build, mime, expected }) => {
    const report = await analyzeResumeLayout(await build(), mime);
    expect(problems(report)).toEqual(JSON.parse(JSON.stringify(expected)));
  });
});

describe("cutOffHeadings", () => {
  const at = (text: string, y: number) => ({ text, x: 40, y, width: 80 });

  it("picks stacked headings, but not one that sits above its own text", () => {
    const segments = [
      at("C O N T A C T", 120), at("S K I L L S", 600), at("L A N G U A G E S", 450), at("555 0100", 578),
      at("W O R K E X P E R I E N C E", 300), at("E D U C A T I O N", 80), at("P R O F I L E", 660), at("Product leader", 634),
    ];
    const lines = segments.map((s) => s.text);
    expect(cutOffHeadings(lines, segments)).toEqual([0, 1, 2, 4, 5]);
  });

  it("ignores a heading or two in their usual place", () => {
    const segments = [at("Experience", 600), at("Analyst, Acme", 580), at("Skills", 300), at("SQL", 280)];
    expect(cutOffHeadings(segments.map((s) => s.text), segments)).toEqual([]);
  });
});

describe("layout report details", () => {
  it("omits checks a PDF can never support", async () => {
    const report = await run("PDF single column");
    expect(byId(report, "text_boxes")).toBeUndefined();
    expect(byId(report, "contact_header_footer")).toBeUndefined();
    // No ruled grid: borderless tables can't be seen, so no row at all.
    expect(byId(report, "tables")).toBeUndefined();
  });

  it("points at the affected lines without quoting them", async () => {
    const report = await run("PDF mixed date formats");
    const dates = byId(report, "date_formats")!;
    const lines = report.extractedText.split("\n");
    expect(dates.locations!.map((l) => lines[l.line])).toContain("02/2018 - 12/2020");
    expect(dates.page).toBe(1);
    expect(dates.evidence).not.toContain("2018");
  });

  it("locates lines on later pages", async () => {
    const report = await analyzeResumeLayout(
      await CASES.find((c) => c.name === "PDF narrow left sidebar")!.build(),
      PDF_MIME,
    );
    const location = byId(report, "multi_column")!.locations![0];
    expect(report.extractedText.split("\n")[location.line]).toBeDefined();
  });

  it("reports the page count without judging it", async () => {
    const report = await run("PDF three pages");
    expect(report.pageCount).toBe(3);
    expect(byId(report, "page_count")!.status).toBe("pass");
  });

  it("counts a text box stored twice once", async () => {
    const report = await run("DOCX text box (AlternateContent)");
    expect(byId(report, "text_boxes")!.evidence).toBe("1 text box(es).");
    expect(byId(report, "images_graphics")!.status).toBe("pass");
  });

  it("still finds a heading drawn with character spacing", async () => {
    const report = await analyzeResumeLayout(trackedHeadingPdf(), PDF_MIME);
    expect(byId(report, "section_headings")!.status).toBe("pass");
  });

  it("returns a report for a scanned PDF", async () => {
    const report = await run("PDF scanned page");
    expect(report.extractedText).toBe("");
  });

  it("rejects corrupt files", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const mime of [PDF_MIME, DOCX_MIME]) {
      await expect(analyzeResumeLayout(Buffer.from("junk"), mime)).rejects.toMatchObject({
        code: "resume_parsing_failed",
      });
    }
    vi.restoreAllMocks();
  });

  it.each([
    ["total", MAX_DOCX_UNZIPPED_BYTES + 1],
    ["xml", 0],
  ])("rejects a DOCX over the decompressed %s cap", async (kind, padding) => {
    const bomb =
      kind === "total"
        ? await docx({ padding })
        : await docx({ extraXml: " ".repeat(MAX_DOCX_XML_BYTES) });
    expect(bomb.length).toBeLessThan(1024 * 1024); // small upload, large contents
    await expect(analyzeResumeLayout(bomb, DOCX_MIME)).rejects.toMatchObject({
      code: "resume_parsing_failed",
    });
  });

  it("never logs resume text", async () => {
    const spies = (["log", "warn", "error", "info"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    await run("PDF single column");
    await run("DOCX single column");
    const logged = spies.flatMap((s) => s.mock.calls.flat()).join(" ");
    vi.restoreAllMocks();
    expect(logged).not.toContain("Jane");
  });
});

describe("pdfjs-dist version", () => {
  it("is pinned to exactly the version pdf-parse uses", () => {
    const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
    const wanted = read("node_modules/pdf-parse/package.json").dependencies["pdfjs-dist"];
    expect(pkg.dependencies["pdfjs-dist"]).toBe(wanted);
    expect(read("node_modules/pdfjs-dist/package.json").version).toBe(wanted);
  });
});
