"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getResumeFileError } from "@/lib/resume-file-check";
import { cn } from "@/lib/utils";
import type { Dictionary } from "@/lib/i18n/get-dictionary";

export function ResumeDropzone({
  file,
  onFileChange,
  dict,
}: {
  file: File | null;
  onFileChange: (file: File | null) => void;
  dict: Dictionary["resumeDropzone"];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [isDragging, setIsDragging] = useState(false);

  // The picker and drop share this, so both enforce the same rules.
  function selectFile(selected: File | undefined) {
    if (!selected) return;
    const error = getResumeFileError(selected);
    if (error) {
      toast.error(dict.errors[error]);
      return;
    }
    onFileChange(selected);
  }

  function handleDragOver(event: React.DragEvent) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault(); // required, or the browser never fires onDrop
    setIsDragging(true);
  }

  function handleDragLeave(event: React.DragEvent) {
    // Moving between the dropzone's own children also fires dragleave.
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false);
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    setIsDragging(false);
    selectFile(event.dataTransfer.files[0]);
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-dashed p-14 text-center transition-colors",
        isDragging && "border-primary bg-muted",
      )}
      onDragEnter={handleDragOver}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <label htmlFor={inputId} className="mb-2 block text-sm font-semibold">
        {dict.title}
      </label>
      <p className="mb-4 text-xs text-muted-foreground">{dict.subtitle}</p>
      <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
        {dict.uploadButton}
      </Button>
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept=".pdf,.docx"
        className="hidden"
        onChange={(e) => {
          selectFile(e.target.files?.[0]);
          e.target.value = ""; // so picking a rejected file again still fires
        }}
      />
      {file && <p className="mt-3 text-xs text-muted-foreground">{file.name}</p>}
    </div>
  );
}
