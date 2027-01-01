import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

vi.mock("@/lib/env", () => ({ env: { SQLITE_DB_PATH: ":memory:" } }));

const { db } = await import("@/db");
const { users, accounts, resumes, analyses, actionUsage } = await import("@/db/schema");
const { listUserData, deleteResume, deleteAnalysis, deleteAccount, userExists } = await import("./my-data");
const { getUserStats } = await import("./stats");

migrate(db, { migrationsFolder: "./src/db/migrations" });

const RESUME = {
  fullName: "Jane Example", email: null, phone: null, summary: null,
  experience: [], education: [], skills: [], languages: [], location: null,
};

async function seed(userId: string) {
  await db.insert(users).values({ id: userId, email: `${userId}@example.com` });
  await db.insert(accounts).values({ userId, type: "oidc", provider: "google", providerAccountId: userId });
  await db.insert(resumes).values({ id: `${userId}-resume`, userId, originalFilename: "cv.pdf", mimeType: "application/pdf", parsedResume: RESUME });
  await db.insert(analyses).values({ id: `${userId}-analysis`, userId, resumeId: `${userId}-resume`, type: "ats_score", result: {} });
  await db.insert(actionUsage).values({ userId, actionType: "ats_score" });
}

beforeEach(async () => {
  await db.delete(users);
  await seed("ann");
  await seed("bob");
});

describe("listUserData", () => {
  it("returns only the user's own resumes, with their analyses", async () => {
    const data = await listUserData("ann");
    expect(data.map((r) => r.id)).toEqual(["ann-resume"]);
    expect(data[0].parsedResume?.certifications).toEqual([]);
    expect(data[0].analyses.map((a) => a.id)).toEqual(["ann-analysis"]);
  });

  it("still lists a record that no longer matches the schema", async () => {
    await db.update(resumes).set({ parsedResume: {} }).where(eq(resumes.id, "ann-resume"));
    expect((await listUserData("ann"))[0].parsedResume).toBeNull();
  });
});

describe("deleting", () => {
  it("cannot touch another user's data", async () => {
    expect(await deleteResume("ann", "bob-resume")).toBe(false);
    expect(await deleteAnalysis("ann", "bob-analysis")).toBe(false);
    expect((await listUserData("bob"))[0].analyses).toHaveLength(1);
  });

  it("removes one analysis and keeps its resume", async () => {
    expect(await deleteAnalysis("ann", "ann-analysis")).toBe(true);
    expect((await listUserData("ann"))[0].analyses).toEqual([]);
  });

  it("removes a resume with its analyses and leaves the run counts alone", async () => {
    expect(await deleteResume("ann", "ann-resume")).toBe(true);
    expect(await listUserData("ann")).toEqual([]);
    expect(await db.select().from(analyses).where(eq(analyses.userId, "ann"))).toEqual([]);
    expect((await getUserStats("ann")).atsReviews).toBe(1);
  });

  it("removes everything belonging to an account, and nothing else", async () => {
    await deleteAccount("ann");
    expect(await userExists("ann")).toBe(false);
    for (const table of [accounts, resumes, analyses, actionUsage]) {
      const rows = await db.select().from(table);
      expect(rows.map((r) => r.userId)).toEqual(["bob"]);
    }
  });
});
