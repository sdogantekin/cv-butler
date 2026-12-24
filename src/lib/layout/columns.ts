// Finds side-by-side columns from text positions on one PDF page.
import { DATE_LIKE, isSectionHeading } from "./text-checks";

export type Segment = { text: string; x: number; y: number; width: number };

const MIN_GUTTER = 12;
const MIN_ROWS = 4;
const SAME_BASELINE = 3;

// "Berlin, Germany", "Remote", "İstanbul, TR"
const LOCATION = /^(?:\p{Lu}[\p{L} .'-]+,\s*\p{Lu}[\p{L} .'-]+|remote|hybrid|uzaktan)$/iu;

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

// Right-aligned dates, locations and left-hand date gutters belong to the line
// they sit on. A sidebar has its own rows.
function isMarginalia(side: Segment[], other: Segment[]): boolean {
  const share = (test: (s: Segment) => boolean) => side.filter(test).length / side.length;
  const onBaseline = share((s) => other.some((o) => Math.abs(o.y - s.y) <= SAME_BASELINE));
  if (onBaseline < 0.7) return false;
  if (share((s) => DATE_LIKE.test(s.text) || LOCATION.test(s.text.trim())) >= 0.7) return true;
  // Headings hung in the margin.
  if (share((s) => isSectionHeading(s.text)) >= 0.9) return true;
  // "Languages:  ..." label column.
  if (share((s) => s.text.trim().endsWith(":")) >= 0.7) return true;
  // Right-aligned short values (single-word cities, "Full-time").
  const right = side[0].x + side[0].width;
  return share((s) => Math.abs(s.x + s.width - right) <= 2 && s.text.length <= 25) >= 0.9;
}

export function findColumns(all: Segment[]): { left: Segment[]; right: Segment[] } | null {
  // Bullets and list numbers would otherwise form a "column" of their own.
  const segments = all.filter((s) => /\p{L}{2}|\d{3}/u.test(s.text));
  if (segments.length < MIN_ROWS * 2) return null;

  const starts = [...new Set(segments.map((s) => Math.round(s.x)))].sort((a, b) => a - b);
  for (const gutter of starts) {
    const right = segments.filter((s) => s.x >= gutter - 2);
    const aligned = right.filter((s) => Math.abs(s.x - gutter) <= 3);
    const left = segments.filter((s) => s.x + s.width <= gutter - MIN_GUTTER);
    if (left.length < MIN_ROWS || right.length < MIN_ROWS) continue;

    // Only the height where both sides exist; a full-width header sits above it.
    const top = Math.min(Math.max(...left.map((s) => s.y)), Math.max(...right.map((s) => s.y)));
    const bottom = Math.max(Math.min(...left.map((s) => s.y)), Math.min(...right.map((s) => s.y)));
    const inBand = (s: Segment) => s.y <= top + SAME_BASELINE && s.y >= bottom - SAME_BASELINE;
    const bandLeft = left.filter(inBand);
    const bandRight = right.filter(inBand);
    if (bandLeft.length < MIN_ROWS || bandRight.length < MIN_ROWS) continue;

    const crossing = segments.filter(
      (s) => inBand(s) && s.x < gutter - MIN_GUTTER && s.x + s.width > gutter,
    );
    if (crossing.length > 0.1 * (bandLeft.length + bandRight.length)) continue;

    // Left-aligned rows at the gutter, unless the whole side is marginalia.
    if (isMarginalia(bandRight, bandLeft) || isMarginalia(bandLeft, bandRight)) continue;
    if (aligned.length < MIN_ROWS) continue;

    // The longer column continues below the shared height; keep that tail, and
    // drop only what sits above the columns (the header).
    const belowHeader = (side: Segment[]) => side.filter((s) => s.y <= top + SAME_BASELINE);
    const columns = { left: belowHeader(left), right: belowHeader(right) };
    const floor = headerFloor(columns.left, columns.right);
    if (floor === Infinity) return columns;
    return {
      left: columns.left.filter((s) => s.y < floor),
      right: columns.right.filter((s) => s.y < floor),
    };
  }
  return null;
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

// Fragments of one visual line, joined. Matching whole lines matters: a PDF can
// split a line into pieces like "ut" that also occur in the other column.
function toRows(side: Segment[]): { text: string; y: number }[] {
  const rows: Segment[][] = [];
  for (const segment of [...side].sort((a, b) => b.y - a.y)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - segment.y) <= SAME_BASELINE) row.push(segment);
    else rows.push([segment]);
  }
  return rows.map((row) => ({
    text: row
      .sort((a, b) => a.x - b.x)
      .map((s) => s.text)
      .join("")
      .replace(/\s+/g, ""),
    y: row[0].y,
  }));
}

// Whether the extracted text mixes the columns: both on one line, the reading
// order going back and forth between them, or one column read out of order.
export function findInterleaving(
  lines: string[],
  columns: { left: Segment[]; right: Segment[] },
): { interleaved: boolean; lines: number[] } {
  const pending = (["left", "right"] as const).flatMap((side) =>
    toRows(columns[side]).map((row) => ({ side, ...row })),
  );
  // Longest first, so a short row can't claim part of a longer one.
  pending.sort((a, b) => b.text.length - a.text.length);

  const sides = lines.map(() => new Set<"left" | "right">());
  const squashed = lines.map((line) => line.replace(/\s+/g, ""));
  // Repeated strings can't be tied to one position, so they don't vote on order.
  const uses = new Map<string, number>();
  for (const { text } of pending) uses.set(text, (uses.get(text) ?? 0) + 1);
  const positions = { left: [] as { line: number; y: number }[], right: [] as { line: number; y: number }[] };
  for (const { side, text, y } of pending) {
    // A whole line first, then part of one (two columns merged onto a line).
    const exact = squashed.indexOf(text);
    const index = exact >= 0 ? exact : squashed.findIndex((line) => text.length >= 4 && line.includes(text));
    if (index < 0) continue;
    sides[index].add(side);
    if (uses.get(text) === 1) positions[side].push({ line: index, y });
    squashed[index] = squashed[index].replace(text, "\u0001");
  }
  const merged = sides.flatMap((set, i) => (set.size === 2 ? [i] : []));
  const order = sides.flatMap((set, i) => (set.size === 1 ? [{ side: [...set][0], i }] : []));
  const switches = order.filter((entry, n) => n > 0 && entry.side !== order[n - 1].side);
  const detached = [...detachedLines(positions.left), ...detachedLines(positions.right)];
  const interleaved = merged.length > 0 || switches.length >= 2 || detached.length > 0;
  const where = merged.length ? merged : switches.length >= 2 ? switches.map((s) => s.i) : detached;
  return { interleaved, lines: interleaved ? where : sides.flatMap((s, i) => (s.size ? [i] : [])) };
}
