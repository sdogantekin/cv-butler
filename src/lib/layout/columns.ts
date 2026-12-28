// Finds side-by-side columns from text positions on one PDF page.
import { DATE_LIKE, headingKey, isSectionHeading, LETTER_SPACED } from "./text-checks";

export type Segment = { text: string; x: number; y: number; width: number };

// "Berlin, Germany", "Remote", "İstanbul, TR"
const LOCATION = /^(?:\p{Lu}[\p{L} .'-]+,\s*\p{Lu}[\p{L} .'-]+|remote|hybrid|uzaktan)$/iu;
// A column: horizontal space that separates it from the one on its left.
const MIN_GUTTER = 12;
// Fewer lines than this on a side could be anything.
const MIN_ROWS = 4;
// Baselines this close are the same visual line.
const SAME_BASELINE = 3;
// A one-sided heading ends a region only if the other side is this clear of text.
const HEADING_CLEARANCE = 12;
// Share of the shorter side that must sit level with the other to be a row layout.
const ALIGNED_SHARE = 0.8;
// Up to this many lines a side is a small grid, not a page column.
const SHORT_GRID_ROWS = 8;
// Columns covering this much of the text height run through the page.
const PAGE_SHARE = 0.5;
// Dates beside this many lines are a date column, not a coincidence.
const MIN_DATE_CELLS = 3;
// Share of one side that must be dates, locations, headings or "Label:" cells.
const LABEL_SHARE = 0.7;
// Nearly every cell must end at one edge to count as a right-aligned column.
const RIGHT_ALIGNED_SHARE = 0.9;
// "Full-time", "Berlin": longer text is prose, not a value.
const SHORT_VALUE_CHARS = 25;
// A line reaching this far across its column has probably wrapped.
const WRAPPED_WIDTH_SHARE = 0.9;
// A gap this much larger than the usual line spacing starts a new block.
const BLOCK_GAP_FACTOR = 1.3;
// Two matching breaks can be chance; three blocks show a shared structure.
const MIN_BLOCKS = 3;
// A label further than this from its value in the text has lost it.
const MAX_LINK_LINES = 5;
// A heading's own text starts at most this far below it.
const CONTENT_GAP = 48;

// Whitespace that separates a page header from the columns under it.
const HEADER_GAP = 40;
const HEADER_ROWS = 6;

// Name on the left and contact details on the right is a header, not the start
// of two columns: reading it before either column is correct.
function headerFloor(left: Segment[], right: Segment[]): number {
  const ys = [...left, ...right].map((s) => s.y).sort((a, b) => b - a);
  const gap = ys.findIndex((y, i) => i > 0 && ys[i - 1] - y >= HEADER_GAP);
  if (gap < 0) return Infinity;
  const floor = ys[gap - 1];
  const rows = (side: Segment[]) => new Set(side.filter((s) => s.y >= floor).map((s) => Math.round(s.y))).size;
  return rows(left) <= HEADER_ROWS && rows(right) <= HEADER_ROWS ? floor : Infinity;
}

// A jump this far back up the page is not ordinary line-to-line drift.
const BACKWARD_JUMP = 50;
// Shorter runs are usually a page header or footer drawn out of order.
const MIN_RUN = 3;

// Lines of one column that are read before the text above them, as when a design
// tool draws all the headings first and leaves them detached from their content.
function detachedLines(entries: { line: number; y: number }[]): number[] {
  const ordered = [...entries].sort((a, b) => a.line - b.line);
  let start = 0;
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i].y - ordered[i - 1].y <= BACKWARD_JUMP) continue;
    if (i - start >= MIN_RUN && ordered.length - i >= MIN_RUN) {
      return ordered.slice(start, i).map((e) => e.line);
    }
    start = i;
  }
  return [];
}

type Row = { text: string; y: number; x: number; end: number };
export type Columns = { left: Segment[]; right: Segment[]; pageShare: number };
export type ColumnVerdict = { status: "pass" | "warn" | "fail"; lines: number[] };

// Fragments of one visual line, joined, from the top of the page down.
function toRows(side: Segment[]): Row[] {
  const rows: Segment[][] = [];
  for (const segment of [...side].sort((a, b) => b.y - a.y)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - segment.y) <= SAME_BASELINE) row.push(segment);
    else rows.push([segment]);
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    const last = row[row.length - 1];
    return { text: row.map((s) => s.text).join(""), y: row[0].y, x: row[0].x, end: last.x + last.width };
  });
}

