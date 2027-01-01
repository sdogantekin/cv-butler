import { NextResponse } from "next/server";
import { llmTimedOut } from "@/lib/llm/deadline";
import type { Dictionary } from "@/lib/i18n/get-dictionary";

// Every localized error an API route can return. Zod schemas (see
// src/lib/schemas/upload.ts) use these codes directly as their validation
// `message`/`error`, so a failed check already carries the right code —
// routes never construct or forward raw English text.
export const API_ERROR_CODES = [
  "unauthorized",
  "missing_resume_file",
  "invalid_resume_file",
  "unsupported_file_type",
  "file_too_large",
  "invalid_job_description",
  "invalid_company_name",
  "invalid_interviewer_details",
  "invalid_request",
  "resume_not_found",
  "record_not_found",
  "daily_limit_reached",
  "invalid_previous_match",
  "resume_parsing_failed",
  "resume_no_text",
  "analysis_failed",
  "comparison_failed",
  "generation_failed",
  "interview_prep_failed",
  "timed_out",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === "string" && (API_ERROR_CODES as readonly string[]).includes(value);
}

// Builds a localized NextResponse for a route error. `code` is typically a
// Zod issue's `.message` (an ApiErrorCode string, or occasionally undefined
// if a check somehow has no message) as well as our own literal codes —
// anything that isn't a recognized code falls back to "invalid_request"
// rather than ever leaking raw validation text to the client.
//
// `extra.details` (raw error strings from the graph nodes) is for debugging
// only: it is logged server-side as a short summary and included in the JSON
// body only outside production, so provider messages and request ids are never
// shown to end users.
export function errorResponse(
  dict: Dictionary,
  code: ApiErrorCode | string | undefined,
  status: number,
  extra?: Record<string, unknown>,
) {
  let resolved: ApiErrorCode = isApiErrorCode(code) ? code : "invalid_request";
  // A 502 after the time limit passed is our own cut-off, so say that instead.
  if (status === 502 && llmTimedOut()) {
    resolved = "timed_out";
    status = 504;
  }
  const { details, ...rest } = extra ?? {};
  if (Array.isArray(details) && details.length > 0) {
    console.error(`[api] ${resolved} (${status}):`, details.map((d) => summarizeErrorDetail(String(d))).join(" | "));
  }
  const exposeDetails = process.env.NODE_ENV !== "production" && details !== undefined;
  return NextResponse.json(
    { error: dict.errors[resolved], ...rest, ...(exposeDetails ? { details } : {}) },
    { status },
  );
}

// Reduces a node error string ("extract: 404 {...provider JSON...}") to its
// stage plus, for provider API errors, the HTTP status, error type and the
// provider's own message. Anything else is reduced to the stage alone: other
// errors (for example a failed structured-output parse) can embed the model's
// output, which may contain resume content that must never be logged.
export function summarizeErrorDetail(detail: string): string {
  const stage = detail.match(/^(\w+):/)?.[1] ?? "unknown";
  const provider = detail.match(/^\w+: (\d{3}) (\{[\s\S]*\})/);
  if (!provider) return `${stage}: (no provider error)`;
  try {
    const body = JSON.parse(provider[2].split("\n")[0]);
    const type = body?.error?.type ?? "unknown_type";
    const message = String(body?.error?.message ?? "").slice(0, 200);
    return `${stage}: ${provider[1]} ${type}${message ? ` - ${message}` : ""}`;
  } catch {
    return `${stage}: ${provider[1]} (unparsed provider error)`;
  }
}
