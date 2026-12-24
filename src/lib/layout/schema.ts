import { z } from "zod";

export const LAYOUT_CHECK_IDS = [
  "multi_column",
  "tables",
  "text_boxes",
  "images_graphics",
  "contact_header_footer",
  "icon_glyphs",
  "garbled_characters",
  "section_headings",
  "letter_spaced_headings",
  "date_formats",
  "page_count",
  "text_density",
] as const;

export type LayoutCheckId = (typeof LAYOUT_CHECK_IDS)[number];

export const LayoutLocationSchema = z.object({
  page: z.number().int().positive().optional(),
  // Zero-based index into extractedText.split("\n").
  line: z.number().int().nonnegative(),
});

export const LayoutFindingSchema = z.object({
  id: z.enum(LAYOUT_CHECK_IDS),
  // "unknown" means this particular file couldn't be decided. A check that a
  // format can never support produces no finding at all.
  status: z.enum(["pass", "warn", "fail", "unknown"]),
  // Never contains resume text: counts, page numbers and format names only.
  evidence: z.string(),
  page: z.number().int().positive().optional(),
  // section_headings only: which standard headings were not found.
  missing: z.array(z.enum(["experience", "education", "skills"])).optional(),
  locations: z.array(LayoutLocationSchema).optional(),
});

export const LayoutReportSchema = z.object({
  extractedText: z.string(),
  pageCount: z.number().int().positive().nullable(),
  findings: z.array(LayoutFindingSchema),
});

export type LayoutLocation = z.infer<typeof LayoutLocationSchema>;
export type LayoutFinding = z.infer<typeof LayoutFindingSchema>;
export type LayoutReport = z.infer<typeof LayoutReportSchema>;
