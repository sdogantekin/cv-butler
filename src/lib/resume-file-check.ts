import { ResumeUploadSchema } from "@/lib/schemas/upload";

export type ResumeFileError = "unsupported_file_type" | "file_too_large" | "invalid_resume_file";

// Client-side run of the schema the API routes use, so the dropzone rejects
// exactly what the server would.
export function getResumeFileError(file: Pick<File, "type" | "name" | "size">): ResumeFileError | null {
  const result = ResumeUploadSchema.safeParse({ mimeType: file.type, filename: file.name, size: file.size });
  return result.success ? null : (result.error.issues[0].message as ResumeFileError);
}