const squash = (text: string) => text.replace(/\s+/g, "");
const level = (rows: Row[], y: number) => rows.find((row) => Math.abs(row.y - y) <= SAME_BASELINE);

// Splits a page at the lines that no column around this gutter can run through:
// full-width text, and a section heading with nothing beside it.
function regions(segments: Segment[], gutter: number): Segment[][] {
  const isLeft = (s: Segment) => s.x + s.width <= gutter - MIN_GUTTER;
  const found: Segment[][] = [[]];
  for (const row of toRows(segments)) {
    const own = segments.filter((s) => Math.abs(s.y - row.y) <= SAME_BASELINE);
    const crosses = own.some((s) => s.x < gutter - MIN_GUTTER && s.x + s.width > gutter);
    const leftOnly = own.every(isLeft);
    const heading =
      leftOnly &&
      headingKey(row.text) !== null &&
      !segments.some((s) => !isLeft(s) && Math.abs(s.y - row.y) <= HEADING_CLEARANCE);
    if (crosses || heading) found.push([]);
    if (!crosses) found[found.length - 1].push(...own.filter((s) => !found[found.length - 1].includes(s)));
  }
  return found.filter((region) => region.length >= MIN_ROWS * 2);
}

function columnsAt(region: Segment[], gutter: number): { left: Segment[]; right: Segment[] } | null {
  const right = region.filter((s) => s.x >= gutter - 2);
  const left = region.filter((s) => s.x + s.width <= gutter - MIN_GUTTER);
  if (left.length < MIN_ROWS || right.length < MIN_ROWS) return null;
  if (right.filter((s) => Math.abs(s.x - gutter) <= 3).length < MIN_ROWS) return null;

  // Only the height where both sides exist; anything above it is a header.
  const top = Math.min(Math.max(...left.map((s) => s.y)), Math.max(...right.map((s) => s.y)));
  const bottom = Math.max(Math.min(...left.map((s) => s.y)), Math.min(...right.map((s) => s.y)));
  const inBand = (s: Segment) => s.y <= top + SAME_BASELINE && s.y >= bottom - SAME_BASELINE;
  if (left.filter(inBand).length < MIN_ROWS || right.filter(inBand).length < MIN_ROWS) return null;

  // The longer column continues below the shared height; keep that tail.
  const belowHeader = (side: Segment[]) => side.filter((s) => s.y <= top + SAME_BASELINE);
  const columns = { left: belowHeader(left), right: belowHeader(right) };
  const floor = headerFloor(columns.left, columns.right);
  if (floor === Infinity) return columns;
  return {
    left: columns.left.filter((s) => s.y < floor),
    right: columns.right.filter((s) => s.y < floor),
  };
}

// Side-by-side text, one entry per vertical region of the page.
export function findColumns(all: Segment[]): Columns[] {
  // Bullets and list numbers would otherwise form a "column" of their own.
  const segments = all.filter((s) => /\p{L}{2}|\d{3}/u.test(s.text));
  if (segments.length < MIN_ROWS * 2) return [];
  const height = (list: Segment[]) => Math.max(...list.map((s) => s.y)) - Math.min(...list.map((s) => s.y));
  const pageHeight = height(segments);

  const found: Columns[] = [];
  const claimed = new Set<Segment>();
  for (const gutter of [...new Set(segments.map((s) => Math.round(s.x)))].sort((a, b) => a - b)) {
    for (const region of regions(segments, gutter)) {
      const columns = columnsAt(region, gutter);
      if (!columns) continue;
      const used = [...columns.left, ...columns.right];
      if (!used.length || used.some((s) => claimed.has(s))) continue;
      used.forEach((s) => claimed.add(s));
      found.push({ ...columns, pageShare: pageHeight ? height(used) / pageHeight : 1 });
    }
  }
  return found;
}

// A side with its own section: a recognised heading with text of its own below.
function hasOwnSection(rows: Row[]): boolean {
  return rows.some((row, i) => isSectionHeading(row.text) && rows[i + 1] && !isSectionHeading(rows[i + 1].text));
}

