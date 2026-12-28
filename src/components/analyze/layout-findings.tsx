import { CircleXIcon, TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/lib/i18n/get-dictionary";
import { formatCount, formatMessage } from "@/lib/i18n/format-message";
import type { LayoutCheckId } from "@/lib/layout/schema";
import type { LayoutView, Problem } from "@/lib/layout/view";

type Copy = Dictionary["dashboard"]["atsReview"]["layout"];

// A column warning asks the user to look; it has its own, softer wording.
export function problemCopy(copy: Copy, problem: Problem): { title: string; why: string; fix: string; verdict: string } {
  const entry =
    problem.id === "multi_column" && problem.status === "warn" ? copy.columnOrder : copy.problems[problem.id as keyof Copy["problems"]];
  const sections = problem.missing.map((key) => copy.sections[key as keyof Copy["sections"]] ?? key).join(", ");
  const fill = (text: string) => formatMessage(text, { sections });
  return {
    title: fill(entry.title),
    why: fill(entry.why),
    fix: fill(entry.fix),
    verdict: "verdict" in entry ? (entry.verdict as string) : fill(entry.title),
  };
}

export function StatusIcon({ status }: { status: Problem["status"] }) {
  return status === "fail" ? (
    <CircleXIcon aria-hidden className="size-4 shrink-0 text-score-poor" />
  ) : (
    <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-score-fair" />
  );
}

// The one-glance answer. `view` is null when the layout could not be checked.
export function LayoutVerdict({ view, copy }: { view: LayoutView | null; copy: Copy }) {
  const top = view?.problems[0];
  const text = !view ? copy.notCheckedVerdict : top ? null : copy.cleanVerdict;
  const problem = top ? problemCopy(copy, top) : null;
  return (
    <div className="rounded-xl border p-4">
      <h3 className="flex items-start gap-2 text-base font-bold">
        {top && <span className="mt-1"><StatusIcon status={top.status} /></span>}
        {problem?.verdict ?? text!.title}
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{problem?.why ?? text!.body}</p>
      {view && !top && <p className="mt-2 text-sm font-medium">{copy.cleanVerdict.next}</p>}
    </div>
  );
}

function CheckList({ label, ids, copy }: { label: string; ids: LayoutCheckId[]; copy: Copy }) {
  if (!ids.length) return null;
  return (
    <details className="rounded-lg border px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">{formatMessage(label, { count: ids.length })}</summary>
      <ul className="mt-2 list-disc pl-5 text-muted-foreground">
        {ids.map((id) => (
          <li key={id}>{copy.checkNames[id as keyof Copy["checkNames"]]}</li>
        ))}
      </ul>
    </details>
  );
}

export function LayoutFindings({
  view,
  copy,
  selected,
  onSelect,
  onReadText,
}: {
  view: LayoutView | null;
  copy: Copy;
  selected: LayoutCheckId | null;
  onSelect: (id: LayoutCheckId) => void;
  // Null when there is no text to read.
  onReadText: (() => void) | null;
}) {
  return (
    <section aria-labelledby="layout-findings-title">
      <h3 id="layout-findings-title" className="mb-3 text-base font-bold">{copy.findingsTitle}</h3>
      {!view ? (
        <p className="text-sm text-muted-foreground">{copy.notChecked}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {view.problems.map((problem) => {
            const text = problemCopy(copy, problem);
            return (
              <div key={problem.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={problem.status === "fail" ? "destructive" : "warning"}>
                    <StatusIcon status={problem.status} />
                    {problem.status === "fail" ? copy.problem : copy.check}
                  </Badge>
                  <span className="text-sm font-semibold">{text.title}</span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text.fix}</p>
                {problem.id === "multi_column" && problem.status === "warn" && onReadText && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3 h-auto whitespace-normal py-1.5"
                    aria-controls="software-view"
                    onClick={onReadText}
                  >
                    {copy.readText}
                  </Button>
                )}
                {problem.lines.length > 0 && (
                  <Button
                    id={`show-${problem.id}`}
                    variant="outline"
                    size="sm"
                    className="mt-3 h-auto whitespace-normal py-1.5"
                    aria-controls="software-view"
                    aria-pressed={selected === problem.id}
                    onClick={() => onSelect(problem.id)}
                  >
                    {formatCount(copy.showInText, problem.lines.length)}
                  </Button>
                )}
              </div>
            );
          })}
          <CheckList label={copy.cleanList} ids={view.clean} copy={copy} />
          <CheckList label={copy.uncheckedList} ids={view.unchecked} copy={copy} />
        </div>
      )}
    </section>
  );
}
