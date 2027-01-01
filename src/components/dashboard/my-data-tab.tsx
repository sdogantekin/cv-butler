"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { RecognizedFields } from "@/components/analyze/software-view";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/lib/i18n/get-dictionary";
import { formatMessage } from "@/lib/i18n/format-message";
import type { Locale } from "@/lib/i18n/locales";
import type { StoredResume } from "@/lib/my-data";

type Copy = Dictionary["dashboard"]["myData"];

export function MyDataTab({
  locale,
  dict,
  fieldsCopy,
  logoutAction,
}: {
  locale: Locale;
  dict: Copy;
  fieldsCopy: Dictionary["dashboard"]["atsReview"]["layout"];
  logoutAction: () => Promise<void>;
}) {
  // null while loading
  const [resumes, setResumes] = useState<StoredResume[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(
    () =>
      fetch("/api/my-data")
        .then(async (response) => {
          if (!response.ok) throw new Error();
          setResumes((await response.json()).resumes);
          setFailed(false);
        })
        .catch(() => setFailed(true)),
    [],
  );

  useEffect(() => void load(), [load]);

  async function remove(url: string) {
    const response = await fetch(url, { method: "DELETE" }).catch(() => null);
    // 404: already deleted elsewhere, so reloading the list is still right.
    if (!response || (!response.ok && response.status !== 404)) {
      toast.error(dict.deleteFailed);
      return;
    }
    toast.success(dict.deleted);
    await load();
  }

  async function removeAccount() {
    const response = await fetch("/api/my-data", { method: "DELETE" }).catch(() => null);
    if (!response?.ok) {
      toast.error(dict.deleteFailed);
      return;
    }
    await logoutAction();
  }

  const date = (value: Date) => new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="max-w-2xl">
      <h1 className="mb-1.5 text-2xl font-extrabold">{dict.title}</h1>
      <p className="mb-7 max-w-lg text-sm text-muted-foreground">{dict.subtitle}</p>

      {failed && <p role="alert" className="text-sm font-medium">{dict.loadFailed}</p>}
      {!failed && resumes === null && <p role="status" className="text-sm text-muted-foreground">{dict.loading}</p>}
      {resumes?.length === 0 && <p className="text-sm">{dict.empty}</p>}

      <ul className="flex flex-col gap-4">
        {resumes?.map((resume) => (
          <li key={resume.id} className="rounded-xl border p-4">
            <h2 className="break-words font-bold">{resume.filename}</h2>
            <p className="text-xs text-muted-foreground">{formatMessage(dict.uploaded, { date: date(resume.createdAt) })}</p>

            {resume.parsedResume ? (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-semibold">{dict.details}</summary>
                <div className="mt-3">
                  <RecognizedFields resume={resume.parsedResume} copy={fieldsCopy} />
                </div>
              </details>
            ) : (
              <p className="mt-3 text-sm">{dict.unreadable}</p>
            )}

            <h3 className="mt-4 text-sm font-semibold">{dict.analyses}</h3>
            {resume.analyses.length === 0 && <p className="text-sm text-muted-foreground">{dict.noAnalyses}</p>}
            <ul className="divide-y">
              {resume.analyses.map((analysis) => (
                <li key={analysis.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <div>{dict.types[analysis.type]}</div>
                    <div className="text-xs text-muted-foreground">{date(analysis.createdAt)}</div>
                    {analysis.jobDescriptionText && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer">{dict.jobDescription}</summary>
                        <p className="mt-1 whitespace-pre-wrap break-words">{analysis.jobDescriptionText}</p>
                      </details>
                    )}
                  </div>
                  <ConfirmButton label={dict.delete} dict={dict} onConfirm={() => remove(`/api/my-data/analyses/${analysis.id}`)} />
                </li>
              ))}
            </ul>

            <div className="mt-3">
              <ConfirmButton label={dict.deleteResume} dict={dict} onConfirm={() => remove(`/api/my-data/resumes/${resume.id}`)} />
            </div>
          </li>
        ))}
      </ul>

      <section className="mt-10 border-t pt-5">
        <h2 className="font-bold">{dict.accountTitle}</h2>
        <p className="mb-3 text-sm text-muted-foreground">{dict.accountNote}</p>
        <ConfirmButton label={dict.deleteAccount} dict={dict} onConfirm={removeAccount} />
      </section>
    </div>
  );
}

// Asks in place before running: the first press swaps in confirm and cancel.
function ConfirmButton({ label, dict, onConfirm }: { label: string; dict: Copy; onConfirm: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!asking) {
    return (
      <Button variant="outline" size="sm" onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div className="flex gap-2" role="group" aria-label={label}>
      <Button
        variant="destructive"
        size="sm"
        disabled={busy}
        autoFocus
        onClick={async () => {
          setBusy(true);
          await onConfirm();
          setBusy(false);
          setAsking(false);
        }}
      >
        {dict.confirm}
      </Button>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => setAsking(false)}>
        {dict.cancel}
      </Button>
    </div>
  );
}