const isDate = (row: Row) => DATE_LIKE.test(row.text);
const isDateRange = (row: Row) => isDate(row) && /[-–—]|\b(?:to|bis|seit|since)\b/i.test(row.text);

// Cells that only make sense next to the content beside them.
function isLabelSide(side: Row[]): boolean {
  const share = (test: (row: Row) => boolean) => side.filter(test).length / side.length;
  if (side.filter(isDateRange).length >= MIN_DATE_CELLS) return true;
  if (share((r) => isDate(r) || LOCATION.test(r.text.trim())) >= LABEL_SHARE) return true;
  if (share((r) => isSectionHeading(r.text)) >= LABEL_SHARE) return true;
  if (share((r) => r.text.trim().endsWith(":")) >= LABEL_SHARE) return true;
  // Right-aligned short values ("Full-time", single-word cities).
  return share((r) => Math.abs(r.end - side[0].end) <= 2 && r.text.length <= SHORT_VALUE_CHARS) >= RIGHT_ALIGNED_SHARE;
}

// Where each block of lines starts, judged by larger-than-usual gaps.
function blockStarts(rows: Row[]): number[] {
  const gaps = rows.slice(1).map((row, i) => rows[i].y - row.y);
  const usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  return [rows[0].y, ...rows.slice(1).filter((_, i) => gaps[i] > usual * BLOCK_GAP_FACTOR).map((r) => r.y)];
}

function sharesBlocks(left: Row[], right: Row[]): boolean {
  const [a, b] = [blockStarts(left), blockStarts(right)];
  return a.length >= MIN_BLOCKS && a.length === b.length && a.every((y, i) => Math.abs(y - b[i]) <= SAME_BASELINE);
}

type Placed = Row & { side: "left" | "right"; line: number; unique: boolean };

// Finds each column row in the extracted lines.
function place(lines: string[], left: Row[], right: Row[]): Placed[] {
  const pending = [
    ...left.map((row) => ({ ...row, side: "left" as const, key: squash(row.text) })),
    ...right.map((row) => ({ ...row, side: "right" as const, key: squash(row.text) })),
  ];
  // Longest first, so a short row can't claim part of a longer one.
  pending.sort((a, b) => b.key.length - a.key.length);
  const uses = new Map<string, number>();
  for (const { key } of pending) uses.set(key, (uses.get(key) ?? 0) + 1);

  const squashed = lines.map(squash);
  return pending.flatMap(({ key, ...row }) => {
    // A whole line first, then part of one (two columns merged onto a line).
    const exact = squashed.indexOf(key);
    const line = exact >= 0 ? exact : squashed.findIndex((l) => key.length >= 4 && l.includes(key));
    if (line < 0) return [];
    squashed[line] = squashed[line].replace(key, "\u0001");
    // Repeated strings can't be tied to one position.
    return [{ ...row, line, unique: uses.get(key) === 1 }];
  });
}

// Date ranges with another job's date or content between them and their own.
function separatedDates(placed: Placed[]): number[] {
  const pairs = placed.filter(isDateRange).flatMap((date) => {
    const other = level(placed.filter((p) => p.side !== date.side), date.y) as Placed | undefined;
    return other ? [{ date, other }] : [];
  });
  return pairs.flatMap(({ date, other }) => {
    const [from, to] = [date.line, other.line].sort((a, b) => a - b);
    const between = pairs.some(
      (p) => p.date !== date && [p.date.line, p.other.line].some((line) => line > from && line < to),
    );
    return between ? [date.line] : [];
  });
}

// A wrapped sentence on the right that a left-hand cell is read into.
function splitsSentence(placed: Placed[], right: Row[]): boolean {
  const edge = Math.max(...right.map((r) => r.end));
  return placed.some((label) => {
    if (label.side !== "left") return false;
    const i = right.findIndex((r) => Math.abs(r.y - label.y) <= SAME_BASELINE);
    const previous = right[i - 1];
    return Boolean(
      previous && previous.end >= edge * WRAPPED_WIDTH_SHARE && !/[.!?:]$/.test(previous.text.trim()) && /^\p{Ll}/u.test(right[i].text),
    );
  });
}

