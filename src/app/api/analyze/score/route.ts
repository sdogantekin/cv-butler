import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/db";
import { resumes, analyses } from "@/db/schema";
import { ResumeUploadSchema } from "@/lib/schemas/upload";
import { ParsedResumeSchema } from "@/lib/schemas/resume";
import { AtsScoreResultSchema } from "@/lib/schemas/analysis";
import { checkAndConsumeAction, refundAction } from "@/lib/rate-limit";
import { ResumeReadError } from "@/lib/parsers/resume-file";
import { readResumeWithLayout } from "@/lib/layout/read-resume";
import { graph } from "@/lib/graph";
import { getLocale } from "@/lib/i18n/locale-cookie";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { errorResponse } from "@/lib/api-errors";
import { env } from "@/lib/env";
import { withLlmDeadline } from "@/lib/llm/deadline";

// Longer than the LLM time limit, so that limit is hit first. Vercel's Hobby
// plan allows up to 300 seconds.
export const maxDuration = 180;

// Thin route: auth -> validate -> rate-limit -> graph invoke -> persist -> respond.
// The uploaded file is processed in memory only and never persisted.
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

  const upload = ResumeUploadSchema.safeParse({
    mimeType: file.type,
    filename: file.name,
    size: file.size,
  });
  if (!upload.success) {
    return errorResponse(dict, upload.error.issues[0]?.message, 400);
  }

  const rateLimit = await checkAndConsumeAction(session.user.id, "ats_score");
  if (!rateLimit.allowed) {
    return errorResponse(dict, "daily_limit_reached", 429);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let read: Awaited<ReturnType<typeof readResumeWithLayout>>;
  try {
    read = await readResumeWithLayout(buffer, upload.data.mimeType);
  } catch (err) {
    await refundAction(rateLimit.usageId);
    if (!(err instanceof ResumeReadError)) throw err;
    return errorResponse(dict, err.code, 422);
  }

  const { resumeText, layoutReport } = read;
  const result = await graph.invoke({ resumeText, layoutReport, locale });
  if (!result.parsedResume || !result.atsScore) {
    await refundAction(rateLimit.usageId);
    return errorResponse(dict, "analysis_failed", 502, { details: result.errors });
  }

  const parsedResume = ParsedResumeSchema.parse(result.parsedResume);
  const atsScore = AtsScoreResultSchema.parse({
    ...result.atsScore,
    ...(result.atsSummary ? { summary: result.atsSummary } : {}),
  });

  const [resume] = await db
    .insert(resumes)
    .values({
      userId: session.user.id,
      originalFilename: upload.data.filename,
      mimeType: upload.data.mimeType,
      parsedResume,
    })
    .returning();

  await db.insert(analyses).values({
    userId: session.user.id,
    resumeId: resume.id,
    type: "ats_score",
    result: atsScore,
  });

  return NextResponse.json({
    resumeId: resume.id,
    parsedResume,
    atsScore,
    // Returned for the client to show; extractedText is never stored or logged.
    layoutReport,
    recommendations: result.recommendations,
    remaining: rateLimit.remaining,
  });
}

export const POST = withLlmDeadline(handle, env.LLM_TIMEOUT_SECONDS);
