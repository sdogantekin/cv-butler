import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LayoutFindings, LayoutVerdict } from "@/components/analyze/layout-findings";
import { SoftwareView } from "@/components/analyze/software-view";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { LOCALES } from "@/lib/i18n/locales";
import { LAYOUT_CHECK_IDS, type LayoutFinding, type LayoutReport } from "./schema";
import { buildLayoutView } from "./view";

const report = (findings: Omit<LayoutFinding, "evidence">[]): LayoutReport => ({
  extractedText: "<script>alert(1)</script>\nsecond line",
  pageCount: 1,
  findings: findings.map((f) => ({ ...f, evidence: "RAW EVIDENCE" })),
});
const copy = getDictionary("en").dashboard.atsReview.layout;
const resume = {
  fullName: "Jane Example", email: null, phone: null, summary: null,
  experience: [], education: [], skills: [], languages: [], certifications: [], otherSections: [], location: null,
};
const panel = (text: string | null, view: ReturnType<typeof buildLayoutView> | null) =>
  renderToStaticMarkup(
    createElement(SoftwareView, {
      text, view, copy, parsedResume: resume, tab: "text", selected: null, expanded: false,
      onTabChange: () => {}, onExpandedChange: () => {}, onSelect: () => {}, onBack: () => {},
    }),
  );

describe("buildLayoutView", () => {
  const view = buildLayoutView(
    report([
      { id: "images_graphics", status: "warn" },
      { id: "letter_spaced_headings", status: "warn", locations: [{ line: 1 }, { line: 1 }] },
      { id: "multi_column", status: "fail", locations: [{ line: 0 }] },
      { id: "date_formats", status: "unknown" },
      { id: "icon_glyphs", status: "pass" },
      { id: "page_count", status: "pass" },
    ]),
  );

  it("lists failures first, then the costlier warnings", () => {
    expect(view.problems.map((p) => p.id)).toEqual(["multi_column", "letter_spaced_headings", "images_graphics"]);
    expect(view.problems[1].lines).toEqual([1]);
  });

  it("marks no lines for a column warning", () => {
    const warned = buildLayoutView(report([{ id: "multi_column", status: "warn", locations: [{ line: 0 }] }]));
    expect(warned.problems[0].lines).toEqual([]);
  });

  it("never counts unknown or the page count as passed", () => {
    expect(view.clean).toEqual(["icon_glyphs"]);
    expect(view.unchecked).toEqual(["date_formats"]);
  });
});

describe("the result screen", () => {
  it("renders extracted text as text, without the analyzer's evidence", () => {
    const view = buildLayoutView(report([{ id: "multi_column", status: "fail", locations: [{ line: 0 }] }]));
    const html =
      panel(report([]).extractedText, view) +
      renderToStaticMarkup(createElement(LayoutFindings, { view, copy, selected: null, onSelect: () => {}, onReadText: null }));
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("RAW EVIDENCE");
  });

  it("says not checked, never passed, without a report", () => {
    const html =
      panel(null, null) +
      renderToStaticMarkup(createElement(LayoutVerdict, { view: null, copy })) +
      renderToStaticMarkup(createElement(LayoutFindings, { view: null, copy, selected: null, onSelect: () => {}, onReadText: null }));
    expect(html).toContain(copy.notChecked);
    expect(html).not.toContain(copy.cleanVerdict.title);
  });

  it.each(LOCALES)("has wording for every check in %s, with no jargon or em dashes", (locale) => {
    const text = getDictionary(locale).dashboard.atsReview.layout;
    for (const id of LAYOUT_CHECK_IDS.filter((id) => id !== "page_count")) {
      expect(text.problems).toHaveProperty(id);
      expect(text.checkNames).toHaveProperty(id);
    }
    expect(JSON.stringify(text)).not.toMatch(/parser|ayrıştırıcı|—/i);
  });
});