// Whether side-by-side text survives extraction. "fail" is kept for what is
// surely lost: independent columns mixed together, or headings and date ranges
// cut off from what they belong to.
export function judgeColumns(lines: string[], columns: Columns): ColumnVerdict {
  const left = toRows(columns.left);
  const right = toRows(columns.right);
  if (!left.length || !right.length) return { status: "pass", lines: [] };
  const placed = place(lines, left, right);

  const sides = lines.map(() => new Set<"left" | "right">());
  for (const { line, side } of placed) sides[line].add(side);
  const all = sides.flatMap((set, i) => (set.size ? [i] : []));
  const merged = sides.flatMap((set, i) => (set.size === 2 ? [i] : []));
  const order = sides.flatMap((set, i) => (set.size === 1 ? [{ side: [...set][0], i }] : []));
  const switches = order.filter((entry, n) => n > 0 && entry.side !== order[n - 1].side).map((s) => s.i);
  const detached = (["left", "right"] as const).flatMap((side) =>
    detachedLines(placed.filter((p) => p.side === side && p.unique)),
  );

  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  const aligned = shorter.filter((r) => level(longer, r.y)).length / shorter.length >= ALIGNED_SHARE;
  const independent = !aligned || (hasOwnSection(left) && hasOwnSection(right));
  const short = longer.length <= SHORT_GRID_ROWS;
  // Labels are the side with less text: a normal experience column has date
  // lines of its own, which say nothing about what sits beside it.
  const characters = (rows: Row[]) => rows.reduce((sum, r) => sum + squash(r.text).length, 0);
  const labelSide = characters(left) <= characters(right) ? left : right;
  const labelled = isLabelSide(labelSide) || sharesBlocks(left, right);
  const fail = (at: number[]): ColumnVerdict => ({ status: "fail", lines: at });
  const warn = (at: number[] = all): ColumnVerdict => ({ status: "warn", lines: at });

  if (independent) {
    const mixed = merged.length ? merged : switches.length >= 2 ? switches : detached;
    if (!mixed.length) return warn();
    // Two small sections side by side ("Skills | Languages") lose little.
    const core = [...left, ...right].some((r) => ["experience", "education"].includes(headingKey(r.text) ?? ""));
    return short && !core && columns.pageShare < PAGE_SHARE ? warn(mixed) : fail(mixed);
  }

  // A row layout, or one that only looks aligned: reading across is correct.
  const headingDetached = detached.some((line) => isSectionHeading(lines[line]));
  const dates = separatedDates(placed);
  if (headingDetached || dates.length >= MIN_DATE_CELLS) return fail(headingDetached ? detached : dates);
  if (dates.length) return warn(dates);
  if (labelled) {
    const apart = placed.filter((p) => {
      const other = placed.find((o) => o.side !== p.side && Math.abs(o.y - p.y) <= SAME_BASELINE);
      return p.side === "left" && other && Math.abs(other.line - p.line) > MAX_LINK_LINES;
    });
    if (apart.length) return warn(apart.map((p) => p.line));
    return splitsSentence(placed, right) ? warn() : { status: "pass", lines: all };
  }
  // Level lines alone don't prove a row layout.
  return short ? { status: "pass", lines: all } : warn();
}

// Headings stacked together in the text because they were drawn apart from
// their content. A "fail" points at these instead of at the lines around them.
// It only chooses what to highlight, never the status.
export function cutOffHeadings(lines: string[], segments: Segment[]): number[] {
  const isHeading = (line: string) => isSectionHeading(line) || LETTER_SPACED.test(line);
  const on = (line: string) => segments.filter((s) => s.text.trim() && squash(line).startsWith(squash(s.text)));
  // The last heading of a stack may still sit right above its own text.
  const keepsContent = (heading: string, next: string) =>
    on(heading).some((h) => on(next).some((n) => h.y - n.y > SAME_BASELINE && h.y - n.y <= CONTENT_GAP));

  const found: number[] = [];
  for (let start = 0, end = 0; start < lines.length; start = end + 1) {
    end = start;
    if (!isHeading(lines[start])) continue;
    while (end + 1 < lines.length && isHeading(lines[end + 1])) end++;
    if (end - start + 1 < MIN_RUN) continue;
    const last = end + 1 < lines.length && keepsContent(lines[end], lines[end + 1]) ? end - 1 : end;
    for (let i = start; i <= last; i++) found.push(i);
  }
  return found;
}
