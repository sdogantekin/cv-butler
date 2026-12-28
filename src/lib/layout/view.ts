// Turns a layout report into what the result screen lists. Display only: it
// never changes a status or a score.
import { FORMATTING_PENALTIES } from "@/lib/scoring/ats-checks";
import type { LayoutCheckId, LayoutReport } from "./schema";

export type Problem = {
  id: LayoutCheckId;
  status: "fail" | "warn";
  lines: number[];
  missing: string[];
};

export type LayoutView = {
  // Failures first, then warnings, the costlier ones first.
  problems: Problem[];
  clean: LayoutCheckId[];
  unchecked: LayoutCheckId[];
};

// The page count is a fact about the file, not a check with a result.
export function buildLayoutView(report: LayoutReport): LayoutView {
  const findings = report.findings.filter((f) => f.id !== "page_count");
  const weight = (p: Problem) => (p.status === "fail" ? 1000 : 0) + (FORMATTING_PENALTIES[p.id]?.[p.status] ?? 0);
  const problems = findings.flatMap((f): Problem[] =>
    f.status === "fail" || f.status === "warn"
      ? [
          {
            id: f.id,
            status: f.status,
            // A column warning covers the whole columns; marking them says nothing.
            lines:
              f.id === "multi_column" && f.status === "warn"
                ? []
                : [...new Set((f.locations ?? []).map((l) => l.line))].sort((a, b) => a - b),
            missing: f.missing ?? [],
          },
        ]
      : [],
  );
  return {
    problems: problems.sort((a, b) => weight(b) - weight(a)),
    clean: findings.filter((f) => f.status === "pass").map((f) => f.id),
    unchecked: findings.filter((f) => f.status === "unknown").map((f) => f.id),
  };
}

// For each affected line, the problems that touch it, worst first.
export function problemsByLine(problems: Problem[]): Map<number, Problem[]> {
  const byLine = new Map<number, Problem[]>();
  for (const problem of problems) {
    for (const line of problem.lines) byLine.set(line, [...(byLine.get(line) ?? []), problem]);
  }
  return byLine;
}
