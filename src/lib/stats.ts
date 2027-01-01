import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { actionUsage } from "@/db/schema";

export type UserStats = {
  atsReviews: number;
  jobMatches: number;
  coverLetters: number;
};

// Counted from the usage log, not from stored analyses, so deleting stored data
// doesn't rewrite how many runs the user has made. Refunded runs aren't in it.
export async function getUserStats(userId: string): Promise<UserStats> {
  const rows = await db
    .select({ type: actionUsage.actionType, count: sql<number>`count(*)` })
    .from(actionUsage)
    .where(eq(actionUsage.userId, userId))
    .groupBy(actionUsage.actionType);

  // Postgres drivers return count(*) as a numeric string; SQLite returns a
  // real number. Number(...) normalizes both (no-op on the SQLite path).
  const counts = Object.fromEntries(rows.map((row) => [row.type, Number(row.count)]));

  return {
    atsReviews: counts.ats_score ?? 0,
    jobMatches: counts.jd_match ?? 0,
    coverLetters: counts.cover_letter ?? 0,
  };
}
