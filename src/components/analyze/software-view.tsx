"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Dictionary } from "@/lib/i18n/get-dictionary";
import { formatCount, formatMessage } from "@/lib/i18n/format-message";
import type { LayoutCheckId } from "@/lib/layout/schema";
import { problemsByLine, type LayoutView } from "@/lib/layout/view";
import type { ParsedResume } from "@/lib/schemas/resume";
import { cn } from "@/lib/utils";
import { problemCopy, StatusIcon } from "./layout-findings";

type Copy = Dictionary["dashboard"]["atsReview"]["layout"];

// Lines shown below the desktop breakpoint until the user asks for more.
const COLLAPSED_LINES = 12;

export const lineId = (line: number) => `resume-line-${line}`;

// What was read from the file. The text is rendered as plain text only.
export function SoftwareView({
  text,
  parsedResume,
  view,
  copy,
  tab,
  onTabChange,
  selected,
  expanded,
  onExpandedChange,
  onSelect,
  onBack,
}: {
  text: string | null;
  parsedResume: ParsedResume;
  view: LayoutView | null;
  copy: Copy;
  tab: string;
  onTabChange: (tab: string) => void;
  selected: LayoutCheckId | null;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onSelect: (id: LayoutCheckId) => void;
  onBack: () => void;
}) {
  const lines = text?.split("\n") ?? [];
  const affected = problemsByLine(view?.problems ?? []);
  const current = view?.problems.find((p) => p.id === selected);

  return (
    <section
      id="software-view"
      tabIndex={-1}
      aria-labelledby="software-view-title"
      onKeyDown={(event) => event.key === "Escape" && current && onBack()}
      className="min-w-0 rounded-xl border p-4 xl:sticky xl:top-6 xl:flex xl:max-h-[calc(100vh-3rem)] xl:flex-col"
    >
      <h3 id="software-view-title" className="text-base font-bold">{copy.viewTitle}</h3>
      <p className="mt-1 text-xs text-muted-foreground">{copy.viewNote}</p>

      <Tabs value={tab} onValueChange={onTabChange} className="mt-3 min-h-0 xl:flex-1">
        <TabsList>
          <TabsTrigger value="text">{copy.textTab}</TabsTrigger>
          <TabsTrigger value="fields">{copy.fieldsTab}</TabsTrigger>
        </TabsList>

        <TabsContent value="text" className="flex min-h-0 flex-col">
          {text === null ? (
            <p className="text-sm font-medium">{copy.notChecked}</p>
          ) : (
            <>
              <p className="mb-2 text-xs text-muted-foreground">{copy.textHint}</p>
              {current && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-2 text-xs">
                  <span className="font-medium">
                    {formatCount(copy.showing, current.lines.length, { title: problemCopy(copy, current).title })}
                  </span>
                  <Button variant="outline" size="sm" onClick={onBack}>{copy.back}</Button>
                </div>
              )}
              <div id="software-view-text" className="min-h-0 xl:overflow-y-auto" tabIndex={0} role="group" aria-label={copy.textTab}>
                <ol className="text-xs leading-relaxed">
                  {lines.map((line, i) => {
                    const problems = affected.get(i) ?? [];
                    const worst = problems[0];
                    // One link per run of lines, so a long run isn't dozens of tab stops.
                    const startsRun = worst && affected.get(i - 1)?.[0]?.id !== worst.id;
                    const active = problems.some((p) => p.id === selected);
                    return (
                      <li
                        key={i}
                        id={lineId(i)}
                        tabIndex={-1}
                        className={cn(
                          "flex gap-2 border-l-4 border-transparent py-0.5 pl-1",
                          worst && (worst.status === "fail" ? "border-score-poor bg-score-poor/10" : "border-score-fair border-dashed bg-score-fair/10"),
                          active && "bg-foreground/15",
                          !expanded && i >= COLLAPSED_LINES && "hidden xl:flex",
                        )}
                      >
                        <span aria-hidden className="w-6 shrink-0 select-none text-right text-muted-foreground">{i + 1}</span>
                        <span className="flex w-4 shrink-0 justify-center pt-0.5">
                          {worst &&
                            (startsRun ? (
                              <button
                                type="button"
                                aria-label={formatMessage(copy.goToFinding, { title: problemCopy(copy, worst).title })}
                                onClick={() => onSelect(worst.id)}
                              >
                                <StatusIcon status={worst.status} />
                              </button>
                            ) : (
                              <StatusIcon status={worst.status} />
                            ))}
                        </span>
                        <span className="min-w-0 whitespace-pre-wrap break-words">
                          {worst && (
                            <span className="sr-only">
                              {formatMessage(copy.affected, { title: problems.map((p) => problemCopy(copy, p).title).join(", ") })}{" "}
                            </span>
                          )}
                          {line}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
              {lines.length > COLLAPSED_LINES && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 xl:hidden"
                  aria-expanded={expanded}
                  onClick={() => onExpandedChange(!expanded)}
                >
                  {expanded ? copy.showFewer : formatMessage(copy.showAll, { count: lines.length })}
                </Button>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="fields" className="min-h-0 xl:overflow-y-auto">
          <RecognizedFields resume={parsedResume} copy={copy} />
        </TabsContent>
      </Tabs>
    </section>
  );
}

function NotFound({ copy }: { copy: Copy }) {
  return <Badge variant="warning">{copy.fields.notFound}</Badge>;
}

export function RecognizedFields({ resume, copy }: { resume: ParsedResume; copy: Copy }) {
  const f = copy.fields;
  const contact = [
    [f.name, resume.fullName],
    [f.email, resume.email],
    [f.phone, resume.phone],
    [f.location, resume.location],
  ];
  const dates = (start: string | null, end: string | null) =>
    `${start?.trim() || f.noStartDate} – ${end?.trim() || f.present}`;

  return (
    <div className="flex flex-col gap-4 break-words text-sm">
      <p className="text-xs text-muted-foreground">{copy.fieldsNote}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        {contact.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{value?.trim() ? value : <NotFound copy={copy} />}</dd>
          </div>
        ))}
      </dl>
      {resume.summary?.trim() && (
        <div>
          <h4 className="mb-1 font-semibold">{f.summary}</h4>
          <p>{resume.summary}</p>
        </div>
      )}
      <div>
        <h4 className="mb-1 font-semibold">{f.experience}</h4>
        {resume.experience.length === 0 ? (
          <NotFound copy={copy} />
        ) : (
          <ul className="flex flex-col gap-2">
            {resume.experience.map((e, i) => (
              <li key={i}>
                <div>{[e.title, e.company].filter(Boolean).join(", ")}</div>
                <div className="text-xs text-muted-foreground">{dates(e.startDate, e.endDate)}</div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <h4 className="mb-1 font-semibold">{f.education}</h4>
        {resume.education.length === 0 ? (
          <NotFound copy={copy} />
        ) : (
          <ul className="flex flex-col gap-2">
            {resume.education.map((e, i) => (
              <li key={i}>
                <div>{[e.degree, e.field, e.institution].filter(Boolean).join(", ")}</div>
                {(e.startDate || e.endDate) && (
                  <div className="text-xs text-muted-foreground">
                    {[e.startDate, e.endDate].filter(Boolean).join(" – ")}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <h4 className="mb-1 font-semibold">{f.skills}</h4>
        {resume.skills.length === 0 ? (
          <NotFound copy={copy} />
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {resume.skills.map((skill, i) => (
              <li key={i}>
                <Badge variant="outline" className="h-auto whitespace-normal">{skill}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
      {/* Not every resume has these, so a missing one is left out, not "Not found". */}
      {resume.languages.length > 0 && (
        <div>
          <h4 className="mb-1 font-semibold">{f.languages}</h4>
          <ul>
            {resume.languages.map((l, i) => (
              <li key={i}>{[l.language, l.proficiency].filter(Boolean).join(", ")}</li>
            ))}
          </ul>
        </div>
      )}
      {resume.certifications.length > 0 && (
        <div>
          <h4 className="mb-1 font-semibold">{f.certifications}</h4>
          <ul className="flex flex-col gap-2">
            {resume.certifications.map((c, i) => (
              <li key={i}>
                <div>{c.name}</div>
                {(c.issuer || c.date) && (
                  <div className="text-xs text-muted-foreground">{[c.issuer, c.date].filter(Boolean).join(", ")}</div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {resume.otherSections.map((section, i) => (
        <div key={i}>
          <h4 className="mb-1 font-semibold">{section.heading}</h4>
          <ul className="list-disc pl-4">
            {section.items.map((item, j) => (
              <li key={j}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
