"use client";

import { useEffect, useState } from "react";

export function ProcessingIndicator({ title, subtitle }: { title: string; subtitle: string }) {
  // Screen readers announce changes inside a live region, and often miss one
  // that already has its text when it appears. So the text is added afterwards.
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setAnnouncement(`${title} ${subtitle}`), 100);
    return () => clearTimeout(timer);
  }, [title, subtitle]);

  return (
    <div className="max-w-md py-20 text-center">
      <p role="status" className="sr-only">{announcement}</p>
      <div aria-hidden>
        <div className="mx-auto mb-6 size-10 animate-spin rounded-full border-[3px] border-border border-t-primary" />
        <div className="mb-2 text-base font-semibold">{title}</div>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
    </div>
  );
}
