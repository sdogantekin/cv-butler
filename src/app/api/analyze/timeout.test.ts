import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { en } from "@/lib/i18n/dictionaries/en";
import { docx, DOCX_MIME } from "@/lib/layout/fixtures";
import { DEFAULT_LLM_TIMEOUT_SECONDS } from "@/lib/llm/timeout-default";

// The real LLM client talks to a local server that never answers, so this
// checks that the time limit really cancels a call that is under way.
const { env, refundAction } = vi.hoisted(() => ({
  env: {
    LLM_PROVIDER: "qwen",
    QWEN_API_KEY: "test",
    QWEN_MODEL: "test",
    QWEN_BASE_URL: "",
    LLM_TIMEOUT_SECONDS: 1,
  },
  refundAction: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: "user-1" } }) }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/db/schema", () => ({ resumes: {}, analyses: {} }));
vi.mock("@/lib/env", () => ({ env }));
vi.mock("@/lib/i18n/locale-cookie", () => ({ getLocale: async () => "en" }));
vi.mock("@/lib/rate-limit", () => ({
  checkAndConsumeAction: async () => ({ allowed: true, remaining: 2, usageId: "usage-1" }),
  refundAction,
}));

let server: Server;
let calls = 0;

beforeAll(async () => {
  server = createServer(() => void calls++);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  env.QWEN_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

async function upload() {
  const form = new FormData();
  const bytes = new Uint8Array(await docx({}));
  form.append("resume", new File([bytes], "resume.docx", { type: DOCX_MIME }));
  form.append("jobDescriptionText", "TypeScript developer");
  return new Request("http://localhost/api/analyze", { method: "POST", body: form });
}

describe("an LLM call that takes too long", () => {
  it("is cancelled, explained to the user and refunded", async () => {
    const { POST } = await import("./cover-letter/route");

    const response = await POST(await upload());

    expect(calls).toBeGreaterThan(0);
    expect(response.status).toBe(504);
    expect((await response.json()).error).toBe(en.errors.timed_out);
    expect(refundAction).toHaveBeenCalledWith("usage-1");
  });

  it("is cut off before any route reaches its maxDuration", async () => {
    for (const route of ["score", "match-upload", "match", "cover-letter", "interview-prep"]) {
      const { maxDuration } = await import(`./${route}/route`);
      expect(maxDuration).toBeGreaterThan(DEFAULT_LLM_TIMEOUT_SECONDS);
    }
  });
});
