import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/db";
import { resumes, analyses } from "@/db/schema";
import { ResumeUploadSchema, JdMatchRequestSchema } from "@/lib/schemas/upload";
import { ParsedResumeSchema } from "@/lib/schemas/resume";
import { JdMatchResultSchema, type JdMatchResult } from "@/lib/schemas/analysis";
import { checkAndConsumeAction, refundAction } from "@/lib/rate-limit";
import { extractResumeText, ResumeReadError } from "@/lib/parsers/resume-file";
import { extractNode } from "@/lib/graph/nodes/extract";
import { matchDiffNode } from "@/lib/graph/nodes/match-diff";
import { graph } from "@/lib/graph";
import { getLocale } from "@/lib/i18n/locale-cookie";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { errorResponse } from "@/lib/api-errors";
import { env } from "@/lib/env";
import { withLlmDeadline } from "@/lib/llm/deadline";

// Longer than the LLM time limit, so that limit is hit first. Vercel's Hobby
// plan allows up to 300 seconds.
export const maxDuration = 180;

// Thin route: auth -> validate -> rate-limit -> extract -> match -> persist -> respond.
// Lets Job Matching start from a resume file directly, with no prior ATS
// score run needed, while still billing only 1 daily action: it calls the
// extract node standalone (no LLM score call) instead of routing through the
// full score pipeline the way /api/analyze/score does.
async function handle(request: Request) {
  const locale = await getLocale();
  const dict = getDictionary(locale);

  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(dict, "unauthorized", 401);
  }

  const formData = await request.formData();
  const file = formData.get("resume");
  if (!(file instanceof File)) {
    return errorResponse(dict, "missing_resume_file", 400);
  }
  const jobDescriptionTextField = formData.get("jobDescriptionText");
  const companyNameField = formData.get("companyName");

  const upload = ResumeUploadSchema.safeParse({
    mimeType: file.type,
    filename: file.name,
    size: file.size,
  });
  if (!upload.success) {
    return errorResponse(dict, upload.error.issues[0]?.message, 400);
  }
  const jd = JdMatchRequestSchema.shape.jobDescriptionText.safeParse(
    typeof jobDescriptionTextField === "string" ? jobDescriptionTextField : undefined,
  );
  if (!jd.success) {
    return errorResponse(dict, jd.error.issues[0]?.message, 400);
  }
  const companyName = JdMatchRequestSchema.shape.companyName.safeParse(
    typeof companyNameField === "string" ? companyNameField : undefined,
  );
  if (!companyName.success) {
    return errorResponse(dict, companyName.error.issues[0]?.message, 400);
  }

  // Optional: set when the user is comparing an updated resume against an
  // earlier match result they already have client-side (see
  // job-match-tab.tsx). Validated up front, alongside the other fields,
  // before any daily action is spent on a malformed request.
  const previousJdMatchField = formData.get("previousJdMatch");
  let previousJdMatch: JdMatchResult | undefined;
  if (typeof previousJdMatchField === "string" && previousJdMatchField.length > 0) {
    let parsedField: unknown;
    try {
      parsedField = JSON.parse(previousJdMatchField);
    } catch {
      return errorResponse(dict, "invalid_previous_match", 400);
    }
    const previous = JdMatchResultSchema.safeParse(parsedField);
    if (!previous.success) {
      return errorResponse(dict, "invalid_previous_match", 400);
    }
    previousJdMatch = previous.data;
  }

  const rateLimit = await checkAndConsumeAction(session.user.id, "jd_match");
  if (!rateLimit.allowed) {
    return errorResponse(dict, "daily_limit_reached", 429);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let resumeText: string;
  try {
    resumeText = await extractResumeText(buffer, upload.data.mimeType);
  } catch (err) {
    await refundAction(rateLimit.usageId);
    if (!(err instanceof ResumeReadError)) throw err;
    return errorResponse(dict, err.code, 422);
  }

  const extracted = await extractNode({ resumeText });
  if (!extracted.parsedResume) {
    await refundAction(rateLimit.usageId);
    return errorResponse(dict, "resume_parsing_failed", 502, { details: extracted.errors });
  }
  const parsedResume = ParsedResumeSchema.parse(extracted.parsedResume);

  const [resume] = await db
    .insert(resumes)
    .values({
      userId: session.user.id,
      originalFilename: upload.data.filename,
      mimeType: upload.data.mimeType,
      parsedResume,
    })
    .returning();

  const result = await graph.invoke({
    parsedResume,
    jobDescriptionText: jd.data,
    companyName: companyName.data ?? null,
    locale,
  });
  if (!result.jdMatch) {
    await refundAction(rateLimit.usageId);
    return errorResponse(dict, "analysis_failed", 502, { details: result.errors });
  }
  const jdMatch = JdMatchResultSchema.parse(result.jdMatch);

  await db.insert(analyses).values({
    userId: session.user.id,
    resumeId: resume.id,
    type: "jd_match",
    jobDescriptionText: jd.data,
    result: jdMatch,
  });

  let matchDiff;
  if (previousJdMatch) {
    const diffResult = await matchDiffNode({ before: previousJdMatch, after: jdMatch, locale });
    if (!("matchDiff" in diffResult)) {
      await refundAction(rateLimit.usageId);
      return errorResponse(dict, "comparison_failed", 502, { details: diffResult.errors });
    }
    matchDiff = diffResult.matchDiff;
  }

  return NextResponse.json({
    resumeId: resume.id,
    parsedResume,
    jdMatch,
    recommendations: result.recommendations,
    ...(matchDiff && { matchDiff }),
    remaining: rateLimit.remaining,
  });
}

export const POST = withLlmDeadline(handle, env.LLM_TIMEOUT_SECONDS);
