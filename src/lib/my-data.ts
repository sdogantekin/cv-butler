import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { analyses, resumes, users } from "@/db/schema";
import { ParsedResumeSchema, type ParsedResume } from "@/lib/schemas/resume";

// What the app holds about one user, and how they delete it. Every query here
// is limited to the given user id, so an id belonging to someone else matches
// nothing.

export type StoredAnalysis = {
  id: string;
  type: (typeof analyses.$inferSelect)["type"];
  jobDescriptionText: string | null;
  createdAt: Date;
};

export type StoredResume = {
  id: string;
  filename: string;
  createdAt: Date;
  // null if the stored record no longer matches the schema; it can still be deleted.
  parsedResume: ParsedResume | null;
  analyses: StoredAnalysis[];
};

export async function listUserData(userId: string): Promise<StoredResume[]> {
  const resumeRows = await db.select().from(resumes).where(eq(resumes.userId, userId)).orderBy(desc(resumes.createdAt));
  const analysisRows = await db
    .select({
      id: analyses.id,
      resumeId: analyses.resumeId,
      type: analyses.type,
      jobDescriptionText: analyses.jobDescriptionText,
      createdAt: analyses.createdAt,
    })
    .from(analyses)
    .where(eq(analyses.userId, userId))
    .orderBy(desc(analyses.createdAt));

  return resumeRows.map((row) => ({
    id: row.id,
    filename: row.originalFilename,
    createdAt: row.createdAt,
    parsedResume: ParsedResumeSchema.safeParse(row.parsedResume).data ?? null,
    analyses: analysisRows
      .filter((a) => a.resumeId === row.id)
      .map(({ id, type, jobDescriptionText, createdAt }) => ({ id, type, jobDescriptionText, createdAt })),
  }));
}

// Its analyses go with it (ON DELETE CASCADE).
export async function deleteResume(userId: string, resumeId: string): Promise<boolean> {
  const deleted = await db
    .delete(resumes)
    .where(and(eq(resumes.id, resumeId), eq(resumes.userId, userId)))
    .returning({ id: resumes.id });
  return deleted.length > 0;
}

export async function deleteAnalysis(userId: string, analysisId: string): Promise<boolean> {
  const deleted = await db
    .delete(analyses)
    .where(and(eq(analyses.id, analysisId), eq(analyses.userId, userId)))
    .returning({ id: analyses.id });
  return deleted.length > 0;
}

// Resumes, analyses, usage records and the Google account link all cascade.
export async function deleteAccount(userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId));
}

export async function userExists(userId: string): Promise<boolean> {
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  return rows.length > 0;
}
