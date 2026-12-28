"use client";

import { useEffect, useState } from "react";
import type { Dictionary } from "@/lib/i18n/get-dictionary";
import { formatCount } from "@/lib/i18n/format-message";
import type { LayoutCheckId } from "@/lib/layout/schema";
import { buildLayoutView } from "@/lib/layout/view";
import { LayoutFindings, LayoutVerdict, problemCopy } from "./layout-findings";
import { ScoreDetails, ScoreSummary } from "./score-display";
import { lineId, SoftwareView } from "./software-view";
import type { ScoreResult } from "./upload-form";

// Two columns on wide screens; below that the file view follows the findings.
// Everything here stays in memory: the resume text is never stored or tracked.
export function AtsResult({
  result,
  dict,
  severity,
}: {
  result: ScoreResult;
  dict: Dictionary["dashboard"]["atsReview"];
  severity: Dictionary["severity"];
}) {
  const copy = dict.layout;
  const view = result.layoutReport ? buildLayoutView(result.layoutReport) : null;
  const [tab, setTab] = useState("text");
  const [expanded, setExpanded] = useState(false);
  // A new object per click, so choosing the same finding again scrolls again.
  const [selection, setSelection] = useState<{ id: LayoutCheckId } | null>(null);

  // A new object per click, like the selection.
  const [reading, setReading] = useState<object | null>(null);

  const selected = view?.problems.find((p) => p.id === selection?.id);
  const target = selected?.lines[0];

  // After the lines are visible: go to the first affected one.
  useEffect(() => {
    if (target === undefined) return;
    const line = document.getElementById(lineId(target));
    line?.focus({ preventScroll: true });
    line?.scrollIntoView({ block: "center" });
  }, [selection, target]);

  // Go to the start of the panel, with the text expanded and scrolled to the top.
  useEffect(() => {
    if (!reading) return;
    const panel = document.getElementById("software-view");
    document.getElementById("software-view-text")?.scrollTo(0, 0);
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: "start" });
  }, [reading]);

  function readText() {
    setTab("text");
    setExpanded(true);
    setSelection(null);
    setReading({});
  }

  function select(id: LayoutCheckId) {
    setTab("text");
    setExpanded(true);
    setSelection({ id });
  }

  function back() {
    const button = document.getElementById(`show-${selection?.id}`);
    setSelection(null);
    button?.focus();
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] xl:grid-rows-[auto_1fr] xl:gap-x-6">
      <div className="flex min-w-0 flex-col gap-5">
        <ScoreSummary atsScore={result.atsScore} dict={dict} />
        <LayoutVerdict view={view} copy={copy} />
        <LayoutFindings view={view} copy={copy} selected={selection?.id ?? null} onSelect={select}
          onReadText={result.layoutReport ? readText : null}
        />
      </div>
      <div className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:h-full">
        <SoftwareView
          text={result.layoutReport?.extractedText ?? null}
          parsedResume={result.parsedResume}
          view={view}
          copy={copy}
          tab={tab}
          onTabChange={setTab}
          selected={selection?.id ?? null}
          expanded={expanded}
          onExpandedChange={setExpanded}
          onSelect={select}
          onBack={back}
        />
      </div>
      <div className="min-w-0 xl:col-start-1">
        <ScoreDetails atsScore={result.atsScore} recommendations={result.recommendations} dict={dict} severity={severity} />
      </div>
      <p aria-live="polite" className="sr-only">
        {selected
          ? formatCount(copy.showing, selected.lines.length, { title: problemCopy(copy, selected).title })
          : ""}
      </p>
    </div>
  );
}
