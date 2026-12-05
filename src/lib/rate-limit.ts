import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { actionUsage } from "@/db/schema";
import { env } from "@/lib/env";

export type ActionType = (typeof actionUsage.$inferInsert)["actionType"];

// `usageId` identifies the log row this call inserted, so a route can give the
// action back (refundAction) if the work it was for fails on our side.
export type RateLimitResult =
  | { allowed: true; remaining: number; usageId: string }
  | { allowed: false };

function startOfTodayUTC(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

// Shared pool of DAILY_ACTION_LIMIT actions per user per UTC day, across all
// action types (ats_score + jd_match together, not each). Check-then-insert
// against an append-only log table — the resulting race under concurrent
// requests is an accepted tradeoff at current scale (see REQUIREMENTS.md 8.2).
export async function checkAndConsumeAction(
  userId: string,
  actionType: ActionType,
): Promise<RateLimitResult> {
  const [{ count: rawCount }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(actionUsage)
    .where(and(eq(actionUsage.userId, userId), gte(actionUsage.createdAt, startOfTodayUTC())));
  // Postgres drivers return count(*) as a numeric string; SQLite returns a
  // real number. Number(...) normalizes both (no-op on the SQLite path).
  const count = Number(rawCount);

  if (count >= env.DAILY_ACTION_LIMIT) {
    return { allowed: false };
  }

  const [{ id: usageId }] = await db
    .insert(actionUsage)
    .values({ userId, actionType })
    .returning({ id: actionUsage.id });

  return { allowed: true, remaining: env.DAILY_ACTION_LIMIT - count - 1, usageId };
}

// Gives back an action consumed by checkAndConsumeAction when the request then
// fails for a reason that is not the user's fault (a provider outage, a model
// error). Never throws: a failed refund must not turn the original error
// response into a different one.
export async function refundAction(usageId: string): Promise<void> {
  try {
    await db.delete(actionUsage).where(eq(actionUsage.id, usageId));
  } catch (err) {
    console.error("[rate-limit] could not refund action", usageId, err instanceof Error ? err.message : err);
  }
}
